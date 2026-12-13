import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  MessageFlags,
  Client,
  MessagePayload,
  type Interaction,
  type GuildMember,
} from "discord.js";
import { panel, personal, progress, Sessions } from "../src/discord/account.js";
import { card, syncCard } from "../src/discord/design.js";
import { screen, button, row } from "../src/discord/ui.js";
import { interactions } from "../src/discord/interactions.js";
import { fixture } from "./fixtures.js";
import * as members from "../src/discord/member.js";
let f: ReturnType<typeof fixture>;
beforeEach(() => {
  f = fixture();
});
afterEach(() => {
  f.store.db.close();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
export function ids(v: unknown) {
  return Array.from(
    JSON.stringify(v).matchAll(/"custom_id":"([^"]+)"/g),
    (m) => m[1]!,
  );
}
it("serializes panel, warning and local media through Discord.js without legacy fields", async () => {
  const v = panel();
  const payload = MessagePayload.create(
    { client: new Client({ intents: [] }) } as never,
    v,
  ).resolveBody();
  await payload.resolveFiles();
  const obj = JSON.parse(JSON.stringify(payload.body));
  expect(obj.flags).toBe(MessageFlags.IsComponentsV2);
  expect(obj.components.map((c: { type: number }) => c.type)).toEqual([17, 17]);
  expect(ids(obj)).toEqual(["hula:verify", "hula:account", "hula:help"]);
  expect(obj.allowed_mentions).toEqual({ parse: [], roles: [] });
  expect(obj.content).toBeUndefined();
  expect(obj.embeds).toBeUndefined();
  expect(payload.files?.[0]?.name).toBe("connect.png");
  expect(JSON.stringify(obj)).toContain("recovery code");
});
it("refuses oversized or structurally invalid messages", () => {
  expect(() => screen(card("brand", "Account", "a".repeat(4000)))).toThrow();
  expect(() =>
    screen(card("brand", "Account", ""), {
      actions: [
        row(...Array.from({ length: 6 }, (_, n) => button(String(n), "OK"))),
      ],
    }),
  ).toThrow();
  expect(() =>
    screen(card("brand", "Account", ""), {
      actions: Array.from({ length: 9 }, (_, i) =>
        row(...Array.from({ length: 5 }, (_, n) => button(i + "-" + n, "OK"))),
      ),
    }),
  ).toThrow();
});
it.each([true, false])(
  "records real progress with administrator mode %s",
  async (manual) => {
    const seen: string[] = [];
    await f.accounts.verify(
      f.m,
      "BridgeFern",
      manual ? { administrator: "mod" } : undefined,
      async (step) => {
        seen.push(step);
      },
    );
    expect(seen).toEqual([
      "locating",
      "found",
      "profile",
      manual ? "approved" : "confirmed",
    ]);
    expect(JSON.stringify(progress("approved"))).not.toContain(
      "Discord association confirmed",
    );
  },
);
it("stops progress at a failed provider", async () => {
  const seen: string[] = [];
  f.api.player.mockRejectedValue(new Error("timeout"));
  await expect(
    f.accounts.verify(f.m, "BridgeFern", undefined, async (s) => {
      seen.push(s);
    }),
  ).rejects.toThrow();
  expect(seen).toEqual(["locating", "found"]);
});
it("protects the server owner's nickname and still assigns roles", async () => {
  const owner = members.memberPort({
    id: "123",
    manageable: false,
    guild: { id: "guild", ownerId: "123" },
    roles: { cache: new Map() },
    user: {},
    displayAvatarURL: () => "",
  } as never);
  expect(owner.canNick).toBe(false);
  f.m.canNick = owner.canNick;
  const result = await f.accounts.verify(f.m, "BridgeFern");
  expect(result.nickname).toBe("restricted");
  expect(f.m.roleIds.has(result.verified)).toBe(true);
  expect(JSON.stringify(syncCard(result, "verify"))).toContain("Skipped");
  await f.accounts.unlink(f.m);
  expect(f.m.roleIds.has(result.verified)).toBe(false);
});
it("reports nickname API failures separately", async () => {
  f.m.nick = vi.fn().mockRejectedValue(new Error("denied"));
  expect((await f.accounts.verify(f.m, "BridgeFern")).nickname).toBe("failed");
  expect(f.store.account("guild", "123")?.state).toBe("active");
});
it("shows a disconnected or prestige-tinted local account without provider calls", async () => {
  const m = {
    id: "123",
    guild: { id: "guild" },
    roles: { cache: new Map() },
    displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/1.png",
  } as unknown as GuildMember;
  const view = () => personal(f.store, new Sessions(f.store), m, false, true);
  expect(JSON.stringify(view())).toContain("Disconnected");
  const r = await f.accounts.verify(f.m, "BridgeFern");
  m.roles.cache.set(r.stars, { colors: { primaryColor: 0x55ffee } } as never);
  expect(view().components[0]).toMatchObject({ accent_color: 0x55ffee });
  expect(JSON.stringify(view())).toContain("Synchronized");
  expect(f.api.player).toHaveBeenCalledOnce();
  expect(f.api.tags).toHaveBeenCalledOnce();
});
it("binds single-use controls to owner, guild, association, expiry and process", async () => {
  vi.useFakeTimers();
  const sessions = new Sessions(f.store),
    issue = () => sessions.issue("guild", "123")("refresh"),
    take = (key: string) => sessions.take(key, "guild", "123");
  const key = issue();
  expect(() => sessions.take(key, "other", "123")).toThrow();
  expect(() => sessions.take(key, "guild", "456")).toThrow();
  expect(() => new Sessions(f.store).take(key, "guild", "123")).toThrow();
  expect(take(key).target).toBe("123");
  expect(() => take(key)).toThrow();
  const stale = issue();
  await f.accounts.verify(f.m, "BridgeFern");
  expect(() => take(stale)).toThrow();
  const expired = issue();
  vi.advanceTimersByTime(600001);
  expect(() => take(expired)).toThrow();
});
function dispatch() {
  const handle = interactions(f.store, f.accounts, false, new Set(["guild"]));
  const editReply = vi.fn(),
    deferReply = vi.fn(),
    deferUpdate = vi.fn();
  const run = async (commandName: string, customId?: string, user = "123") => {
    await handle({
      guildId: "guild",
      guild: {
        id: "guild",
        members: { fetch: vi.fn() },
        roles: { cache: new Map([["alert", {}]]) },
      },
      member: {
        id: "123",
        guild: { id: "guild", roles: { cache: new Map([["alert", {}]]) } },
        roles: { cache: f.m.roleIds },
        displayAvatarURL: () => undefined,
      },
      user: { id: user },
      commandName,
      customId,
      inCachedGuild: () => true,
      isChatInputCommand: () => !customId,
      isButton: () => !!customId,
      isModalSubmit: () => false,
      isStringSelectMenu: () => false,
      deferred: true,
      deferReply,
      deferUpdate,
      editReply,
    } as unknown as Interaction);
    return editReply.mock.calls.at(-1)?.[0];
  };
  return { run, deferReply, deferUpdate };
}
it.each(["cancel", "confirm"])(
  "requires an owner confirmation to unlink · %s",
  async (choice) => {
    await f.accounts.verify(f.m, "BridgeFern");
    vi.spyOn(members, "memberPort").mockReturnValue(f.m);
    const { run, deferReply } = dispatch(),
      [yes, no] = ids(await run("unlink"));
    expect(deferReply).toHaveBeenCalledWith({ flags: 64 });
    await run("", yes, "intruder");
    expect(f.store.account("guild", "123")).toBeTruthy();
    if (choice === "cancel") await run("", no);
    await run("", yes);
    expect(!!f.store.account("guild", "123")).toBe(choice === "cancel");
  },
);
it("opts in and out from help without a provider lookup", async () => {
  await f.accounts.verify(f.m, "BridgeFern");
  f.store.db.exec("UPDATE guilds SET notify_role='alert'");
  vi.spyOn(members, "memberPort").mockReturnValue(f.m);
  const { run } = dispatch();
  for (const enabled of [true, false]) {
    const key = ids(await run("help"))[1];
    expect(key).toBeTruthy();
    await run("", key);
    expect(f.m.roleIds.has("alert")).toBe(enabled);
  }
  expect(f.api.player).toHaveBeenCalledOnce();
});
