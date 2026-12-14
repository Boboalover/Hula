# Architecture

Discord interactions enter through `src/discord`. The accounts service depends on a member adapter and provider interfaces. The matchmaking service depends on SQLite and a message sender. Tests substitute the adapters while exercising the production services, parsers and SQL migrations.

## Verification and role changes

The Verify panel uses a stable component ID and a persisted channel/message pair. The modal resolves the IGN, checks the UUID returned by Hypixel, and compares the linked Discord username with the requesting account's username (including its discriminator on legacy accounts). Verification reads the current social link each time. The Discord display name and server nickname cannot establish identity.

SQLite enforces one association per UUID and one per Discord member within each guild. Across guilds, only the same Discord owner can associate that UUID while a link exists. A proven association enters `syncing` before Discord mutations. Success marks it active. LF also checks the member's Verified role. Role updates use individual Discord role operations and check the role hierarchy and permitted role IDs. Retry Verify or admin refresh to repair a partial sync.

Lower bounds are inclusive. The largest lower bound at or below the unrounded statistic wins. Missing player stat counters default to zero. A missing player or malformed counter is an error. For zero deaths, zero kills uses the lowest bracket and positive kills use the highest bracket. This zero-death convention is a community configuration decision to review at launch.

The optional reputation step diffs only the mapped reputation roles after a successful, recognized response for the expected UUID. Source outages keep reputation state intact. A successful empty set clears all six roles and the umbrella. A Discord write can fail partway through a role change. A later refresh rereads actual member roles and converges.

## Request budget and retention

Each provider has its own serialized queue, up to 24 distinct pending keys, shared in-flight promises, up to three attempts with exponential backoff, six-second fetch timeouts and a 25-second scheduling budget. Provider reset and retry headers delay subsequent calls. Long resets return a private rate-limit response. Short-lived memory caches hold projected Minecraft identities and recognized tag codes. The Hypixel cache holds the three numeric counters for five minutes. The association supplies the IGN. Both verification methods fetch a current Hypixel player profile. The automatic path checks the Discord social link. The manual path records an administrator’s approval in the initial association insert. Retrying synchronization preserves that provenance.

SQLite runs in WAL mode with foreign keys. Ordered SQL files in `migrations/` apply once within transactions. A local timer prunes expired stats and cooldowns every five minutes and at startup. By default, provider access occurs only in response to member actions or a targeted administrator refresh. The optional single-guild worker shares these provider queues and the same member and setup locks. It waits during busy periods and makes only one attempt per provider per scheduled job.

## Concurrency and recovery

Use a single process per token and database. Per-member locks serialize account mutations, opt-in and posting. Per-guild setup locks serialize configuration changes. Role mapping changes take effect for a member when they next synchronize.

LF reserves the cooldown inside an immediate transaction before sending. Discord receives the interaction ID as an enforced nonce. Success starts a full interval from delivery acknowledgement. A definite Discord client rejection releases the reservation. An ambiguous timeout or process crash conservatively retains the interval because a post may already be visible. Verify the channel before retrying.

Unlink marks the association `unlinking` first so LF cannot proceed during cleanup. The bot removes mapped roles and clears its IGN nickname if it still matches, then deletes the association and dependent rows. An unexpired LF cooldown survives unlink/relink until the deadline. The guild, Discord ID, command and expiry are the only fields in this record. An administrator can unlink a member who has left. Existing Discord LF messages remain subject to the server's message retention policy.

## V2 messages and storage

Discord.js 14.28.1 serializes native component trees. The renderer applies the V2 flag, a 40-component cap, a conservative 4,000-character budget and explicit allowed mentions. Deferred commands acknowledge privately before the first V2 edit. Public verification interaction IDs remain stable. Private controls are random, owner-bound, single-use groups with ten-minute lifetimes. Expired and restarted sessions fail closed. Setup and member mutations cannot overlap in a guild.

- Migration 006 adds sync_status with expected core role IDs, timestamps, failure state and nickname and reputation outcomes. Existing accounts populate it on their next synchronization.
- Migration 007 records listing message, channel, guild, author, revision, open state and editable content. Closure clears the IGN, avatar and input. Observed message deletion drops the row. Offline deletions may leave an inaccessible record. Listing rows survive account unlink. No automatic expiration runs.
- Migration 008 adds a nullable private log channel. Existing channels, profiles, preferences and cooldowns remain intact.
- Migration 009 stores one latest scheduling attempt per association with cascading cleanup on unlink, short-lived request timestamps by provider, and provider backoff deadlines. These survive restarts. No API credentials, response bodies or player history are added. The worker uses the existing sync timestamp to skip recent users and processes the oldest due active link first.

Listing mutations recheck author or Administrator, channel and revision under a message lock and update the existing message. The first publication includes at most one explicit role allowlist entry in a text display. Changes always use empty mention lists. Message content access remains disabled. No external player services are needed for LF or My Account.

Shutdown drains active interactions before closing Discord and SQLite. Discord.js handles gateway resumption. Backups use the [SQLite online backup API](https://nodejs.org/api/sqlite.html) and run locally only. See [Windows deployment](windows.md) and [restore procedure](recovery.md).
