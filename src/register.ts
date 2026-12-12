import { REST } from "discord.js";
import { config } from "./configuration.js";
import { registerCommands } from "./discord/registration.js";
import { log } from "./common.js";
try {
  const c = config();
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--clear-global"))
    throw new Error("Usage: register [--clear-global]");
  await registerCommands(
    new REST().setToken(c.DISCORD_TOKEN),
    c,
    args[0] === "--clear-global",
  );
} catch (e) {
  log("command_registration_failed", "error", {
    reason:
      e instanceof Error &&
      (e.message.startsWith("Invalid settings:") ||
        e.message.startsWith("Usage:"))
        ? e.message
        : "Check the Discord credentials and installation in each allowed guild.",
  });
  process.exitCode = 1;
}
