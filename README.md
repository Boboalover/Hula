# Hula

A lightweight Hypixel BedWars verification, reputation and matchmaking Discord bot.

Members link a Minecraft Java account through Hypixel social settings, receive their server’s existing BedWars roles, and use `/lf` to find teammates. LF posts identify the author so members can contact each other directly. Hula is an independent community project, unaffiliated with Hypixel, Mojang, Discord and Urchin.

## Run locally

Use Node.js 24 LTS (24.17 or newer in the 24.x line) and npm. From the repository directory, copy `.env.example` to `.env` and set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID` for a dedicated Hula application. Add the Hypixel key when Hula's application is approved. A missing key leaves Discord setup and existing members’ matchmaking available.

```sh
npm ci
npm run build
npm run register
npm start
```

Registration publishes Hula's global guild-context command definitions. Run it on installation and when command definitions or `LF_OTHER` change. Database migrations run on startup. See [server setup and API configuration](docs/configuration.md).

## Run with Docker

Create the same `.env` in the project directory and run the following from that directory.

```sh
docker compose build
docker compose run --rm hula node dist/register.js
docker compose up -d
docker compose logs -f hula
```

The service runs as the non-root Node user. The named volume `hula-data` holds SQLite across restarts. Deploy **one bot process** with a writable local volume. Stop the service and back up the entire volume before upgrading. Keep the volume when recreating the service. Restore a backup into a stopped service using the corresponding application version, then start the service to apply later migrations.

## Member commands

| Action                         | Result                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| Verify button                  | Opens a private IGN modal. A matching Hypixel Discord link associates the account. |
| `/lf mode:4s stars:200 fkdr:5` | Posts to the configured LF channel. Requirements and a short message are optional. |
| `/refresh`                     | Synchronizes nickname, BedWars brackets and available reputation tags.             |
| `/unlink`                      | Removes Hula’s roles, association, saved player data and notification preferences. |
| `/help`                        | Shows member instructions and the opt-in toggle when notifications are configured. |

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
- [Embed and role design](docs/design.md)
- [Security and dispute resolution](SECURITY.md)
- [Release validation and next steps](docs/roadmap.md)
