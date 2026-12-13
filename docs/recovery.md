# Local backup and recovery

## Protect a working installation

Restrict the deployment folder to the service account and trusted computer administrators. Keep it outside shared or synced folders. Use disk encryption. SQLite snapshots contain private associations and notes. Never attach them to a Discord message, issue or Git commit.

Run `npm.cmd run backup` after building, in the installation directory. The tool reads the configured database with SQLite's online backup API while WAL writers can continue. It checks database integrity, foreign keys and the accounts table before promoting a temporary file. The default destination is `data\hula.sqlite.backups\`. A custom path gets the same `.backups` suffix. Hula applies a private directory mode on Unix and removes inherited permissions and grants the current SID full control via icacls on Windows. Inspect any pre-existing explicit ACLs yourself.

Set `BACKUP_HOURS=24` and `BACKUP_KEEP=7` for daily snapshots while Hula runs continuously. The default interval is zero, which disables periodic backups. Intervals run from startup. Rotation covers only periodic files, after a successful validation. Review manual and update snapshots and retained build folders separately. Keep a second encrypted copy off the PC. A backup failure or subsequent recovery can generate a private staff event.

## Restore or roll back

1. Stop all Hula processes using the database. Quarantine the current database, WAL and SHM as one set in a protected directory. Keep a copy even if migration failed. Record the active Git revision and chosen backup time. Changes after that time require reconciliation.
2. For rollback, create a clean checkout of the recorded **pre-update revision** in a separate folder. Build using `npm.cmd ci --include=dev` and `npm.cmd run build`. Pair it with its own pre-update database snapshot. Never point older code at a newer migrated database. The retained build folder alone lacks the matching migration files and assets.
3. Copy the validated snapshot into an empty database location with the configured file name. Do not reuse stale sidecars. Keep the original backup immutable. Use the same protected application settings and verify the database path before boot. Run `npm.cmd run backup` on v2 to verify the copy. A failed integrity check requires another known-good snapshot.
4. Register the matching commands, start once, check startup and review the panel and mappings. V2 migrations run once per file in transactions. An error rolls back that file, leaving earlier completed migrations in place. Stop and investigate disk space, access and the exact code/database pair. Never delete migration rows to force a retry. If reverting to a legacy panel, remove the V2 message first and republish. Discord cannot clear the V2 flag.
5. Check posting cooldowns, roles and listings created near the snapshot time. Discord writes and local database commits cannot form one transaction. A message without its matching row needs moderator review.

## Transfer hosts

Build the same revision on the destination. Stop the source, make a final validated backup and transfer it and the environment separately over an authenticated encrypted connection. Protect the destination volume, give the service identity access and verify the allowlist. For Docker, mount writable local storage at `/app/data` owned by the image's node user. Start only one instance. Keep the original stopped until staging checks pass, then retire temporary copies securely.
