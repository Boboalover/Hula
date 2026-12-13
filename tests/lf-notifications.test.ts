import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fixture } from "./fixtures.js";
import { publish } from "../src/modules/matchmaking.js";

let f: ReturnType<typeof fixture>;
beforeEach(async () => {
  f = fixture();
  await f.accounts.verify(f.m, "BridgeFern");
  f.store.db
    .prepare("UPDATE guilds SET notify_role='general' WHERE guild='guild'")
    .run();
  f.api.player.mockClear();
  f.api.tags.mockClear();
  f.api.resolve.mockClear();
});
afterEach(() => f.store.db.close());
it.each([{}, { stars: 200 }, { fkdr: 5 }, { stars: 200, fkdr: 5 }])(
  "mentions BedWars once for %j",
  async (filters) => {
    const send = vi.fn().mockResolvedValue({ id: "msg", channelId: "lf" });
    await publish(
      f.store,
      "guild",
      "123",
      { mode: "4s", ...filters, message: "@everyone <@&injected>" },
      false,
      () => true,
      send,
    );
    const post = send.mock.calls[0]?.[0];
    expect(post.allowedMentions).toEqual({ parse: [], roles: ["general"] });
    expect(JSON.stringify(post.components).match(/<@&general>/g)).toHaveLength(
      1,
    );
    expect(post.content).toBeUndefined();
    expect(JSON.stringify(post.components)).not.toMatch(
      /<@&injected>|@everyone/,
    );
    expect(f.api.player).not.toHaveBeenCalled();
    expect(f.api.tags).not.toHaveBeenCalled();
    expect(f.api.resolve).not.toHaveBeenCalled();
  },
);
it.each([null, "unmentionable", "guild"])(
  "publishes silently for unavailable or unsafe role %s",
  async (role) => {
    f.store.db
      .prepare("UPDATE guilds SET notify_role=? WHERE guild=?")
      .run(role, "guild");
    const send = vi.fn().mockResolvedValue({ id: "msg", channelId: "lf" });
    await publish(
      f.store,
      "guild",
      "123",
      { mode: "4s", stars: 200 },
      false,
      (id) => id === "guild",
      send,
    );
    expect(send.mock.calls[0]?.[0].allowedMentions.roles).toEqual([]);
  },
);
