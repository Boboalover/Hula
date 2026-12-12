import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  ChannelType,
  DiscordAPIError,
  PermissionFlagsBits as P,
  type Message,
} from "discord.js";
import { fixture } from "./fixtures.js";
import { enforceMatchmaking } from "../src/discord/lf-channel.js";

function harness() {
  const { store } = fixture();
  store.db
    .prepare("UPDATE guilds SET lf_channel='lf' WHERE guild='guild'")
    .run();
  const handle = enforceMatchmaking(store, new Set(["guild"]));
  const cleanup = vi.fn().mockResolvedValue(undefined);
  const send = vi.fn().mockResolvedValue({ delete: cleanup });
  const remove = vi.fn().mockResolvedValue(undefined);
  const has = vi.fn((permission: bigint) => permission === P.ManageMessages);
  const channel = {
    id: "lf",
    type: ChannelType.GuildText,
    guild: { members: { me: {} } },
    permissionsFor: () => ({ has }),
    send,
  };
  const message = {
    guildId: "guild",
    channel,
    author: { id: "123", bot: false },
    delete: remove,
  };
  return {
    store,
    cleanup,
    send,
    remove,
    has,
    receive: (changes: object = {}) =>
      handle({ ...message, ...changes } as unknown as Message),
  };
}
let f: ReturnType<typeof harness>;
beforeEach(() => {
  vi.useFakeTimers();
  f = harness();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  f.store.db.close();
});
it("deletes first, warns only the author and removes the warning at five seconds", async () => {
  await f.receive({ member: { permissions: { has: () => true } } });
  expect(f.remove).toHaveBeenCalledBefore(f.send);
  expect(f.send).toHaveBeenCalledWith({
    content:
      "<@123> Please use the `/lf` command instead of sending regular messages in this channel.",
    allowedMentions: { parse: [], users: ["123"], roles: [] },
  });
  await vi.advanceTimersByTimeAsync(4999);
  expect(f.cleanup).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(f.cleanup).toHaveBeenCalledOnce();
});
it("deletes concurrent messages while limiting warnings per member", async () => {
  await Promise.all([
    f.receive(),
    f.receive(),
    f.receive({ author: { id: "456" } }),
  ]);
  expect(f.remove).toHaveBeenCalledTimes(3);
  expect(f.send).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  await f.receive();
  expect(f.send).toHaveBeenCalledTimes(3);
});
it.each([
  { author: { bot: true } },
  { webhookId: "hook" },
  { guildId: null },
  { guildId: "outside" },
  { channel: { type: ChannelType.GuildText, id: "elsewhere" } },
  { system: true },
])("ignores excluded message %j", async (changes) => {
  await f.receive(changes);
  expect(f.remove).not.toHaveBeenCalled();
  expect(f.send).not.toHaveBeenCalled();
});
it("does not warn when deletion is forbidden or already complete", async () => {
  f.has.mockReturnValueOnce(false);
  await f.receive();
  expect(f.remove).not.toHaveBeenCalled();
  f.remove
    .mockRejectedValueOnce(
      new DiscordAPIError(
        { message: "Unknown Message", code: 10008 },
        10008,
        404,
        "DELETE",
        "https://discord.com/api/test",
        {},
      ),
    )
    .mockRejectedValueOnce(new Error("lost permission"));
  await f.receive();
  await f.receive();
  expect(f.send).not.toHaveBeenCalled();
});
it("recovers from warning send and cleanup failures", async () => {
  f.send.mockRejectedValueOnce(new Error("denied"));
  f.cleanup.mockRejectedValueOnce(new Error("offline"));
  await f.receive();
  await f.receive();
  await vi.advanceTimersByTimeAsync(5000);
  await f.receive();
  expect(f.send).toHaveBeenCalledTimes(3);
});
