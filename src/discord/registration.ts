import { Routes, type REST } from "discord.js";
import type { Config } from "../configuration.js";
import { log } from "../common.js";
import { commands } from "./commands.js";

export async function registerCommands(
  rest: Pick<REST, "put">,
  c: Config,
  clearGlobal = false,
) {
  const body = commands(c.LF_OTHER);
  for (const guild of c.ALLOWED_GUILD_IDS) {
    await rest.put(
      Routes.applicationGuildCommands(c.DISCORD_CLIENT_ID, guild),
      { body },
    );
    log("guild_commands_registered", "info", { guild });
  }
  if (clearGlobal) {
    // An empty bulk overwrite removes the dedicated Hula app's old global definitions.
    await rest.put(Routes.applicationCommands(c.DISCORD_CLIENT_ID), {
      body: [],
    });
    log("legacy_global_commands_removed");
  }
}
