import { z } from "zod";
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
const limit = (n: number) =>
  z.coerce.number().int().min(1).max(10000).default(n);
export const settings = z.object({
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
  HYPIXEL_LIMIT: limit(300),
  URCHIN_LIMIT: limit(600),
  MINECRAFT_LIMIT: limit(100),
});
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
