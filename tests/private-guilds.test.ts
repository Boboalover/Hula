import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Events, Routes, type Client, type Interaction } from "discord.js";
import { settings } from "../src/configuration.js";
import { enforceGuilds } from "../src/discord/guilds.js";
import { registerCommands } from "../src/discord/registration.js";
import { interactions } from "../src/discord/interactions.js";
import { fixture } from "./fixtures.js";

const community = "123456789012345678",
  staging = "234567890123456789";
const base = {
  DISCORD_TOKEN: "test-only",
  DISCORD_CLIENT_ID: "345678901234567890",
};
const cfg = settings.parse({
  ...base,
  ALLOWED_GUILD_IDS: community + ", " + staging,
});
afterEach(() => vi.useRealTimers());
describe("private installation", () => {
  it.each([
    undefined,
    "",
    "  ",
    "all",
    community + ",",
    "0" + community,
    "18446744073709551616",
    "1e17",
    community + ", ," + staging,
  ])("rejects an absent or malformed allowlist %j", (value) => {
    expect(
      settings.safeParse({ ...base, ALLOWED_GUILD_IDS: value }).success,
    ).toBe(false);
  });
  it("preserves snowflake precision, trims whitespace and deduplicates entries", () => {
    expect(
      settings.parse({
        ...base,
        ALLOWED_GUILD_IDS: " " + community + "," + community + " , " + staging,
      }).ALLOWED_GUILD_IDS,
    ).toEqual(new Set([community, staging]));
    expect(cfg.URCHIN_ENABLED).toBe(false);
    expect(cfg.HYPIXEL_API_KEY).toBeUndefined();
  });
  it.each([null, "456789012345678901"])(
    "rejects interactions before dispatch or DB access for %j",
    async (guildId) => {
      const f = fixture();
      try {
        const reply = vi.fn().mockResolvedValue(undefined),
          inCachedGuild = vi.fn(),
          guildRead = vi.spyOn(f.store, "guild");
        const interaction = {
          guildId,
          isRepliable: () => true,
          reply,
          inCachedGuild,
        };
        await interactions(
          f.store,
          f.accounts,
          false,
          cfg.ALLOWED_GUILD_IDS,
        )(interaction as unknown as Interaction);
        expect(reply).toHaveBeenCalledOnce();
        expect(inCachedGuild).not.toHaveBeenCalled();
        expect(guildRead).not.toHaveBeenCalled();
        expect(f.api.player).not.toHaveBeenCalled();
      } finally {
        f.store.db.close();
      }
    },
  );
  it("leaves unapproved startup guilds and new installations, retries a failed leave, and keeps both allowed guilds", async () => {
    vi.useFakeTimers();
    const make = (id: string) => ({
      id,
      leave: vi.fn().mockResolvedValue(undefined),
    });
    const good = make(community),
      stage = make(staging),
      bad = make("bad"),
      later = make("later");
    bad.leave.mockRejectedValueOnce(new Error("network"));
    const cache = new Map([good, stage, bad].map((g) => [g.id, g]));
    const client = Object.assign(new EventEmitter(), { guilds: { cache } });
    const stop = enforceGuilds(
      client as unknown as Client,
      cfg.ALLOWED_GUILD_IDS,
    );
    try {
      client.emit(Events.ClientReady);
      await vi.advanceTimersByTimeAsync(0);
      expect(bad.leave).toHaveBeenCalledTimes(1);
      client.emit(Events.GuildCreate, later);
      client.emit(Events.GuildCreate, stage);
      client.emit(Events.GuildAvailable, good);
      await vi.advanceTimersByTimeAsync(300_000);
      expect(bad.leave).toHaveBeenCalledTimes(2);
      expect(later.leave).toHaveBeenCalledOnce();
      expect(stage.leave).not.toHaveBeenCalled();
      expect(good.leave).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
  it("registers complete commands only in the two allowed guilds without provider keys", async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    await registerCommands({ put }, cfg);
    expect(put.mock.calls.map(([url]) => url)).toEqual(
      [community, staging].map((id) =>
        Routes.applicationGuildCommands(cfg.DISCORD_CLIENT_ID, id),
      ),
    );
    expect(
      put.mock.calls[0]?.[1].body.map((c: { name: string }) => c.name),
    ).toEqual(["help", "unlink", "refresh", "lf", "setup", "admin"]);
  });
  it("clears legacy globals only on explicit migration and after successful guild registration", async () => {
    const put = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("guild unavailable"));
    await expect(registerCommands({ put }, cfg, true)).rejects.toThrow();
    expect(put).toHaveBeenCalledTimes(2);
    put.mockClear().mockResolvedValue(undefined);
    await registerCommands({ put }, cfg, true);
    expect(put).toHaveBeenLastCalledWith(
      Routes.applicationCommands(cfg.DISCORD_CLIENT_ID),
      { body: [] },
    );
  });
});
