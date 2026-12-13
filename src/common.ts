export class UserError extends Error {}
export class CooldownError extends UserError {}
export const cooldownMs = 30 * 60_000;
// Only explicitly selected fields reach stdout. Provider bodies and Discord errors can contain secrets.
export function log(
  event: string,
  level: "info" | "warn" | "error" = "info",
  details: Record<string, string | number> = {},
) {
  const levels = ["info", "warn", "error"];
  if (levels.indexOf(level) < levels.indexOf(process.env.LOG_LEVEL || "info"))
    return;
  if (process.stdout.isTTY) {
    const fields = Object.entries(details).map(
      ([key, value]) => key + "=" + value,
    );
    console.log(
      new Date().toLocaleTimeString(),
      level.toUpperCase(),
      event.replaceAll("_", " "),
      ...fields,
    );
    return;
  }
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      event,
      ...details,
    }),
  );
}
export class Busy {
  private active = new Set<string>();
  async run<T>(key: string, fn: () => Promise<T>) {
    const [guild, action] = key.split(":");
    if (
      this.active.has(key) ||
      this.active.has(guild + ":setup") ||
      (action === "setup" &&
        [...this.active].some((id) => id.startsWith(guild + ":")))
    )
      throw new UserError(
        "An operation is already in progress. Try again shortly.",
      );
    this.active.add(key);
    try {
      return await fn();
    } finally {
      this.active.delete(key);
    }
  }
}
