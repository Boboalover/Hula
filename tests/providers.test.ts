import { afterEach, it, expect, vi } from "vitest";
import { providers } from "../src/integrations/providers.js";
import { settings } from "../src/configuration.js";
import { raw, uuid } from "./fixtures.js";
const config = settings.parse({
  ALLOWED_GUILD_IDS: "10000000000000001",
  DISCORD_TOKEN: "test-only",
  DISCORD_CLIENT_ID: "10000000000000000",
  HYPIXEL_API_KEY: "hypixel-fixture",
  URCHIN_ENABLED: "true",
  URCHIN_API_KEY: "coral-fixture",
});
afterEach(() => vi.unstubAllGlobals());
it("uses official read endpoints and header authentication, projects only required fields", async () => {
  const replies = [
    { name: "BridgeFern", id: uuid },
    raw,
    {
      uuid,
      tags: [
        {
          tag_type: "replays_needed",
          reason: "fixture",
          added_on: 1,
          hide_username: true,
        },
      ],
    },
  ];
  const send = vi.fn<typeof fetch>(async () => Response.json(replies.shift()));
  vi.stubGlobal("fetch", send);
  const api = providers(config);
  const identity = await api.resolve("BridgeFern");
  expect(await api.player(identity.id)).toMatchObject({
    stars: 208,
    kills: 1300,
    deaths: 250,
  });
  expect(await api.tags!(identity.id)).toEqual(["RN"]);
  expect(send.mock.calls.map(([url]) => String(url))).toEqual([
    "https://api.minecraftservices.com/minecraft/profile/lookup/name/BridgeFern",
    "https://api.hypixel.net/v2/player?uuid=" + uuid,
    "https://api.urchin.gg/v3/player/tags?player=" + uuid,
  ]);
  expect(send.mock.calls[1]?.[1]?.headers).toEqual({
    "API-Key": "hypixel-fixture",
  });
  expect(send.mock.calls[2]?.[1]?.headers).toEqual({
    "X-API-Key": "coral-fixture",
  });
});
it("explains absent Minecraft accounts and missing production authorization", async () => {
  const send = vi.fn().mockResolvedValue(new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", send);
  const api = providers({ ...config, HYPIXEL_API_KEY: "", URCHIN_API_KEY: "" });
  await expect(api.resolve("Missing")).rejects.toThrow("could not find");
  await expect(api.player(uuid)).rejects.toThrow("approved");
  expect(api.tags).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(1);
});
