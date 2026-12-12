# Configure Hula

## Discord installation

Set **Public Bot** off in the Developer Portal, enable **Guild Install** and disable **User Install**. Install Hula only in the listed community and staging guilds. In Discord, enable Developer Mode, right-click each server icon and choose **Copy Server ID**. Add the IDs to `ALLOWED_GUILD_IDS` before starting the process. Hula validates the entire list before opening SQLite or connecting, rejects DMs and unlisted guild interactions, and leaves unlisted guilds during startup and on new installations. An unsuccessful leave is retried while the bot remains connected. Removing an ID and restarting causes Hula to leave that server. Re-adding it requires a new invitation and registration.

Create a dedicated application and bot named Hula in the Developer Portal. Install it to the community server with the `bot` and `applications.commands` scopes. Enable the Guilds intent only. Place Hula's highest role above every role it manages and above members whose nicknames it updates. Discord protects the server owner’s nickname. [Developer Portal](https://discord.com/developers/applications) · [Discord permissions and hierarchy](https://docs.discord.com/developers/topics/permissions)

| Permission                               | Use                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------- |
| View Channel, Send Messages, Embed Links | Verification panel and LF posts in their dedicated channels                      |
| Read Message History                     | Locate and update the existing panel                                             |
| Manage Roles                             | Assign/remove individual mapped roles, configure hoisting and channel overwrites |
| Manage Nicknames                         | Synchronize Minecraft IGNs                                                       |
| Manage Channels                          | Create the dedicated LF text channel when one is not supplied                    |

Keep Administrator off for the bot. The human running setup or moderation commands needs Administrator. Hula checks that permission again when it receives the interaction.

1. Prepare the Verified role and existing star/FKDR roles. Use regular member roles with basic chat or voice permissions. Keep staff permissions and private staff-channel grants on separate roles. Keep the verification channel visible to newcomers.
2. Run `/setup roles slot:verified role:@Verified`. Select roles from Discord's picker. Hula stores their IDs.
3. Map each lower bound, starting with `stars:0` and `fkdr:0`. For example, assign `stars:200` to your 200–299 role when the next lower bound is 300. For the example brackets, use star minima 0, 100, 200, 300, 400, 500, 1000, 2000 and FKDR minima 0, 1, 3, 5, 7, 10, 15, 30. FKDR accepts decimal bounds. Omit the role to retire a slot. Superseded IDs remain managed for cleanup on the next refresh.
4. If using Coral, map `tagged` and each of `tag:S`, `tag:BC`, `tag:CC`, `tag:CONF`, `tag:RN`, `tag:C`. Place Tagged above other hoisted member roles if it should determine a member's category. Hula sets hoisting for the umbrella and clears it on individual badges. Configure role icons in Discord Server Settings. [Badge examples](design.md)
5. Run `/setup matchmaking` to create a gated `#looking-for-party` channel. Supply `channel` to use an existing dedicated text channel. Setup denies View Channel for everyone, grants visibility to Verified and preserves Hula’s access. Resolve other explicit visibility grants before setup. Verified members receive Send Messages and Use Application Commands so the Discord composer can submit /lf.
6. Optionally select a separate, mentionable, self-selected role under `notify` for unrestricted LF posts. Members can toggle it via `/help`. Omit it on a later matchmaking setup to disable the unrestricted ping. For filtered posts, use the notification mappings below.
7. Run `/setup verification channel:#verify` to publish the persistent panel. Repeat to update it or replace a deleted message. `/setup status` shows bindings. Discord makes the root of a command with subcommands non-invocable, so entering `/setup` opens its choices. [Discord subcommands](https://docs.discord.com/developers/interactions/application-commands#subcommands-and-subcommand-groups)

## LF notification roles

Use an existing, mentionable opt-in matchmaking role whose members meet the named minimum. For example, run `/setup notifications metric:Stars minimum:200 role:@LF-200-plus` and `/setup notifications metric:Lifetime FKDR minimum:2.5 role:@LF-2.5-plus`. Staff manage these roles and their eligibility in Discord. The toggle in `/help` controls the unrestricted role only.

| Requirements in the post | Audience                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Neither                  | The unrestricted opt-in role, when configured                                                                                        |
| Stars only or FKDR only  | The role mapped to that exact metric and minimum. An unmapped minimum, deleted role or disabled role mention produces a silent post. |
| Both stars and FKDR      | Silent post displaying both requirements. Mentioning two roles in Discord would reach members of either role.                        |

Each post can mention at most one configured role. Hula selects it using SQLite and the Discord role cache. Use `/setup status` to see the mappings. Repeat `/setup notifications` with a different role to replace a mapping, or omit the role to remove it. Select distinct roles for different thresholds and reserve automatic BedWars bracket roles for verification.

## Environment

| Setting                                        | Meaning                                                                                                                                                                                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DISCORD_TOKEN / DISCORD_CLIENT_ID              | Bot token and application ID belonging to the same dedicated application                                                                                                                                                                  |
| ALLOWED_GUILD_IDS                              | Required comma-separated Discord server IDs. Whitespace around entries is allowed. Each ID must be a canonical decimal snowflake of 17–20 digits within the unsigned 64-bit range. Blank entries fail validation. Duplicates are ignored. |
| HYPIXEL_API_KEY                                | Leave blank until the new application is approved for Hula.                                                                                                                                                                               |
| URCHIN_ENABLED / URCHIN_API_KEY                | Defaults to false. Enable and supply a key authorized for this deployment to read tags.                                                                                                                                                   |
| DATABASE_PATH                                  | Local SQLite file, default `data/hula.sqlite`. Compose sets the mounted path.                                                                                                                                                             |
| LOG_LEVEL                                      | info, warn or error. Blank selects info.                                                                                                                                                                                                  |
| HYPIXEL_LIMIT / URCHIN_LIMIT / MINECRAFT_LIMIT | Per-provider local caps per rolling five minutes. Defaults are 300, 600 and 100. Lower these to match your allocation.                                                                                                                    |
| LF_OTHER                                       | Set true and register commands again to include Other.                                                                                                                                                                                    |

### Hypixel and Minecraft

The previous application was withdrawn. Submit the new application with the completed repository. While the key is blank, command registration, setup, the Verify panel and LF for existing verified members are available. New verifications require a successful authenticated Hypixel response.

Register the actual bot and intended use in Hypixel's developer dashboard. Under the published policy a Personal application can serve a non-monetized project. Monetization, team management, or a request for higher limits requires a Production application. The displayed quota alone does not establish approval. Hula resolves an IGN through Minecraft Services, then sends the UUID to `GET /v2/player` with the Hypixel key in the `API-Key` header. The adapter extracts the social link, canonical profile name, level, lifetime final kills and deaths. Rate-limit response headers apply alongside the configured five-minute cap. [Hypixel API policy](https://developer.hypixel.net/policies/) · [Player API](https://api.hypixel.net/#tag/Player-Data) · [Minecraft Services example lookup](https://api.minecraftservices.com/minecraft/profile/lookup/name/jeb_)

### Urchin Coral

Confirm the developer key or other deployment-specific authorization with Urchin before enabling. The read endpoint `GET /v3/player/tags?player=<uuid>` accepts `X-API-Key`. Coral documents Tags permission for writes. Hula only needs the single-player read. Developer keys have individually assigned quotas. The 600/5-minute personal allowance is shared across the account. Hula recognizes an empty successful list as removal. A 404, 403, schema change or unknown classification preserves previous roles. An unavailable integration leaves verification, ordinary role sync and matchmaking operational. Publish no collected blacklist or tagger details. [Coral API](https://urchin.gg/docs) · [OpenAPI schema](https://api.urchin.gg/openapi.json) · [Urchin terms §§3–5](https://urchin.gg/terms)
