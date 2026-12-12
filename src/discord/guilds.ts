import { Events, type Client, type Guild } from "discord.js";
import { log } from "../common.js";

export function enforceGuilds(client: Client, allowed: ReadonlySet<string>) {
  const leaving = new Set<string>();
  const leave = async (guild: Guild) => {
    if (allowed.has(guild.id) || leaving.has(guild.id)) return;
    leaving.add(guild.id);
    log("unauthorized_installation", "warn", { guild: guild.id });
    try {
      await guild.leave();
    } catch {
      log("unauthorized_guild_leave_failed", "error", { guild: guild.id });
    } finally {
      leaving.delete(guild.id);
    }
  };
  // Availability events also cover guilds that were offline at startup.
  client.on(Events.GuildCreate, leave);
  client.on(Events.GuildAvailable, leave);
  const sweep = async () => {
    for (const guild of client.guilds.cache.values()) await leave(guild);
  };
  client.on(Events.ClientReady, sweep);
  // Retry failed leaves from the local cache without listing guilds over REST.
  const retry = setInterval(sweep, 300_000);
  retry.unref();
  return () => clearInterval(retry);
}
