# Architecture

Discord interactions enter through `src/discord`. The accounts service depends on a member adapter and provider interfaces. The matchmaking service depends on SQLite and a message sender. Tests substitute the adapters while exercising the production services, parsers and SQL migrations.

## Verification and role changes

The Verify panel uses a stable component ID and a persisted channel/message pair. The modal resolves the IGN, checks the UUID returned by Hypixel, and compares the linked Discord username with the requesting account's username (including its discriminator on legacy accounts). Verification reads the current social link each time. The Discord display name and server nickname cannot establish identity.

SQLite enforces one association per UUID and one per Discord member within each guild. Across guilds, only the same Discord owner can associate that UUID while a link exists. A proven association enters `syncing` before Discord mutations. Success marks it active. LF also checks the member's Verified role. Role updates use individual Discord role operations and check the role hierarchy and permitted role IDs. Retry Verify or admin refresh to repair a partial sync.

Lower bounds are inclusive. The largest lower bound at or below the unrounded statistic wins. Missing player stat counters default to zero. A missing player or malformed counter is an error. For zero deaths, zero kills uses the lowest bracket and positive kills use the highest bracket. This zero-death convention is a community configuration decision to review at launch.

The optional reputation step diffs only the mapped reputation roles after a successful, recognized response for the expected UUID. Source outages keep reputation state intact. A successful empty set clears all six roles and the umbrella. A Discord write can fail partway through a role change. A later refresh rereads actual member roles and converges.

## Request budget and retention

Each provider has its own serialized queue, up to 24 distinct pending keys, shared in-flight promises, up to three attempts with exponential backoff, six-second fetch timeouts and a 25-second scheduling budget. Provider reset and retry headers delay subsequent calls. Long resets return a private rate-limit response. Short-lived memory caches hold projected Minecraft identities and recognized tag codes. The Hypixel cache holds the three numeric counters for five minutes. The association supplies the IGN. Both verification methods fetch a current Hypixel player profile. The automatic path checks the Discord social link. The manual path records an administrator’s approval in the initial association insert. Retrying synchronization preserves that provenance.

SQLite runs in WAL mode with foreign keys. Ordered SQL files in `migrations/` apply once within transactions. A local timer prunes expired stats and cooldowns every five minutes and at startup. Provider access occurs only in response to member actions or a targeted administrator refresh.

## Concurrency and recovery

Use a single process per token and database. Per-member locks serialize account mutations, opt-in and posting. Per-guild setup locks serialize configuration changes. Role mapping changes take effect for a member when they next synchronize.

LF reserves the cooldown inside an immediate transaction before sending. Discord receives the interaction ID as an enforced nonce. Success starts a full interval from delivery acknowledgement. A definite Discord client rejection releases the reservation. An ambiguous timeout or process crash conservatively retains the interval because a post may already be visible. Verify the channel before retrying.

Unlink marks the association `unlinking` first so LF cannot proceed during cleanup. The bot removes mapped roles and clears its IGN nickname if it still matches, then deletes the association and dependent rows. An unexpired LF cooldown survives unlink/relink until the deadline. The guild, Discord ID, command and expiry are the only fields in this record. An administrator can unlink a member who has left. Existing Discord LF messages remain subject to the server's message retention policy.
