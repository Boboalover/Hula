# Security and disputes

Keep credentials in environment variables or an ignored local `.env`. Restrict access to the database, its WAL files, and backups. For a suspected leak, rotate the affected token at its provider, update the deployment environment and restart Hula. Report issues privately to the repository owner. Include the failing command, approximate time and sanitized error category.

Administrators should review both server permissions and **channel-specific grants** before mapping an existing role. Only select roles intended for ordinary community members. Hula applies existing channel privileges when assigning a role. Keep Tagged and individual badges informational. Members can report access or attribution problems directly to server moderators.

## Ownership review

1. Ask the member privately which Discord account and Minecraft IGN are affected. Inspect `/admin status member:@member` for the stored UUID, association state and last successful tag sync.
2. Have the claimant demonstrate current control using the server’s moderation process, such as changing the Hypixel social link during a supervised session. Social usernames can be stale or reassigned.
3. Once resolved, correct the Minecraft account’s social link, run `/admin unlink` on the incorrect association and ask the verified claimant to use the panel. A departed member can be selected by Discord user ID.
4. For interrupted Discord writes, fix Hula’s channel permissions or hierarchy and retry the targeted refresh or unlink.

## Reputation appeals

Tell the member which classification and last sync time Hula displays. Staff can inspect `/admin status`. Direct disputed records to Urchin’s ticket process. After Urchin resolves the appeal, use `/admin refresh` for that member. Hula takes no moderation action from tag membership. If a provider change causes unexpected mappings, disable `URCHIN_ENABLED` and restart while staff investigate. Existing roles are retained until a successful sync or unlink. [Urchin appeals and contact](https://urchin.gg/terms)

## Administrator-assisted associations

Use `/admin verify member:@member ign:BridgeFern` only after confirming the target and IGN through your community’s review process. This records an administrator-approved association. A Hypixel profile lookup alone does not establish ownership. Never request email addresses, passwords, authentication codes or recovery codes. Use the optional reason for a short procedural note and exclude personal details and credentials.

The command checks Administrator permission at dispatch in an allowed guild and uses the target member’s lock. It skips only the Hypixel social-link check. Existing links remain protected. Use `/admin status` and the dispute process before releasing an association. Audit details are private to administrators and removed when the association is unlinked.

## V2 operations

Keep Administrator off the bot. Recheck all channel-specific grants before mapping roles, including automatically detected names. Limit private logs to administrators and Hula. They may include member IDs, responsible staff, role changes and reputation classifications. Do not retain them longer than needed. Disable the destination before broadening access.

Guild settings exports contain server-specific IDs. Never publish them. Imports accept only Discord CDN JSON attachments with bounded size, no redirects and a matching guild. Verify every proposed change. Configurations are separate from SQLite backups, which contain private data and need encrypted storage.

An unlink removes the associated account, sync state, counters, tags and approval notes. The LF posting timer, separate listing records and Discord messages can remain. Close or moderate listings and remove relevant staff messages when handling a deletion request. Backups remain until rotated or securely retired. See [recovery](docs/recovery.md).

Use a dedicated deployment directory. Never commit local release copies, database sidecars or output from live Discord requests. CI checks the lockfile with npm audit at high severity. Offline tests use synthetic IDs and fixtures.
