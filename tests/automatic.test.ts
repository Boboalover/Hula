import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { DiscordAPIError } from "discord.js";
import { fixture, raw, uuid } from "./fixtures.js";
import {
  AutomaticRefresh,
  cadence,
  scheduleLabel,
} from "../src/modules/automatic.js";
import { Accounts } from "../src/modules/accounts.js";
import { RequestManager } from "../src/integrations/http.js";
import { Busy } from "../src/common.js";
import { parsePlayer, providers } from "../src/integrations/providers.js";
import { settings } from "../src/configuration.js";

const day = 86400000;
let f: ReturnType<typeof fixture>;
const settingsBase = {
  ALLOWED_GUILD_IDS: "1".repeat(18),
  DISCORD_TOKEN: "synthetic",
  DISCORD_CLIENT_ID: "2".repeat(18),
};
beforeEach(async () => {
  vi.useFakeTimers();
  f = fixture();
  await f.accounts.verify(f.m, "BridgeFern");
  f.api.player.mockClear();
  f.api.tags.mockClear();
  f.api.resolve.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  f.store.db.close();
});
function worker(mode: "weekly" | "auto" = "auto", available = true) {
  const manager = new RequestManager("Hypixel", 300);
  const accounts = new Accounts(f.store, {
    ...f.api,
    health: () => ({
      automatic: { guild: "guild", mode },
      hypixel: true,
      urchin: true,
      rates: [
        { ...manager.status(), available },
        new RequestManager("Urchin", 600).status(),
      ],
    }),
  });
  const locks = new Busy();
  const create = () =>
    new AutomaticRefresh(f.store, accounts, locks, new Set(["guild"]));
  const automatic = create(),
    fetchMember = vi.fn(async () => f.m);
  const tick = () => automatic.tick("guild", fetchMember);
  return { accounts, tick, create, locks, fetchMember };
}
it("requires explicit opt-in and a single allowlisted target", () => {
  const c = settings.parse(settingsBase);
  expect(providers(c).health!().automatic).toBeUndefined();
  expect(scheduleLabel(f.store, "guild", f.accounts)).toBe("Off");
  const both = {
    ...settingsBase,
    ALLOWED_GUILD_IDS: settingsBase.ALLOWED_GUILD_IDS + "," + "3".repeat(18),
    AUTO_REFRESH: "auto",
  };
  expect(settings.safeParse(both).success).toBe(false);
  expect(
    settings.safeParse({ ...both, AUTO_REFRESH_GUILD_ID: "4".repeat(18) })
      .success,
  ).toBe(false);
  const enabled = settings.parse({
    ...both,
    AUTO_REFRESH_GUILD_ID: "3".repeat(18),
  });
  expect(providers(enabled).health!().automatic?.guild).toBe("3".repeat(18));
});
it("chooses daily or weekly using the lower provider budget and leaves spare time", () => {
  expect(cadence("auto", 216, 1)).toMatchObject({
    period: day,
    spacing: 300000,
  });
  expect(cadence("auto", 217, 1).period).toBe(7 * day);
  expect(cadence("auto", 1080, 5).period).toBe(day);
  expect(cadence("auto", 1081, 5).period).toBe(day * 7);
  expect(cadence("weekly", 1, 5).period).toBe(7 * day);
});
it("updates IGN, stars, lifetime FKDR and tags once without Minecraft lookup or manual cooldown", async () => {
  const { tick, fetchMember, create } = worker();
  expect(await tick()).toBeUndefined();
  expect(fetchMember).not.toHaveBeenCalled();
  f.store.db.exec("INSERT INTO mappings VALUES('guild','fkdr:7.5','new',1)");
  f.api.player.mockResolvedValue({
    ...parsePlayer(raw, uuid),
    ign: "NewName",
    stars: 111,
    kills: 75,
    deaths: 10,
  });
  f.api.tags.mockResolvedValue(["S"]);
  vi.advanceTimersByTime(day + 1);
  const result = await tick();
  expect(result?.outcome).toBe("synced");
  expect(f.m.nickname).toBe("NewName");
  expect(f.store.account("guild", "123")?.ign).toBe("NewName");
  expect([...f.m.roleIds].sort()).toEqual(
    [
      "friends",
      "verified-role",
      "stars:100-role",
      "new",
      "tagged-role",
      "tag:S-role",
    ].sort(),
  );
  expect(f.api.player).toHaveBeenCalledWith(uuid, true);
  expect(f.api.tags).toHaveBeenCalledWith(uuid, true);
  expect(f.api.resolve).not.toHaveBeenCalled();
  expect(() => f.store.checkCooldown("guild", "123", "refresh")).not.toThrow();
  await create().tick("guild", fetchMember);
  expect(f.api.player).toHaveBeenCalledOnce();
});
it("spreads a full daily cycle across linked members and survives restarts", async () => {
  const w = worker();
  const count = 100;
  for (let i = 1; i < count; i++) {
    const id = "test" + i;
    f.store.link("guild", id, id, "Sample");
  }
  f.store.db.exec("UPDATE accounts SET state='active'");
  vi.advanceTimersByTime(day * 2);
  const fetchOne = vi.fn(async (id: string) => ({
    ...f.m,
    id,
    roleIds: new Set(f.m.roleIds),
  }));
  const results: string[] = [];
  for (let minute = 0; minute < 1440; minute++) {
    const r = await w.create().tick("guild", fetchOne);
    if (r) results.push(r.id);
    vi.advanceTimersByTime(60000);
  }
  expect(results).toHaveLength(count);
  expect(new Set(results).size).toBe(count);
  expect(f.api.player).toHaveBeenCalledTimes(count);
  expect(f.api.tags).toHaveBeenCalledTimes(count);
  expect(f.api.resolve).not.toHaveBeenCalled();
});
it("honors weekly mode, recent manual refresh and skips unlisted guilds", async () => {
  const w = worker("weekly");
  vi.advanceTimersByTime(day * 6);
  expect(await w.tick()).toBeUndefined();
  await w.accounts.refresh(f.m);
  vi.advanceTimersByTime(day);
  await w.create().tick("outside", w.fetchMember);
  expect(await w.tick()).toBeUndefined();
  expect(w.fetchMember).not.toHaveBeenCalled();
  vi.advanceTimersByTime(day * 6 + 1);
  expect((await w.tick())?.outcome).toBe("synced");
});
it("never touches unlinking accounts or calls providers when the budget is reserved", async () => {
  vi.advanceTimersByTime(day * 8);
  expect(await worker("auto", false).tick()).toBeUndefined();
  f.store.db.exec("UPDATE accounts SET state='unlinking'");
  expect(await worker().tick()).toBeUndefined();
  expect(f.api.player).not.toHaveBeenCalled();
});
it("defers while interactive sync holds the member lock and permits only one background job", async () => {
  const w = worker();
  vi.advanceTimersByTime(day * 2);
  await w.locks.run("guild:123", async () => {
    await expect(w.tick()).rejects.toThrow("progress");
  });
  const both = await Promise.all([w.tick(), w.tick()]);
  expect(both.filter(Boolean)).toHaveLength(1);
  expect(w.fetchMember).toHaveBeenCalledOnce();
});
it("postpones a departed member without querying providers or deleting the association", async () => {
  const w = worker();
  vi.advanceTimersByTime(day * 2);
  w.fetchMember.mockRejectedValueOnce(
    new DiscordAPIError(
      { code: 10007, message: "Unknown member" },
      10007,
      404,
      "GET",
      "https://discord.com/api/test",
      {},
    ),
  );
  expect((await w.tick())?.outcome).toBe("absent");
  vi.advanceTimersByTime(day * 2);
  expect(await w.tick()).toBeUndefined();
  expect(f.store.account("guild", "123")).toBeTruthy();
  expect(f.api.player).not.toHaveBeenCalled();
});
it("preserves reputation roles on a failed tag request", async () => {
  const w = worker();
  vi.advanceTimersByTime(day * 2);
  f.api.tags.mockRejectedValueOnce(new Error("offline"));
  expect((await w.tick())?.outcome).toBe("partial");
  expect(f.m.roleIds.has("tag:RN-role")).toBe(true);
});
const url = new URL("https://example.invalid/");
it("keeps all scheduled work paused if the smaller provider budget is exhausted", async () => {
  const low = new RequestManager(
    "Urchin",
    5,
    vi.fn(async () => new Response("{}")),
  );
  await low.get("a", url, {}, Boolean, 0, true);
  const ac = new Accounts(f.store, {
    ...f.api,
    health: () => ({
      automatic: { guild: "guild", mode: "auto" },
      hypixel: true,
      urchin: true,
      rates: [new RequestManager("Hypixel", 300).status(), low.status()],
    }),
  });
  expect(scheduleLabel(f.store, "guild", ac)).toContain(
    "Waiting for API capacity",
  );
});
it("retains the rolling budget through restart while reserving foreground capacity", async () => {
  const send = vi.fn(async () => new Response("{}"));
  const open = () => new RequestManager("Hypixel", 5, send, f.store.db);
  await open().get("a", url, {}, Boolean, 0, true);
  expect(open().status()).toMatchObject({
    scheduled: 1,
    used: 1,
    budget: 1,
    available: false,
  });
  await expect(open().get("b", url, {}, Boolean, 0, true)).rejects.toThrow(
    "deferred",
  );
  await open().get("b", url, {}, Boolean);
  expect(send).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(300001);
  expect(open().status().available).toBe(true);
});
it.each([429, 503, 403])(
  "does not retry scheduled HTTP %i and persists backoff",
  async (status) => {
    const send = vi.fn(
      async () =>
        new Response("{}", { status, headers: { "retry-after": "900" } }),
    );
    const open = () => new RequestManager("Hypixel", 300, send, f.store.db);
    await expect(open().get("a", url, {}, Boolean, 0, true)).rejects.toThrow();
    expect(open().status().available).toBe(false);
    if (status === 429) {
      vi.advanceTimersByTime(600000);
      await expect(open().get("b", url, {}, Boolean)).rejects.toThrow(
        "rate limited",
      );
    }
    expect(send).toHaveBeenCalledOnce();
  },
);
it("backs off at the low provider watermark and keeps manual requests available", async () => {
  const send = vi.fn(
    async () =>
      new Response("{}", {
        headers: {
          "RateLimit-Limit": "60",
          "RateLimit-Remaining": "15",
          "RateLimit-Reset": "40",
        },
      }),
  );
  const manager = new RequestManager("Hypixel", 300, send, f.store.db);
  await manager.get("a", url, {}, Boolean);
  expect(manager.status().available).toBe(false);
  await manager.get("b", url, {}, Boolean);
  expect(send).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(40001);
  expect(manager.status().available).toBe(true);
});
