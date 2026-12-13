# Hula command reference

## Members

| Control        | Behavior                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verify Account | Enter a Minecraft Java IGN only. Hula checks the linked Discord username.                                                                                                       |
| My Account     | Private connection, prestige, lifetime FKDR role, reputation state and BedWars alerts based on stored information and Discord roles.                                            |
| /help          | Private instructions, My Account and the opt-in toggle for all new LF posts.                                                                                                    |
| /refresh       | Same workflow as Refresh Roles. Once per 30 minutes per member.                                                                                                                 |
| /unlink        | Same confirmation as Disconnect Account. Removes managed profile data, restores optional Unverified and preserves the LF interval.                                              |
| /lf            | Required mode Doubles, 3s, 4s or 4v4. Other is optional by deployment. Optional stars, fkdr and message of up to 300 characters. Active verification and Verified are required. |
| Edit Listing   | Author or administrator only. Change mode, minima and note. Clear fields to remove optional values.                                                                             |
| Close Listing  | Confirm to replace the card with Party found. No expiry or automatic deletion.                                                                                                  |

Use the newest listing controls. Edit and close never ping, duplicate the post or change its 30-minute posting interval. Old pre-v2 messages have no listing controls. Private actions are short-lived. Reopen after use, expiry, an account change or restart.

## Administrators

All responses are private. The human operator needs Discord Administrator permission. Hula checks again on components. Hula itself should have only the [documented grants](configuration.md).

| Command                                                       | Purpose                                                                                                              |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| /setup status                                                 | Navigate the Control Center. An optional page number opens the original paginated role summary.                      |
| /setup roles slot:verified role:@Verified                     | Set one mapping. Omit role to retire. Use confirm:true when prompted for replacements, retirement or a hoist change. |
| /setup verification channel:#verify                           | Install, upgrade or repair the recorded panel.                                                                       |
| /setup matchmaking channel:#looking-for-party notify:@BedWars | Configure the command-only channel and single opt-in role. Include notify when retaining it.                         |
| /setup prestiges · /setup fkdr · /setup reputation            | Review detected roles and skipped conflicts before applying.                                                         |
| /setup validate · /admin diagnose                             | Inspect server health, mappings, channel access, provider configuration, recent errors and rate budgets.             |
| /admin diagnose member:@member                                | Compare last expected roles with current membership and inspect access, nickname constraints and cooldowns.          |
| /setup logs channel:#hula-staff                               | Enable private events. Omit channel and confirm to disable.                                                          |
| /setup export · /setup import file:hula.json                  | Download guild settings or review a same-server replacement.                                                         |
| /admin verify member:@member ign:BridgeFern                   | Approve a reviewed association. Optional reason stays in the account review.                                         |
| /admin status member:@member                                  | Inspect the account, provenance and last recognized reputation lookup.                                               |
| /admin refresh member:@member                                 | Targeted synchronization independent of the member refresh timer.                                                    |
| /admin unlink member:@member                                  | Confirm removal, including for a departed member.                                                                    |

See [troubleshooting](troubleshooting.md) for missing permissions, stale controls and provider failures.
