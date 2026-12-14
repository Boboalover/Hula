# Hula 2.0

![Welcome to Hula](assets/banners/welcome.png)

Hula is a non-commercial Discord bot for account verification and BedWars matchmaking in a single Hypixel player community. Its guild allowlist supports the community server and a separate staging server.

Members link a Minecraft Java account through Hypixel social settings, receive their server’s existing BedWars roles, and use `/lf` to find teammates. Every LF post can ping the server’s configured BedWars role. Stars and FKDR are optional requirements shown on the card. LF posts identify the author so members can contact each other directly. Hula is an independent community project, unaffiliated with Hypixel, Mojang, Discord and Urchin.

[Desktop and mobile mockups](docs/previews/README.md) · [Commands](docs/commands.md) · [Upgrading an existing PC](docs/windows.md#update-an-existing-checkout) · [Backup and recovery](docs/recovery.md)

My Account shows linked roles, sync status and BedWars alerts without requesting player data. Refresh roles or confirm a disconnect privately. Authors and administrators can edit and close new listings in place. Only the original publication can notify BedWars. Listings have no automatic expiry.

![Offline LF mockup at desktop and mobile widths](docs/previews/08.png)

## Host on Windows 11

Install Node.js 24.17+ from the 24.x line with npm, and Git for Windows. Clone this repository into a folder owned by your Windows user. Double-click `setup.bat`, edit the local `.env`, run `register.bat`, then `start.bat`. For the first v2 update, follow the Windows bootstrap instructions before using the new updater. [Windows installation, updates and migration](docs/windows.md)

## Run from a terminal

Use Node.js 24 LTS (24.17 or newer in the 24.x line) and npm. For a new installation, copy `.env.example` to `.env`. Set `DISCORD_TOKEN`, `DISCORD_CLIENT_ID` and `ALLOWED_GUILD_IDS`. Enter the exact server IDs for the community and any staging server, separated by commas. Hula automatically leaves other servers. Leave the Hypixel key blank until the project has approved API access. Discord setup and existing members’ matchmaking work independently.

```sh
npm ci
npm run build
npm run register
npm start
```

Registration publishes commands separately in each allowed guild. Run it on installation and when commands, the guild list or `LF_OTHER` change. Existing installations can register locally scoped commands and remove the old global definitions with `npm run register -- --clear-global`. Restart Hula after editing its environment. Database migrations run on startup. [Server setup and API configuration](docs/configuration.md)

## Run with Docker

Create the same `.env` in the project directory and run the following from that directory.

```sh
docker compose build
docker compose run --rm hula node dist/register.js
docker compose up -d
docker compose logs -f hula
```

The service runs as the non-root Node user. The named volume `hula-data` holds SQLite across restarts. Deploy **one bot process** with a writable local volume. Stop the service and back up the entire volume before upgrading. Keep the volume when recreating the service. Restore a backup into a stopped service using the corresponding application version, then start the service to apply later migrations.

## Hypixel API use

Verification resolves a Minecraft Java username through Minecraft Services, then requests one profile from the authenticated Hypixel `GET /v2/player?uuid=<uuid>` endpoint. Verification reads the current Discord social link to avoid accepting a stale association. Member `/refresh` and targeted `/admin refresh` reuse cached BedWars counters for five minutes. Hula computes lifetime FKDR locally. LF and account overviews use local data. Scheduled role updates are **off by default**. For a small community whose provider terms and application scope cover this use, see [optional scheduled refresh](docs/configuration.md#scheduled-role-refresh).

The default local ceiling is 300 requests per rolling five minutes. Operators should lower it to match their allocation. Hula coalesces concurrent lookups for the same UUID, respects provider reset and retry headers, and bounds retries. Member refreshes have a separate 30-minute cooldown. [Configuration and provider policies](docs/configuration.md)

## Administrator-assisted verification

A server administrator can run `/admin verify member:@member ign:BridgeFern` when a member prefers to keep Discord off their Hypixel profile. Hula still retrieves the authenticated player profile and checks account uniqueness. The private confirmation shows the assigned roles and Urchin status. Review the association method with `/admin status`. [Security and disputes](SECURITY.md)

## Member commands

Use `/lf` for matchmaking requests. Hula removes regular human messages in the configured channel and displays a five-second reminder. Grant **Manage Messages** there and **Manage Channels** for topic setup. The optional `unverified` role works with welcome bots. [Role and channel configuration](docs/configuration.md)

| Action                         | Result                                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Verify Account button          | Opens a private IGN modal. A matching Hypixel Discord link associates the account.                             |
| `/lf mode:4s stars:200 fkdr:5` | Posts to the configured LF channel. Requirements and a short message are optional.                             |
| `/refresh`                     | Synchronizes nickname, BedWars brackets and available reputation tags.                                         |
| `/unlink`                      | Confirms removal of the association, profile and managed roles. Existing listings and the LF cooldown survive. |
| `/help`                        | Shows member instructions and the opt-in toggle when notifications are configured.                             |

Successful LF posts and self-refreshes have independent 30-minute cooldowns. Users can run the test suite with no Discord application or provider keys.

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

## Operations

- [Configuration and provider permissions](docs/configuration.md)
- [Architecture, persistence and recovery](docs/architecture.md)
- [Components V2 and original artwork](docs/design.md)
- [Security and dispute resolution](SECURITY.md)
- [Release validation and next steps](docs/roadmap.md)
