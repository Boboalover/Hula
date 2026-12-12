import { afterEach, beforeEach, it, vi, expect } from "vitest";
import { ChannelType, type ChatInputCommandInteraction } from "discord.js";
import { fixture } from "./fixtures.js";
import { setup, slotName } from "../src/discord/setup.js";
let f: ReturnType<typeof fixture>;
beforeEach(() => {
  f = fixture();
});
afterEach(() => f.store.db.close());
it("updates the same persistent verification message and channel across repeated setup", async () => {
  const edit = vi.fn(async () => ({ id: "msg" }));
  const ch = {
    id: "verify",
    type: ChannelType.GuildText,
    guild: { members: { me: {} } },
    permissionsFor: () => ({ has: () => true }),
    messages: { fetch: vi.fn(async () => ({ id: "msg", edit })) },
    send: vi.fn(async () => ({ id: "msg" })),
  };
  const i = {
    guild: { id: "guild", channels: { fetch: vi.fn(async () => ch) } },
    options: {
      getSubcommand: () => "verification",
      getChannel: () => ({ id: "verify" }),
    },
  } as unknown as ChatInputCommandInteraction<"cached">;
  await setup(i, f.store);
  await setup(i, f.store);
  expect(f.store.guild("guild").panel_message).toBe("msg");
  expect(ch.send).toHaveBeenCalledTimes(1);
  expect(edit).toHaveBeenCalledTimes(1);
});
it("rejects invalid bracket syntax and retains obsolete IDs for replacement", async () => {
  expect(() => slotName("stars:0.5")).toThrow();
  expect(slotName("fkdr:03.250")).toBe("fkdr:3.25");
  const role = {
    id: "replacement",
    editable: true,
    guild: { id: "guild" },
    managed: false,
    permissions: { bitfield: 0n },
  };
  const i = {
    guild: { id: "guild", roles: { fetch: vi.fn(async () => role) } },
    options: {
      getSubcommand: () => "roles",
      getString: () => "stars:200",
      getRole: () => role,
    },
  } as unknown as ChatInputCommandInteraction<"cached">;
  await f.accounts.verify(f.m, "BridgeFern");
  await setup(i, f.store);
  await f.accounts.refresh(f.m, true);
  expect(f.m.roleIds.has("replacement")).toBe(true);
  expect(f.m.roleIds.has("stars:200-role")).toBe(false);
});
