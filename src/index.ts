import { saveBackup, integrity } from "./backup.js";
import { audit } from "./discord/logs.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { symbols } from "./discord/ui.js";
import { config } from "./configuration.js";
import { Store } from "./database.js";
import { providers } from "./integrations/providers.js";
import { Accounts } from "./modules/accounts.js";
import { interactions } from "./discord/interactions.js";
import { AutomaticRefresh } from "./modules/automatic.js";
import { memberPort } from "./discord/member.js";
import { Busy, log, UserError } from "./common.js";
import { enforceGuilds } from "./discord/guilds.js";
import { enforceMatchmaking } from "./discord/lf-channel.js";
async function start() {
  const c = config(),
    store = new Store(c.DATABASE_PATH);
  integrity(store.db);
  log("storage_ready", "info", {
    migrations: Number(
      store.db.prepare("SELECT COUNT(*) AS n FROM migrations").get()?.n,
    ),
    backup_hours: c.BACKUP_HOURS,
  });
  const client = new Client({
    partials: [Partials.Message],
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
    allowedMentions: { parse: [], repliedUser: false },
  });
  const api = providers(c, store.db);
  const accounts = new Accounts(store, api),
    locks = new Busy();
  const stopGuildSweep = enforceGuilds(client, c.ALLOWED_GUILD_IDS);
  client.on(
    Events.MessageCreate,
    enforceMatchmaking(store, c.ALLOWED_GUILD_IDS),
  );
  const handle = interactions(
    store,
    accounts,
    c.LF_OTHER,
    c.ALLOWED_GUILD_IDS,
    locks,
  );
  const pending = new Set<Promise<void>>();
  let stopping = false;
  const automatic = new AutomaticRefresh(
    store,
    accounts,
    locks,
    c.ALLOWED_GUILD_IDS,
  );
  const syncOne = async () => {
    if (stopping || !client.isReady()) return;
    const policy = accounts.health?.automatic;
    if (!policy) return;
    const g = client.guilds.cache.get(policy.guild);
    if (!g?.available) return;
    const report = await automatic.tick(g.id, async (id) =>
      memberPort(await g.members.fetch({ user: id, force: true })),
    );
    if (
      report &&
      report.outcome !== "absent" &&
      (report.changes.length || report.outcome !== "synced")
    ) {
      await audit(
        store,
        g,
        "Automatic role refresh",
        [
          "<@" + report.id + "> · " + report.outcome,
          ...report.changes,
          ...(report.result
            ? [
                "Nickname · " +
                  report.result.nickname +
                  " / Urchin · " +
                  report.result.reputation,
              ]
            : ["Check /admin diagnose"]),
        ].join("\n"),
      );
    }
  };
  const refreshTimer =
    c.AUTO_REFRESH !== "off"
      ? setInterval(() => {
          const job = syncOne().catch((e) => {
            if (!(e instanceof UserError))
              log("automatic_refresh_error", "warn");
          });
          pending.add(job);
          void job.finally(() => pending.delete(job));
        }, 60000).unref()
      : undefined;
  client.on(Events.InteractionCreate, (i) => {
    if (stopping) return;
    const work = handle(i).catch(() => log("interaction_error", "warn"));
    pending.add(work);
    void work.finally(() => pending.delete(work));
  });
  const remove = store.db.prepare(
    "DELETE FROM listings WHERE guild=? AND message=?",
  );
  client.on(Events.MessageDelete, (m) => {
    if (!stopping && m.guildId && c.ALLOWED_GUILD_IDS.has(m.guildId))
      remove.run(m.guildId, m.id);
  });
  client.on(Events.MessageBulkDelete, (messages, ch) => {
    if (!stopping && c.ALLOWED_GUILD_IDS.has(ch.guildId))
      store.transaction(() => {
        for (const id of messages.keys()) remove.run(ch.guildId, id);
      });
  });
  client.once(Events.ClientReady, (ready) => {
    void ready.application.emojis
      .fetch()
      .then((list) => {
        for (const e of list.values())
          if (e.name?.startsWith("hula_")) symbols.set(e.name, e.id);
      })
      .catch(() => log("using_unicode_icons", "warn"));

    log("ready", "info", {
      automatic_refresh: c.AUTO_REFRESH,
      hypixel: c.HYPIXEL_API_KEY ? "configured" : "unconfigured",
      urchin: api.tags ? "enabled" : "disabled",
    });
  });
  client.on(Events.Error, () => log("discord_client_error", "error"));
  client.on(Events.ShardReconnecting, () =>
    log("gateway_reconnecting", "warn"),
  );
  client.on(Events.ShardResume, () => log("gateway_resumed"));
  let failed = false,
    copying = false;
  const tick = async () => {
    if (stopping || copying) return;
    copying = true;
    try {
      await saveBackup(c.DATABASE_PATH, "periodic", c.BACKUP_KEEP);
      if (failed)
        for (const g of client.guilds.cache.values())
          if (c.ALLOWED_GUILD_IDS.has(g.id))
            void audit(
              store,
              g,
              "Backups restored",
              "Local integrity validation passed again.",
            );
      failed = false;
    } catch {
      if (!failed)
        for (const g of client.guilds.cache.values())
          if (c.ALLOWED_GUILD_IDS.has(g.id))
            void audit(
              store,
              g,
              "Backup failed",
              "Check local disk space, access and database integrity.",
            );
      failed = true;
      log("backup_failed", "error");
    } finally {
      copying = false;
    }
  };
  const copies = c.BACKUP_HOURS
    ? setInterval(tick, c.BACKUP_HOURS * 3600000).unref()
    : undefined;
  const timer = setInterval(() => {
    try {
      store.prune();
    } catch {
      log("storage_cleanup_failed", "warn");
    }
  }, 300000).unref();
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    stopGuildSweep();
    clearInterval(timer);
    clearInterval(copies);
    clearInterval(refreshTimer);
    await Promise.allSettled(pending);
    await client.destroy();
    store.db.close();
    log("stopped");
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  try {
    await client.login(c.DISCORD_TOKEN);
  } catch (e) {
    await shutdown();
    throw e;
  }
}
start().catch((e) => {
  log("startup_failed", "error", {
    reason:
      e instanceof Error && e.message.startsWith("Invalid settings:")
        ? e.message
        : "Check database path and Discord credentials.",
  });
  process.exitCode = 1;
});
