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

1. Stop the running bot with Ctrl+C. With the process stopped, back up your local `.env` and the database directory (including any SQLite sidecar files). Retain the same `DATABASE_PATH` when moving the installation.
2. On the first upgrade from a version that predates these launchers, run `git fetch origin main` followed by `git merge --ff-only --no-overwrite-ignore FETCH_HEAD` on a clean `main` checkout. Then run `setup.bat`. For subsequent upgrades, double-click **update.bat**. It checks the current branch and tracked edits, fetches from the clone's origin, fast-forwards, installs dependencies and rebuilds. If a merge, install or build fails, fix the reported error before starting the process. Local settings belong in `.env`; keep the database in the data directory or a dedicated path outside the checkout.
3. For this release, add `ALLOWED_GUILD_IDS` to your existing `.env`. Review the one-time command migration below. On subsequent command changes run **register.bat**. Start one instance with **start.bat**. Startup applies pending SQLite migrations.

## Enable LF channel enforcement

Grant Hula Manage Messages in the configured LF channel and Manage Channels to change its topic. Stop Hula with Ctrl+C, back up the stopped data directory and run `update.bat`, `register.bat`, then `start.bat`. Enforcement begins immediately in saved LF channels. Rerun `/setup matchmaking` with the original channel and notification role to apply the topic. Optionally select the existing Unverified role using `/setup roles slot:unverified role:@Unverified`. Check the role hierarchy and test the five-second reminder in staging.

## Upgrade the verification panel

Stop the current process with Ctrl+C and back up the stopped database directory and local `.env`. Run `update.bat`, `register.bat`, then `start.bat` from the checkout. The first startup applies the verification audit migration. In each server, rerun `/setup verification` with the original verification channel to edit its existing message. Check the security warning and the IGN-only modal with an ordinary member in staging.

## One-time migration from global commands

Confirm that `DISCORD_CLIENT_ID` belongs to the dedicated Hula application. Ensure Hula is installed in every listed guild. From Command Prompt in the checkout run:

```bat
register.bat --clear-global
```

The migration registers Hula’s current commands in every allowed guild first, then clears **all global commands belonging to that application**. If any guild registration fails, global cleanup is skipped. Fix that guild’s ID or installation and rerun. Ordinary `register.bat` only touches guild registrations. In Docker, use `docker compose run --rm hula node dist/register.js --clear-global`. Verify command availability in both staging and production. [Discord application command scopes and bulk overwrite](https://docs.discord.com/developers/interactions/application-commands)

## Operating the PC

A closed console, sleeping PC or interrupted connection affects availability. Restart with **start.bat** after logging in. To troubleshoot, check the last console message and `/setup status`. Hula reports invalid setting names without printing the values. The launchers pause after errors so the message stays visible when opened from Explorer.
