import { REST, Routes } from "discord.js";
import { config } from "./configuration.js";
import { commands } from "./discord/commands.js";
import { log } from "./common.js";
try {
  const c = config();
  await new REST()
    .setToken(c.DISCORD_TOKEN)
    .put(Routes.applicationCommands(c.DISCORD_CLIENT_ID), {
      body: commands(c.LF_OTHER),
    });
  log("commands_registered");
} catch {
  log("command_registration_failed_check_credentials_and_settings", "error");
  process.exitCode = 1;
}
