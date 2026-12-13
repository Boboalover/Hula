# Host Hula on Windows 11

## First installation

1. Install Git for Windows and Node.js 24.x, version 24.17.0 or later, with npm. Use current-user installation options. If your PC restricts installers, extract the official Windows Node ZIP and PortableGit into folders you own. Add the Node directory (containing `node.exe` and `npm.cmd`) and PortableGit's `cmd` directory to your **user** PATH. Open a new terminal and check `node -v`, `npm.cmd -v` and `git --version`. [Node 24 downloads](https://nodejs.org/dist/latest-v24.x/) · [Git for Windows](https://git-scm.com/downloads/win)
2. Open Command Prompt in a folder you own. Run `git clone https://github.com/Boboalover/Hula.git`. Open the cloned Hula folder in File Explorer. An existing host should keep its checkout, local configuration and database and follow the upgrade steps below.
3. Double-click **setup.bat**. It checks Node, installs the locked dependencies, creates a local `.env` only if absent, and builds Hula. To edit the file, open Command Prompt in the Hula folder and run `notepad .env`.
4. Set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID` for the same Hula Discord application. Set `ALLOWED_GUILD_IDS` to the actual numeric community server ID, optionally followed by a comma and your staging server ID. Double-check both IDs. Hula leaves every other guild it belongs to. Leave `HYPIXEL_API_KEY` blank until the project is approved and keep `URCHIN_ENABLED=false` until authorized. The default database is `data\hula.sqlite`.
5. In the Discord Developer Portal, turn Public Bot off, disable User Install, and enable Guild Install. Install Hula in each allowed server with the documented bot permissions. Double-click **register.bat** to publish guild commands. [Discord configuration and required permissions](configuration.md)
6. Double-click **start.bat** and look for the ready message. Keep the console open and the PC awake. Hula connects outbound to Discord. This deployment uses regular user permissions and requires no Docker, WSL, inbound port or router configuration.
7. In each server, use `/setup roles`, `/setup matchmaking` and `/setup verification`. Select the mentionable BedWars role under `notify` in `/setup matchmaking`. Test with an ordinary member in staging before using live provider keys.

## Update an existing checkout

Use **Command Prompt** in the production checkout with Node 24.17+ on the 24.x line. Run one command at a time and stop on any error. Do not copy the development checkout over the running bot.

1. Choose a maintenance window. Press Ctrl+C in Hula's console and wait for exit. Save a private offline copy of the stopped database directory including sidecars and protect the existing environment separately. Confirm `git status -sb` shows clean main. Record `git rev-parse HEAD` for rollback.
2. **First upgrade from v1** uses the staged updater from the fetched revision because the old batch file lacks backup support. Verify the origin and fetched commit against the release you intend to deploy. The temporary script runs from the current host directory.

```bat
git fetch origin main
git log -1 --oneline FETCH_HEAD
git show FETCH_HEAD:scripts/update.mjs > "%TEMP%\hula-v2-update.mjs"
node "%TEMP%\hula-v2-update.mjs"
```

3. **Later updates** use `update.bat` instead of step 2. The updater requires a real existing database. It builds in an isolated folder, creates a validated update snapshot, migrates a disposable copy, swaps build directories and fast-forwards main. The old build remains in a local `.hula-previous-*` directory. A failed build leaves the installed version intact. Check [recovery](recovery.md) before restarting on failure.
4. After the success message, run these from the same directory.

```bat
register.bat
start.bat
```

5. Wait for storage and ready diagnostics. Run `/setup verification channel:#verify` **using the original channel**. Hula clears the old embeds and edits the recorded message in place, replacing it only if deleted. Check that the warning and all three buttons appear. Moving the panel requires `confirm:true`. The old controls then fail the message ID check. Remove obsolete messages manually.
6. Run `/setup status` and `/admin diagnose`. Keep existing mappings. Repair LF only if necessary with `/setup matchmaking channel:#looking-for-party notify:@BedWars`. Omitting notify disables pings after confirmation. Check the [command guide](commands.md). No avatar change, startup task or additional service is needed.

## One-time migration from global commands

Confirm that `DISCORD_CLIENT_ID` belongs to the dedicated Hula application. Ensure Hula is installed in every listed guild. From Command Prompt in the checkout run:

```bat
register.bat --clear-global
```

The migration registers Hula’s current commands in every allowed guild first, then clears **all global commands belonging to that application**. If any guild registration fails, global cleanup is skipped. Fix that guild’s ID or installation and rerun. Ordinary `register.bat` only touches guild registrations. In Docker, use `docker compose run --rm hula node dist/register.js --clear-global`. Verify command availability in both staging and production. [Discord application command scopes and bulk overwrite](https://docs.discord.com/developers/interactions/application-commands)

## Operating the PC

A closed console, sleeping PC or interrupted connection affects availability. Restart with **start.bat** after logging in. To troubleshoot, check the last console message and `/setup status`. Hula reports invalid setting names without printing the values. The launchers pause after errors so the message stays visible when opened from Explorer.
