# Configure Hula

## Discord installation

Set **Public Bot** off in the Developer Portal, enable **Guild Install** and disable **User Install**. Install Hula only in the listed community and staging guilds. In Discord, enable Developer Mode, right-click each server icon and choose **Copy Server ID**. Add the IDs to `ALLOWED_GUILD_IDS` before starting the process. Hula validates the entire list before opening SQLite or connecting, rejects DMs and unlisted guild interactions, and leaves unlisted guilds during startup and on new installations. An unsuccessful leave is retried while the bot remains connected. Removing an ID and restarting causes Hula to leave that server. Re-adding it requires a new invitation and registration.

Create a dedicated application and bot named Hula in the Developer Portal. Install it to the community server with the `bot` and `applications.commands` scopes. Hula uses the standard Guilds and Guild Messages intents. Leave Message Content and other privileged intents off. Place Hula's highest role above every role it manages and above members whose nicknames it updates. Discord protects the server owner’s nickname. [Developer Portal](https://discord.com/developers/applications) · [Discord permissions and hierarchy](https://docs.discord.com/developers/topics/permissions)

| Permission                               | Use                                                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| View Channel, Send Messages, Embed Links | Verification panel and LF posts in their dedicated channels                                          |
| Attach Files                             | Upload the verification banner. Allow attachments where private banner and export controls are used. |
| Read Message History                     | Locate and update the existing panel and read LF listings                                            |
| Manage Roles                             | Assign/remove individual mapped roles, configure hoisting and channel overwrites                     |
| Manage Nicknames                         | Synchronize Minecraft IGNs                                                                           |
| Manage Channels                          | Create the LF channel or update its topic                                                            |

Grant Hula **Manage Messages** in the configured LF channel. Existing channels can grant it through a channel override. Automatic channel creation requires Manage Messages and Manage Channels at server level. Keep Administrator off for the bot. The human running setup or moderation commands needs Administrator. Hula checks that permission again when it receives the interaction.

1. Prepare the Verified role and existing star/FKDR roles. Use regular member roles with basic chat or voice permissions. Keep staff permissions and private staff-channel grants on separate roles. Keep the verification channel visible to newcomers.
2. Run `/setup roles slot:verified role:@Verified`. Select roles from Discord's picker. Hula stores their IDs.
3. Map each lower bound, starting with `stars:0` and `fkdr:0`. For example, assign `stars:200` to your 200–299 role when the next lower bound is 300. For the example brackets, use star minima 0, 100, 200, 300, 400, 500, 1000, 2000 and FKDR minima 0, 1, 3, 5, 7, 10, 15, 30. FKDR accepts decimal bounds. Omit the role to retire a slot. Superseded IDs remain managed for cleanup on the next refresh.
4. If using Coral, map `tagged` and each of `tag:S`, `tag:BC`, `tag:CC`, `tag:CONF`, `tag:RN`, `tag:C`. Place Tagged above other hoisted member roles if it should determine a member's category. Manual mapping prompts before changing hoisting for the umbrella or individual badges. Automatic setup leaves role appearance untouched. Configure role icons in Discord Server Settings. [Badge examples](design.md)
5. Run `/setup matchmaking` to create a gated `#looking-for-party` channel. Supply `channel` to use an existing dedicated text channel. Setup denies View Channel for everyone, grants visibility to Verified and preserves Hula’s access. Resolve other explicit visibility grants before setup. Verified members receive Send Messages and Use Application Commands so the Discord composer can submit /lf.
6. Select the mentionable **BedWars** role under `notify` in `/setup matchmaking`. Omit it to disable LF pings.
7. Run `/setup verification channel:#verify` to publish the persistent panel. Repeat to update it or replace a deleted message. `/setup status` shows bindings. Discord makes the root of a command with subcommands non-invocable, so entering `/setup` opens its choices. [Discord subcommands](https://docs.discord.com/developers/interactions/application-commands#subcommands-and-subcommand-groups)

## Welcome roles and the LF channel

Map a separate welcome role below Hula using `/setup roles slot:unverified role:@Unverified`. A welcome bot can assign it on join. Hula removes it after automatic or administrator-assisted verification and on refresh. Both unlink commands restore the current mapping for members still in the server. Omit the role to retire the mapping. The optional mapping uses the existing SQLite role table. Review the verification roles with `/setup status`.

Use `/setup matchmaking channel:#looking-for-party notify:@BedWars` to validate permissions and set the channel topic. Include your existing notification role if you want to keep pings enabled. The topic directs members to use `/lf`. The Guild Messages listener ignores bots, webhooks, system messages, other channels and unlisted servers. It removes ordinary human messages, including those from administrators, before posting a public reminder that mentions only the author. The reminder has a five-second deletion timer and a five-second per-member cooldown. Additional messages during the cooldown are still removed. Discord latency and outages can delay or prevent cleanup. The bot uses message metadata and requires no Message Content access.

## BedWars notifications

Every LF post mentions the configured BedWars role once when it is available and mentionable. Stars and lifetime FKDR appear only as optional listing requirements. Members can opt in or out through `/help`. Hula stores the role ID, so renaming it preserves the setting.

The existing notification role and opt-ins carry forward. A mention in a text display targets that role alone on first publication. Discord and member settings determine actual delivery.

## Control Center

Run `/setup status` after registration. Choose a category to inspect up to twelve bindings per page. `/admin diagnose` checks Discord and local storage. Its usage numbers reflect local rolling five-minute counters across restarts. One recent error per provider remains visible for up to an hour in memory. A configured key has not necessarily been accepted by its provider.

### Detecting roles

- `/setup prestiges` recognizes Stone at the 0 lower bound, Iron through Amethyst at 100–900, Rainbow at 1000, Iron Prime through Amethyst Prime at 1100–1900, Mirror at 2000, then named 100-star steps through Eternal at 5000. Sunrise and Sunshine are accepted at 3100. An optional trailing “Prestige” is ignored. References are the [community prestige table](https://hypixel.fandom.com/wiki/Bed_Wars) and [Hypixel forum list](https://hypixel.net/threads/all-bedwars-prestiges-up-to-5-000-stars-i-hope-this-helps.5628447/). Existing custom thresholds remain valid. Use manual slots for other names.
- `/setup fkdr` recognizes ranges such as **0–1 FKDR**, **1–3 FKDR**, **3–4.99 FKDR** and **5+ FKDR**. The highest applicable inclusive lower bound wins. Supply the entire chain. A missing or ambiguous neighboring threshold may prevent automatic detection. Decimal commas and formats like **FKDR | 1,5–3** also work. Diagnostics show the actual lower bounds. To split a 15–30 role, map the 15–20 role with `/setup roles slot:fkdr:15 role:@15–20` and add `/setup roles slot:fkdr:20 role:@20–30`. Confirm replacements explicitly. Keep the 30+ role mapped at 30. Each member receives the highest applicable role at the next sync.
- `/setup reputation` matches Tagged and the six full tag names in the [design guide](design.md). Automatic tools skip duplicate names, unsafe roles, hierarchy conflicts and existing slot conflicts. Review the attached file on longer proposals. Applying only writes mappings. No Discord roles are created, moved, renamed or restyled.

### Private logs and settings

Create a dedicated text channel, explicitly deny View Channel to everyone and allow only the bot member and roles with Administrator. Grant Hula View Channel and Send Messages. Use `/setup logs channel:#hula-staff`. Recheck visibility after role changes. Hula refuses other explicit view grants and rechecks before sending. Set a short server retention period, such as 30 days, and remove old messages through normal staff procedures.

Download a private `/setup export` before changes. The JSON contains schema version, guild ID, active roles, notification role and panel, LF and log channels. Keep the file private. Import only a trusted JSON export using `/setup import`. The 64 KiB limit, attachment host, schema, same-guild IDs, permissions and role safety are checked. The preview is a full replacement. Missing slots are retired. Read all changes before confirming within ten minutes. Re-run setup for any changed panel or LF gate. Import cannot repair Discord channel overwrites. Associations, opt-ins and cooldowns are independent. Changing a notification role does not move members automatically.

## Environment

| Setting                                        | Meaning                                                                                                                                                                                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DISCORD_TOKEN / DISCORD_CLIENT_ID              | Bot token and application ID belonging to the same dedicated application                                                                                                                                                                  |
| ALLOWED_GUILD_IDS                              | Required comma-separated Discord server IDs. Whitespace around entries is allowed. Each ID must be a canonical decimal snowflake of 17–20 digits within the unsigned 64-bit range. Blank entries fail validation. Duplicates are ignored. |
| HYPIXEL_API_KEY                                | Leave blank until the project is approved for Hula.                                                                                                                                                                                       |
| URCHIN_ENABLED / URCHIN_API_KEY                | Defaults to false. Enable and supply a key authorized for this deployment to read tags.                                                                                                                                                   |
| DATABASE_PATH                                  | Local SQLite file, default `data/hula.sqlite`. Compose sets the mounted path.                                                                                                                                                             |
| BACKUP_HOURS / BACKUP_KEEP                     | Periodic interval from 0 to 168 hours, default off. Keep 1 to 365 periodic files, default 7. [Recovery](recovery.md)                                                                                                                      |
| LOG_LEVEL                                      | info, warn or error. Blank selects info.                                                                                                                                                                                                  |
| HYPIXEL_LIMIT / URCHIN_LIMIT / MINECRAFT_LIMIT | Per-provider local caps per rolling five minutes. Defaults are 300, 600 and 100. Lower these to match your allocation.                                                                                                                    |
| LF_OTHER                                       | Set true and register commands again to include Other.                                                                                                                                                                                    |

## Scheduled role refresh

Leave `AUTO_REFRESH=off` unless the registered use and provider permissions cover periodic role maintenance for this community. [Hypixel policy](https://developer.hypixel.net/policies/) restricts large-scale automated collection. Its guild tracking exception is specific to Hypixel guilds. A Discord community does not automatically qualify. Confirm any change of scope with Hypixel before enabling it. Follow the [Urchin terms](https://urchin.gg/terms) for Coral access.

1. Set the rolling five-minute caps to match your actual allocations. Never increase them to accelerate a sweep.
2. With the bot stopped, choose `AUTO_REFRESH=weekly` for the lightest schedule or `AUTO_REFRESH=auto` for adaptive daily or weekly scheduling. If more than one guild is allowlisted, set `AUTO_REFRESH_GUILD_ID` to the intended community. The setting is local to the host. No command registration or new permissions are required.
3. Restart and check `/setup status` and `/admin diagnose` for the selected cadence, linked count, last attempt and budget pauses. To disable, set `AUTO_REFRESH=off` and restart.

Only active associations are eligible. Verification and manual refresh postpone the next scheduled sync. Hula fetches one Discord member, then uses a single Hypixel player response for the last known IGN, stars and lifetime FKDR, plus one tag lookup when Urchin is enabled and configured. No extra name lookup runs. Discord nickname restrictions still apply. Outages preserve existing tags. The schedule leaves manual and LF cooldowns intact.

Every minute the worker may start at most one sync. For each enabled provider it can spend at most 20% of the configured five-minute cap, rounded down, with a ceiling of five scheduled requests per five minutes. Below five configured requests, automatic work waits. It also waits if a provider is busy, half the configured window is used, or provider headers indicate low remaining capacity. It honors reset and Retry-After deadlines. Failed scheduled requests have no immediate retries.

Auto uses the smaller enabled budget, whole-minute spacing and 25% spare time. At the default settings the daily planning threshold is 1,080 active links. This estimates available time only. Above the planning threshold the interval becomes weekly. For 100 active links, a daily cycle starts at most one eligible member every ten minutes. Offline time, retries and contention can extend the interval. Missed work never creates a catch-up burst. A missing Discord member is skipped for a week and their association stays intact.

### Hypixel and Minecraft

While the key is blank, command registration, setup, the Verify panel and LF for existing verified members are available. New verifications require a successful authenticated Hypixel response.

Register the actual bot and intended use in Hypixel's developer dashboard. Under the published policy a Personal application can serve a non-monetized project. Monetization, team management, or a request for higher limits requires a Production application. The displayed quota alone does not establish approval. Hula resolves an IGN through Minecraft Services, then sends the UUID to `GET /v2/player` with the Hypixel key in the `API-Key` header. The adapter extracts the social link, canonical profile name, level, lifetime final kills and deaths. Rate-limit response headers apply alongside the configured five-minute cap. [Hypixel API policy](https://developer.hypixel.net/policies/) · [Player API](https://api.hypixel.net/#tag/Player-Data) · [Minecraft Services example lookup](https://api.minecraftservices.com/minecraft/profile/lookup/name/jeb_)

### Urchin Coral

Confirm the developer key or other deployment-specific authorization with Urchin before enabling. The read endpoint `GET /v3/player/tags?player=<uuid>` accepts `X-API-Key`. Coral documents Tags permission for writes. Hula only needs the single-player read. Developer keys have individually assigned quotas. The 600/5-minute personal allowance is shared across the account. Hula recognizes an empty successful list as removal. A 404, 403, schema change or unknown classification preserves previous roles. An unavailable integration leaves verification, ordinary role sync and matchmaking operational. Publish no collected blacklist or tagger details. [Coral API](https://urchin.gg/docs) · [OpenAPI schema](https://api.urchin.gg/openapi.json) · [Urchin terms §§3–5](https://urchin.gg/terms)

## Verification and administration

Run `/setup verification` for the same channel after upgrading to edit the saved panel in place. `/setup status page:2` displays the next page of mappings. The Verify Account modal requests only a Minecraft IGN.

Use `/admin verify member:@member ign:BridgeFern reason:Reviewed` for a privately approved association. Confirmation reports the canonical IGN, member, configured role brackets and reputation synchronization outcome. If Discord writes fail after linking, correct permissions and use `/admin refresh member:@member`. Use `/admin status` to see the stored method, administrator, association timestamp and optional note. Pre-upgrade associations show a legacy method with unknown timestamp.
