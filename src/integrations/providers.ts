import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { UserError } from "../common.js";
import type { Config } from "../configuration.js";
import { HttpError, RequestManager } from "./http.js";
export const ignSchema = z.string().regex(/^[A-Za-z0-9_]{1,16}$/);
const uuidSchema = z
  .string()
  .regex(/^(?:[\da-f]{32}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i)
  .transform((v) => v.replaceAll("-", "").toLowerCase());
const count = z.number().int().nonnegative().default(0);
const playerSchema = z.object({
  success: z.literal(true),
  player: z
    .object({
      uuid: uuidSchema,
      displayname: ignSchema,
      socialMedia: z
        .object({
          links: z.object({ DISCORD: z.string().optional() }).optional(),
        })
        .optional(),
      achievements: z.object({ bedwars_level: count }).optional(),
      stats: z
        .object({
          Bedwars: z
            .object({ final_kills_bedwars: count, final_deaths_bedwars: count })
            .optional(),
        })
        .optional(),
    })
    .nullable(),
});
export function parsePlayer(raw: unknown, expected: string) {
  const p = playerSchema.parse(raw).player;
  if (!p)
    throw new UserError(
      "This account has no Hypixel player profile. Join hypixel.net first.",
    );
  if (p.uuid !== expected)
    throw new UserError(
      "Hypixel returned a different account. Try again later.",
    );
  return {
    uuid: p.uuid,
    ign: p.displayname,
    discord: p.socialMedia?.links?.DISCORD,
    stars: p.achievements?.bedwars_level ?? 0,
    kills: p.stats?.Bedwars?.final_kills_bedwars ?? 0,
    deaths: p.stats?.Bedwars?.final_deaths_bedwars ?? 0,
  };
}
export type Player = ReturnType<typeof parsePlayer>;
export const tagNames = {
  S: "Sniper",
  BC: "Blatant Cheater",
  CC: "Closet Cheater",
  CONF: "Confirmed Cheater",
  RN: "Replays Needed",
  C: "Caution",
} as const;
export type Tag = keyof typeof tagNames;
export function parseTags(raw: unknown, expected: string) {
  const response = z
    .object({
      uuid: uuidSchema,
      tags: z
        .array(z.object({ tag_type: z.string().trim().min(1).max(64) }))
        .max(128),
    })
    .parse(raw);
  if (response.uuid !== expected)
    throw new UserError("Coral returned a different account.");
  const tags = new Set<Tag>();
  for (const record of response.tags) {
    const normalized = record.tag_type
      .trim()
      .replaceAll("_", " ")
      .toLowerCase();
    const tag = (Object.entries(tagNames) as [Tag, string][]).find(
      ([key, name]) =>
        key.toLowerCase() === normalized ||
        name.toLowerCase() === normalized ||
        (key === "CONF" && normalized === "ccc"),
    );
    if (!tag)
      throw new UserError(
        "Coral returned an unfamiliar classification. Reputation sync is paused.",
      );
    tags.add(tag[0]);
  }
  return [...tags];
}
export interface Providers {
  health?: () => {
    automatic?: { mode: "weekly" | "auto"; guild: string };
    hypixel: boolean;
    urchin: boolean;
    rates: ReturnType<RequestManager["status"]>[];
  };
  reputationEnabled?: boolean;
  resolve: (ign: string) => Promise<{ id: string; name: string }>;
  player: (uuid: string, background?: boolean) => Promise<Player>;
  tags?: (uuid: string, background?: boolean) => Promise<Tag[]>;
}
export function providers(c: Config, db?: DatabaseSync): Providers {
  const minecraft = new RequestManager(
      "Minecraft",
      c.MINECRAFT_LIMIT,
      fetch,
      db,
    ),
    hypixel = new RequestManager("Hypixel", c.HYPIXEL_LIMIT, fetch, db),
    coral = new RequestManager("Urchin", c.URCHIN_LIMIT, fetch, db);
  return {
    reputationEnabled: c.URCHIN_ENABLED,
    health: () => ({
      automatic:
        c.AUTO_REFRESH === "off"
          ? undefined
          : {
              mode: c.AUTO_REFRESH,
              guild: c.AUTO_REFRESH_GUILD_ID ?? [...c.ALLOWED_GUILD_IDS][0]!,
            },
      hypixel: !!c.HYPIXEL_API_KEY,
      urchin: !!c.URCHIN_API_KEY,
      rates: [minecraft, hypixel, coral].map((r) => r.status()),
    }),
    async resolve(ign) {
      const name = ignSchema.parse(ign);
      try {
        return await minecraft.get(
          name.toLowerCase(),
          new URL(
            "https://api.minecraftservices.com/minecraft/profile/lookup/name/" +
              name,
          ),
          {},
          (v) => {
            const profile = z
              .object({ id: uuidSchema, name: ignSchema })
              .parse(v);
            if (profile.name.toLowerCase() !== name.toLowerCase())
              throw new UserError("Minecraft returned a different name.");
            return profile;
          },
          60_000,
        );
      } catch (e) {
        if (e instanceof HttpError && [400, 404].includes(e.status))
          throw new UserError(
            "Minecraft could not find that Java Edition username.",
          );
        throw e;
      }
    },
    async player(uuid, background = false) {
      if (!c.HYPIXEL_API_KEY)
        throw new UserError(
          "Verification and refresh are waiting for an approved Hypixel key.",
        );
      return hypixel.get(
        uuid,
        new URL("https://api.hypixel.net/v2/player?uuid=" + uuid),
        { "API-Key": c.HYPIXEL_API_KEY },
        (v) => parsePlayer(v, uuid),
        0,
        background,
      );
    },
    tags:
      c.URCHIN_ENABLED && c.URCHIN_API_KEY
        ? (uuid, background = false) =>
            coral.get(
              uuid,
              new URL("https://api.urchin.gg/v3/player/tags?player=" + uuid),
              { "X-API-Key": c.URCHIN_API_KEY! },
              (v) => parseTags(v, uuid),
              30_000,
              background,
            )
        : undefined,
  };
}
