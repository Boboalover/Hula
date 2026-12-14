import { afterEach, beforeEach, it, vi, expect } from "vitest";
import { ChannelType, type ChatInputCommandInteraction } from "discord.js";
import { fixture } from "./fixtures.js";
import { setup, slotName } from "../src/discord/setup.js";
let f: ReturnType<typeof fixture>;
beforeEach(() => {
  f = fixture();
});
afterEach(() => f.store.db.close());
it("rejects an existing LF channel without Manage Messages before editing it", async () => {
  const edit = vi.fn();
  const channel = {
    type: ChannelType.GuildText,
    id: "lf",
    permissionsFor: () => ({ has: () => false }),
    permissionOverwrites: { edit },
  };
  const guild = {
    id: "guild",
    roles: {
      fetch: async () => ({
        id: "verified-role",
        guild: { id: "guild" },
        managed: false,
        editable: true,
        permissions: { bitfield: 0n },
      }),
    },
    members: { fetchMe: async () => ({ id: "bot" }) },
    channels: { fetch: async () => channel },
  };
  const i = {
    guild,
    options: {
      getSubcommand: () => "matchmaking",
      getRole: () => null,
      getChannel: () => channel,
    },
  } as unknown as ChatInputCommandInteraction<"cached">;
  await expect(setup(i, f.store)).rejects.toThrow("Manage Messages");
  expect(edit).not.toHaveBeenCalled();
  expect(f.store.guild("guild").lf_channel).toBeNull();
});
it("creates a private LF channel with a usable command composer for Verified members", async () => {
  const { PermissionFlagsBits: P } = await import("discord.js");
  const me = { id: "bot", permissions: { has: () => true } };
  const channel = {
    id: "lf",
    guild: { members: { me } },
    permissionsFor: () => ({ has: () => true }),
  };
  const create = vi.fn(async () => channel);
  const guild = {
    id: "guild",
    roles: {
      fetch: async () => ({
        id: "verified-role",
        guild: { id: "guild" },
        managed: false,
        editable: true,
        permissions: { bitfield: 0n },
      }),
    },
    members: { fetchMe: async () => me },
    channels: { create },
  };
  const interaction = {
    guild,
    options: {
      getSubcommand: () => "matchmaking",
      getRole: () => null,
      getChannel: () => null,
    },
  } as unknown as ChatInputCommandInteraction<"cached">;
  await setup(interaction, f.store);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      topic: expect.stringContaining("/lf"),
      permissionOverwrites: expect.arrayContaining([
        expect.objectContaining({
          id: "guild",
          deny: expect.arrayContaining([P.ViewChannel]),
        }),
        expect.objectContaining({
          id: "verified-role",
          allow: expect.arrayContaining([
            P.ViewChannel,
            P.SendMessages,
            P.UseApplicationCommands,
          ]),
        }),
      ]),
    }),
  );
  expect(f.store.guild("guild").lf_channel).toBe("lf");
});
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
  expect(edit).toHaveBeenCalledWith(
    expect.objectContaining({
      embeds: [],
      content: null,
      attachments: [],
      flags: 32768,
      files: [expect.objectContaining({ name: "connect.png" })],
    }),
  );
});
it("rejects invalid bracket syntax and retains obsolete IDs for replacement", async () => {
  expect(() => slotName("stars:0.5")).toThrow();
  expect(slotName("fkdr:03.250")).toBe("fkdr:3.25");
  expect(slotName("fkdr:7,5")).toBe("fkdr:7.5");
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
      getBoolean: () => true,
      getRole: () => role,
    },
  } as unknown as ChatInputCommandInteraction<"cached">;
  await f.accounts.verify(f.m, "BridgeFern");
  await setup(i, f.store);
  await f.accounts.refresh(f.m, true);
  expect(f.m.roleIds.has("replacement")).toBe(true);
  expect(f.m.roleIds.has("stars:200-role")).toBe(false);
});
