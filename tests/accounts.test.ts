import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fixture, raw, uuid } from "./fixtures.js";
import { parsePlayer, parseTags } from "../src/integrations/providers.js";
import { fkdr, roles } from "../src/modules/roles.js";
import { Accounts } from "../src/modules/accounts.js";
import { requireAdmin, safeRole } from "../src/discord/member.js";
import { commands } from "../src/discord/commands.js";
import { interactions } from "../src/discord/interactions.js";
import type { Interaction } from "discord.js";
describe("account lifecycle", () => {
  let f: ReturnType<typeof fixture>;
  beforeEach(() => {
    f = fixture();
  });
  afterEach(() => f.store.db.close());
  it("verifies a matching username, stores association and replaces only managed roles", async () => {
    await f.accounts.verify(f.m, "BridgeFern");
    expect(f.store.account("guild", "123")).toMatchObject({
      uuid,
      state: "active",
    });
    expect(f.m.nickname).toBe("BridgeFern");
    expect([...f.m.roleIds].sort()).toEqual(
      [
        "friends",
        "stars:200-role",
        "fkdr:5-role",
        "verified-role",
        "tagged-role",
        "tag:RN-role",
        "tag:C-role",
      ].sort(),
    );
    expect(f.api.player).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["displayname", "differs"],
    [undefined, "social settings"],
  ])("rejects invalid social link %s", async (link, msg) => {
    f.api.player.mockResolvedValue({
      ...parsePlayer(raw, uuid),
      discord: link,
    });
    await expect(f.accounts.verify(f.m, "BridgeFern")).rejects.toThrow(msg);
    expect(f.store.account("guild", "123")).toBeUndefined();
  });
  it("rejects an invalid IGN before any lookup", async () => {
    await expect(f.accounts.verify(f.m, "<@123>")).rejects.toThrow("username");
    expect(f.api.resolve).not.toHaveBeenCalled();
  });
  it("does not link a missing Minecraft account", async () => {
    f.api.resolve.mockRejectedValue(
      new Error("Minecraft could not find that account"),
    );
    await expect(f.accounts.verify(f.m, "Missing")).rejects.toThrow(
      "could not find",
    );
    expect(f.api.player).not.toHaveBeenCalled();
  });
  it("keeps a UUID with one Discord owner across guilds", async () => {
    await f.accounts.verify(f.m, "BridgeFern");
    expect(() =>
      f.store.link("second-guild", "another-user", uuid, "BridgeFern"),
    ).toThrow("association already exists");
    expect(f.store.link("second-guild", f.m.id, uuid, "BridgeFern").uuid).toBe(
      uuid,
    );
  });
  it("requires the exact discriminator and case of a legacy Discord tag", async () => {
    f.m.username = "BridgeFern#1234";
    f.api.player.mockResolvedValue({
      ...parsePlayer(raw, uuid),
      discord: "bridgefern#1234",
    });
    await expect(f.accounts.verify(f.m, "BridgeFern")).rejects.toThrow(
      "differs",
    );
  });
  it("preserves UUID uniqueness when two members submit concurrently", async () => {
    const r = await Promise.allSettled([
      f.accounts.verify(f.m, "BridgeFern"),
      f.accounts.verify({ ...f.m, id: "456" }, "BridgeFern"),
    ]);
    expect(r.map((a) => a.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
  it("preserves all roles when Hypixel is unavailable", async () => {
    f.api.player.mockRejectedValue(new Error("unavailable"));
    await expect(f.accounts.verify(f.m, "BridgeFern")).rejects.toThrow(
      "unavailable",
    );
    expect([...f.m.roleIds]).toEqual(["friends", "stars:100-role"]);
  });
  it("retains existing tags on provider failure and clears tags only on explicit empty success", async () => {
    await f.accounts.verify(f.m, "BridgeFern");
    f.api.tags.mockRejectedValueOnce(new Error("offline"));
    expect((await f.accounts.refresh(f.m, true)).reputation).toBe(
      "unavailable",
    );
    expect(f.m.roleIds.has("tagged-role")).toBe(true);
    f.api.tags.mockResolvedValue([]);
    await f.accounts.refresh(f.m, true);
    expect([...f.m.roleIds].filter((id) => id.startsWith("tag"))).toEqual([]);
  });
  it("works with optional reputation disabled", async () => {
    const accounts = new Accounts(f.store, {
      resolve: f.api.resolve,
      player: f.api.player,
    });
    f.m.roleIds.add("tag:S-role");
    await accounts.verify(f.m, "BridgeFern");
    expect(f.m.roleIds.has("tag:S-role")).toBe(true);
    expect(f.api.tags).not.toHaveBeenCalled();
  });
  it("reuses fresh stats for refresh and persists its cooldown", async () => {
    await f.accounts.verify(f.m, "BridgeFern");
    await f.accounts.refresh(f.m);
    await expect(f.accounts.refresh(f.m)).rejects.toThrow("Try again");
    expect(f.api.player).toHaveBeenCalledTimes(1);
  });
  it("recovers partial Discord writes on retry, including unlink", async () => {
    const orig = f.m.add;
    f.m.add = vi.fn().mockRejectedValueOnce(new Error("permission"));
    await expect(f.accounts.verify(f.m, "BridgeFern")).rejects.toThrow(
      "permission",
    );
    expect(f.store.account("guild", "123")?.state).toBe("syncing");
    f.m.add = orig;
    await f.accounts.refresh(f.m, true);
    const remove = f.m.remove;
    f.m.remove = vi.fn().mockRejectedValueOnce(new Error("permission"));
    await expect(f.accounts.unlink(f.m)).rejects.toThrow();
    expect(f.store.account("guild", "123")?.state).toBe("unlinking");
    f.m.remove = remove;
    await f.accounts.unlink(f.m);
    expect(f.store.account("guild", "123")).toBeUndefined();
    expect(f.m.roleIds).toEqual(new Set(["friends"]));
    expect(f.store.db.prepare("SELECT * FROM reputation").all()).toEqual([]);
  });
  it.each([
    [0, 0, "stars:0", "fkdr:0"],
    [99, 0.99, "stars:0", "fkdr:0"],
    [100, 1, "stars:100", "fkdr:1"],
    [200, 5, "stars:200", "fkdr:5"],
    [2000, 30, "stars:200", "fkdr:30"],
  ])("matches inclusive lower boundaries %s/%s", (stars, ratio, star, band) => {
    const plan = roles(
      f.store.mappings("guild"),
      { stars, kills: ratio * 100, deaths: 100 },
      undefined,
    );
    expect(plan.wanted).toContain(star + "-role");
    expect(plan.wanted).toContain(band + "-role");
  });
  it("handles a fresh player and positive kills with zero deaths", () => {
    expect(fkdr(0, 0)).toBe(0);
    expect(fkdr(3, 0)).toBe(Infinity);
    expect(
      parsePlayer(
        { success: true, player: { uuid, displayname: "NewPlayer" } },
        uuid,
      ),
    ).toMatchObject({ stars: 0, kills: 0, deaths: 0 });
  });
  it("fails closed on wrong UUID, malformed counts or unknown tag vocabulary", () => {
    expect(() => parsePlayer(raw, "other")).toThrow();
    expect(() =>
      parsePlayer(
        {
          success: true,
          player: { ...raw.player, achievements: { bedwars_level: -1 } },
        },
        uuid,
      ),
    ).toThrow();
    expect(() =>
      parseTags({ uuid, tags: [{ tag_type: "unreviewed" }] }, uuid),
    ).toThrow();
  });
  it("parses documented Coral fields and all six supported classifications", () => {
    const codes = [
      "sniper",
      "blatant_cheater",
      "closet_cheater",
      "confirmed_cheater",
      "replays_needed",
      "caution",
    ];
    expect(
      parseTags(
        {
          uuid,
          tags: codes.map((tag_type) => ({
            tag_type,
            reason: "fixture",
            added_on: 1720000000000,
            hide_username: true,
          })),
        },
        uuid,
      ),
    ).toEqual(["S", "BC", "CC", "CONF", "RN", "C"]);
  });
  it("rejects admin commands at dispatch before member lookup", async () => {
    const editReply = vi.fn();
    const i = {
      inCachedGuild: () => true,
      isChatInputCommand: () => true,
      isButton: () => false,
      isModalSubmit: () => false,
      guild: { id: "guild" },
      user: { id: "user" },
      commandName: "admin",
      memberPermissions: { has: () => false },
      deferReply: vi.fn(),
      editReply,
      deferred: true,
    };
    await interactions(
      f.store,
      f.accounts,
      false,
      new Set(["guild"]),
    )({ ...i, guildId: "guild" } as unknown as Interaction);
    expect(JSON.stringify(editReply.mock.calls[0]?.[0].components)).toContain(
      "administrator",
    );
    expect(() => requireAdmin(null)).toThrow();
  });
  it("registers guild commands and optional Other choice", () => {
    expect(commands(false).map((c) => c.name)).toEqual([
      "help",
      "unlink",
      "refresh",
      "lf",
      "setup",
      "admin",
    ]);
    expect(JSON.stringify(commands(false))).not.toContain('"value":"Other"');
    expect(JSON.stringify(commands(true))).toContain('"value":"Other"');
  });
  it("checks missing Discord permissions and refuses privileged managed roles", async () => {
    const { memberPort } = await import("../src/discord/member.js");
    const m = memberPort({
      displayAvatarURL: () => undefined,
      id: "1",
      roles: { cache: new Map() },
      user: { username: "test", discriminator: "0" },
      guild: {
        id: "2",
        members: { me: { permissions: { has: () => false } } },
      },
    } as never);
    expect(() => m.check(["1"], true)).toThrow("permission");
    expect(() =>
      safeRole({
        editable: true,
        id: "role",
        guild: { id: "guild" },
        managed: false,
        permissions: { bitfield: 8n },
      } as never),
    ).toThrow();
  });
});
