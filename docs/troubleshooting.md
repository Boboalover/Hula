# Troubleshooting

| Symptom                      | Action                                                                                                                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing commands             | Run register.bat with the correct application and allowlist. Check Guild Install and Use Application Commands.                                                                                     |
| Panel still shows one button | Grant View, Send, Embed Links, Read Message History and Attach Files. Re-run verification setup in its original channel. Use the latest panel.                                                     |
| Control expired              | Reopen the private view. Confirmation controls expire after ten minutes, restart, use or association changes. A public listing survives a restart.                                                 |
| Verification mismatch        | Compare the Minecraft Java IGN and Hypixel social setting with the Discord username. Never share credentials. Ask an administrator for manual review if preferred.                                 |
| Roles incomplete             | Use /admin diagnose with the member. Map verified and both zero brackets, move Hula above all managed roles, and retry /admin refresh. Owner nickname restrictions do not block roles.             |
| Reputation unavailable       | Check that Urchin is enabled, the key is configured and all tag roles exist. Unknown or invalid responses preserve existing badges.                                                                |
| Rate limited                 | Wait for the reported reset. Check your allocation before changing configured limits. No live provider probes run in diagnostics.                                                                  |
| LF missing or silent         | Check the Verified gate, bot access, Manage Messages, the BedWars role, mentionability, opt-in and member notification preferences. Use the latest listing buttons. Edits and closures are silent. |
| Listing changed or deleted   | Reopen the latest card. If the Discord message and database diverged during a crash, ask staff to moderate the stale message. Check the original channel before retrying an ambiguous send.        |
| Logs missing                 | Check the explicit deny for everyone and remove extra visibility grants. Staff events never contain administrative notes.                                                                          |
| Update or migration stopped  | Keep the bot stopped. Check storage access, disk space, Git status and database path. Follow the [restore guide](recovery.md).                                                                     |

Keep one running instance. Discord.js reconnects after temporary gateway outages. If disconnected for a long time, check network access and the redacted startup diagnostics. Never paste secrets into support messages.
