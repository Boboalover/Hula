import { z } from "zod";
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
const limit = (n: number) =>
  z.coerce.number().int().min(1).max(10000).default(n);
const guildId = z
  .string()
  .regex(/^[1-9]\d{16,19}$/)
  .refine((id) => id.length < 20 || id <= "18446744073709551615");
export const settings = z
  .object({
    ALLOWED_GUILD_IDS: z
      .string()
      .transform((value) => value.split(",").map((id) => id.trim()))
      .pipe(z.array(guildId).min(1))
      .transform((ids) => new Set(ids)),
    DISCORD_TOKEN: z.string().trim().min(1),
    DISCORD_CLIENT_ID: z.string().regex(/^\d{17,20}$/),
    HYPIXEL_API_KEY: z.string().trim().optional(),
    URCHIN_API_KEY: z.string().trim().optional(),
    DATABASE_PATH: z
      .string()
      .optional()
      .transform((v) => v || "data/hula.sqlite"),
    LOG_LEVEL: z.preprocess(
      (v) => v || "info",
      z.enum(["info", "warn", "error"]),
    ),
    URCHIN_ENABLED: flag,
    LF_OTHER: flag,
    AUTO_REFRESH: z.enum(["off", "weekly", "auto"]).default("off"),
    AUTO_REFRESH_GUILD_ID: z.preprocess(
      (v) => (v === "" ? undefined : v),
      guildId.optional(),
    ),
    BACKUP_HOURS: z.coerce.number().int().min(0).max(168).default(0),
    BACKUP_KEEP: z.coerce.number().int().min(1).max(365).default(7),
    HYPIXEL_LIMIT: limit(300),
    URCHIN_LIMIT: limit(600),
    MINECRAFT_LIMIT: limit(100),
  })
  .refine(
    (c) =>
      c.AUTO_REFRESH === "off" ||
      (c.AUTO_REFRESH_GUILD_ID
        ? c.ALLOWED_GUILD_IDS.has(c.AUTO_REFRESH_GUILD_ID)
        : c.ALLOWED_GUILD_IDS.size === 1),
    { path: ["AUTO_REFRESH_GUILD_ID"] },
  );
export type Config = z.infer<typeof settings>;
export function config() {
  const r = settings.safeParse(process.env);
  if (!r.success)
    throw new Error(
      "Invalid settings: " +
        r.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  return r.data;
}
