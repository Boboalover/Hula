import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  Collection,
  ChannelType,
  PermissionFlagsBits as P,
  type Guild,
  type Role,
  type Interaction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { fixture } from "./fixtures.js";
import { Sessions } from "../src/discord/account.js";
import {
  detect,
  download,
  Plans,
  snapshot,
  validate,
} from "../src/discord/config-tools.js";
import { control, memberReport } from "../src/discord/control.js";
import { audit, privateLog } from "../src/discord/logs.js";
import { interactions } from "../src/discord/interactions.js";
const gid = "123456789012345678",
  gold = "543210987654321098";
let f: ReturnType<typeof fixture>, g: Guild, sessions: Sessions, plans: Plans;
function role(id: string, name: string, editable = true) {
  g.roles.cache.set(id, {
    guild: g,
    id,
    name,
    editable,
    managed: false,
    permissions: { bitfield: 0n },
  } as Role);
}
beforeEach(() => {
  f = fixture();
  sessions = new Sessions(f.store);
  plans = new Plans();
  g = {
    id: gid,
    roles: { cache: new Collection() },
    channels: { cache: new Collection() },
    members: { me: { id: "bot", permissions: { has: () => false } } },
    client: { isReady: () => true },
  } as unknown as Guild;
  role(gold, "Gold");
});
afterEach(() => {
  f.store.db.close();
  vi.unstubAllGlobals();
});
const fake = (sub: string) =>
  ({
    guild: g,
    user: { id: "operator" },
    options: {
      getSubcommand: () => sub,
      getAttachment: () => ({
        name: "config.json",
        size: 500,
        url: "https://cdn.discordapp.com/attachments/1/2/config.json",
      }),
    },
  }) as unknown as ChatInputCommandInteraction<"cached">;
const confirm = (v: unknown) =>
  JSON.stringify(v).match(/"custom_id":"(private:[^"]+)"/)![1]!;
it("proposes names, skips ambiguous or unsafe roles, and never overwrites a conflict", () => {
  role("1", "Gold Prestige");
  role("2", "Iron", false);
  role("3", "Diamond Prime");
  role("4", "Andesine");
  const p = detect(f.store, g, "prestiges");
  expect(p.next.roles).toEqual({ "stars:1300": "3", "stars:3500": "4" });
  expect(p.issues.join(" ")).toMatch(/duplicate/);
  expect(p.issues.join(" ")).toMatch(/unsafe/);
  f.store.db
    .prepare("INSERT INTO mappings VALUES(?,?,?,1)")
    .run(gid, "stars:1300", "old");
  expect(detect(f.store, g, "prestiges").next.roles["stars:1300"]).toBe("old");
});
it("matches non-overlapping FKDR and reputation names", () => {
  role("1", "0–1 FKDR");
  role("2", "1-3 FKDR");
  role("3", "3+ FKDR");
  role("4", "Blatant Cheater");
  expect(detect(f.store, g, "fkdr").next.roles).toEqual({
    "fkdr:0": "1",
    "fkdr:1": "2",
    "fkdr:3": "3",
  });
  expect(detect(f.store, g, "reputation").next.roles).toEqual({
    "tag:BC": "4",
  });
  role("5", "2+ FKDR");
  expect(detect(f.store, g, "fkdr").issues.join(" ")).toContain("ambiguous");
});
it("detects decimal FKDR additions and leaves the old mapping intact", async () => {
  role("1", "FKDR | 0–1,50");
  role("2", "1.50–4.99 FKDR");
  role("3", "5+ FKDR");
  f.store.guild(gid);
  f.store.db
    .prepare("INSERT INTO mappings VALUES(?,?,?,1)")
    .run(gid, "fkdr:0", "1");
  const v = await plans.preview(f.store, fake("fkdr"), sessions);
  expect(snapshot(f.store, gid).roles).toEqual({ "fkdr:0": "1" });
  plans.apply(f.store, g, confirm(v));
  expect(snapshot(f.store, gid).roles).toEqual({
    "fkdr:0": "1",
    "fkdr:1.5": "2",
    "fkdr:5": "3",
  });
  expect(f.api.player).not.toHaveBeenCalled();
});
it("does not commit a preview after the role changed", async () => {
  const v = await plans.preview(f.store, fake("prestiges"), sessions);
  expect(f.store.mappings(gid)).toHaveLength(0);
  g.roles.cache.clear();
  expect(() => plans.apply(f.store, g, confirm(v))).toThrow("changed");
});
it("exports only allowed settings and imports reviewed changes exactly once", async () => {
  const st = f.store;
  st.link(gid, "member", "uuid", "Secret", {
    administrator: "staff",
    reason: "note",
  });
  st.until(gid, "member", "lf", Date.now() + 60000);
  const v = await plans.preview(st, fake("export"), sessions);
  expect(JSON.stringify(v.components)).toContain("attachment://hula.json");
  const data = JSON.parse(String(v.files[0]!.attachment));
  expect(data).toEqual(snapshot(st, gid));
  expect(JSON.stringify(data)).not.toMatch(/uuid|member|Secret|staff|note/);
  data.roles.verified = gold;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(data))),
  );
  const key = confirm(await plans.preview(st, fake("import"), sessions));
  expect(st.mappings(gid)).toHaveLength(0);
  expect(sessions.take(key, gid, "operator").action).toBe("admin-apply");
  plans.apply(st, g, key);
  expect(() => plans.apply(st, g, key)).toThrow();
  expect(snapshot(st, gid).roles).toEqual({ verified: gold });
  expect(st.account(gid, "member")?.reason).toBe("note");
  expect(() => st.checkCooldown(gid, "member", "lf")).toThrow();
});
it.each([
  { guild: gold },
  { version: 1 },
  { token: "invalid" },
  { roles: { verified: gold, unverified: gold } },
  { roles: { "stars:0.1": gold } },
  { roles: { unknown: gold } },
])("rejects foreign, unsafe or incompatible settings %j", (value) => {
  expect(() =>
    validate(f.store, g, { ...snapshot(f.store, gid), ...value }),
  ).toThrow();
});
it("rejects arbitrary URLs before any network request", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(
    download({
      name: "config.json",
      url: "https://cdn.discordapp.com.invalid/attachments/1/2/a.json",
      size: 200,
    }),
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});
it("rejects non-admin category selections before inspection", async () => {
  const reply = vi.fn(),
    deferUpdate = vi.fn();
  const i = {
    guild: g,
    guildId: gid,
    user: { id: "user" },
    customId: "control",
    memberPermissions: { has: () => false },
    inCachedGuild: () => true,
    isChatInputCommand: () => false,
    isButton: () => false,
    isModalSubmit: () => false,
    isStringSelectMenu: () => true,
    values: ["Diagnostics"],
    reply,
    deferUpdate,
  };
  await interactions(
    f.store,
    f.accounts,
    false,
    new Set([gid]),
  )(i as unknown as Interaction);
  expect(deferUpdate).not.toHaveBeenCalled();
  expect(JSON.stringify(reply.mock.calls)).toContain("administrator");
  expect(reply.mock.calls[0]?.[0].flags).toBe(32832);
});
it("diagnoses missing permissions and exact deleted roles without provider traffic", async () => {
  f.store.guild(gid);
  f.store.db
    .prepare("INSERT INTO mappings VALUES(?,?,?,1)")
    .run(gid, "stars:100", "missing");
  const result = JSON.stringify(
    await control(f.store, g, f.accounts, new Set([gid]), "Diagnostics"),
  );
  for (const s of [
    "Grant Manage Roles",
    "Grant Manage Nicknames",
    "stars:100 · deleted",
    "Run /setup matchmaking",
    "Missing key",
  ])
    expect(result).toContain(s);
  expect(f.api.player).not.toHaveBeenCalled();
});
it("diagnoses owner protection and LF cooldown", async () => {
  await f.accounts.verify(f.m, "BridgeFern");
  f.store.until("guild", "123", "lf", Date.now() + 9999);
  const report = JSON.stringify(
    memberReport(f.store, {
      id: "123",
      guild: { ...g, ownerId: "123", id: "guild" },
      user: {},
      roles: { cache: new Map() },
      displayAvatarURL: () => undefined,
    } as never),
  );
  expect(report).toContain("Server owner protected");
  expect(report).toContain("lf <t:");
  expect(report).toContain("verified-role");
});
it("fails closed on a public log destination or a staff channel that becomes public", async () => {
  const send = vi.fn().mockRejectedValue(new Error("offline"));
  const cache = new Collection();
  const ch = {
    id: "logs",
    guild: g,
    type: ChannelType.GuildText,
    permissionsFor: () => ({ has: () => true }),
    permissionOverwrites: { cache },
    send,
  };
  expect(() => privateLog(ch as never)).toThrow();
  cache.set(gid, {
    id: gid,
    deny: { has: (p: bigint) => p === P.ViewChannel },
    allow: { has: () => false },
  });
  g.channels.cache.set("logs", ch as never);
  f.store.guild(gid);
  f.store.db
    .prepare("UPDATE guilds SET log_channel='logs' WHERE guild=?")
    .run(gid);
  await audit(f.store, g, "Test", "Details");
  expect(send).toHaveBeenCalledOnce();
  cache.set("stranger", { id: "stranger", allow: { has: () => true } });
  await audit(f.store, g, "Test", "Details");
  expect(send).toHaveBeenCalledOnce();
});
