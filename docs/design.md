# Hula design system

[Sixteen paired desktop and mobile previews](previews/README.md) show layouts built from synthetic account and guild fixtures. Open the offline gallery locally. Its styles approximate Discord for review only.

## Native layout

The shared renderer in `src/discord/ui.ts` turns card view data into native containers, sections with avatar thumbnails, separators, text displays, media galleries, file components, buttons and selects. Headers and short fields remain readable without images. Only onboarding, account, help and the control overview attach a banner. The standalone amber warning preserves all security instructions. LF uses a copyable inline IGN and excludes absent requirements.

| Accent            | Use                                     |
| ----------------- | --------------------------------------- |
| #9175E8 · #C4B5FD | Lavender panels and icon highlights     |
| #6EE7B7           | Completed operations                    |
| #FB7185           | Failed requests                         |
| #FCD34D           | Security, partial updates and cooldowns |
| #93C5FD           | Administrative information              |
| #94A3B8 · #64748B | Logs and closed cards                   |

The neutral account card can take the assigned prestige role’s primary color, including for a gradient role. Hula never edits role colors. Success and warning colors retain their meaning.

## Original artwork

The [manifest](../assets/manifest.json) lists 27 transparent 128 px PNG icons, matching SVG sources and Unicode alternatives. Four locally stored 1040 × 244 banners pair lavender light with stepped terrain and isometric blocks. These graphics do not use game textures or third-party logos.

| Family                   | Icons                                                        |
| ------------------------ | ------------------------------------------------------------ |
| Accounts                 | verify, linked, shield, account, refresh                     |
| Feedback                 | success, failure, clock, warning, connection                 |
| Matchmaking              | bedwars, notifications, edit, close, found                   |
| Administration and roles | settings, help, database, prestige, fkdr                     |
| Reputation               | tagged, sniper, blatant, closet, confirmed, replays, caution |

Reputation artwork corresponds to Tagged, Sniper, Blatant Cheater, Closet Cheater, Confirmed Cheater, Replays Needed and Caution. The shapes are original and do not claim affiliation with Urchin.

## Optional application emojis

After building, explicitly run `npm.cmd run emojis` from the installed checkout if you want to add the pack to that application. The utility lists existing names, reuses matches, uploads missing PNGs serially through Discord REST and stops at the application limit. Only run one uploader at a time. It does not replace the application avatar or modify server roles. On next startup Hula discovers the uploaded icons. Refresh the verification panel to use them on the persistent message. Without them, the UI retains text labels and Unicode indicators.

See Discord's [component reference](https://docs.discord.com/developers/components/reference), [message editing and allowed mentions](https://docs.discord.com/developers/resources/message), [deferred responses](https://docs.discord.com/developers/interactions/receiving-and-responding) and [application emojis](https://docs.discord.com/developers/resources/emoji).
