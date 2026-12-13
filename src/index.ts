import { Client, Events, GatewayIntentBits } from "discord.js";
import { symbols } from "./discord/ui.js";
import { config } from "./configuration.js";
import { Store } from "./database.js";
import { providers } from "./integrations/providers.js";
import { Accounts } from "./modules/accounts.js";
import { interactions } from "./discord/interactions.js";
import { log } from "./common.js";
import { enforceGuilds } from "./discord/guilds.js";
import { enforceMatchmaking } from "./discord/lf-channel.js";
async function start() {
  const c = config(),
    store = new Store(c.DATABASE_PATH);
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
    allowedMentions: { parse: [], repliedUser: false },
  });
  const api = providers(c);
  const stopGuildSweep = enforceGuilds(client, c.ALLOWED_GUILD_IDS);
  client.on(
    Events.MessageCreate,
    enforceMatchmaking(store, c.ALLOWED_GUILD_IDS),
  );
  client.on(
    Events.InteractionCreate,
    interactions(
      store,
      new Accounts(store, api),
      c.LF_OTHER,
      c.ALLOWED_GUILD_IDS,
    ),
  );
  client.once(Events.ClientReady, (ready) => {
    void ready.application.emojis
      .fetch()
      .then((list) => {
        for (const e of list.values())
          if (e.name?.startsWith("hula_")) symbols.set(e.name, e.id);
      })
      .catch(() => log("using_unicode_icons", "warn"));

    log("ready", "info", {
      hypixel: c.HYPIXEL_API_KEY ? "configured" : "unconfigured",
      urchin: api.tags ? "enabled" : "disabled",
    });
  });
  client.on(Events.Error, () => log("discord_client_error", "error"));
  const timer = setInterval(() => store.prune(), 300_000);
  timer.unref();
  const shutdown = () => {
    stopGuildSweep();
    clearInterval(timer);
    void client.destroy();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  await client.login(c.DISCORD_TOKEN);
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
