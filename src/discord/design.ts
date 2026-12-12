import { escapeMarkdown, type APIEmbed, type APIEmbedField } from "discord.js";
import type { SyncResult } from "../modules/accounts.js";
import type { GuildConfig, Mapping } from "../database.js";
const palette = {
  brand: 0x8062d6,
  success: 0x57f287,
  error: 0xed4245,
  security: 0xfee75c,
  cooldown: 0xfaa61a,
  admin: 0x5865f2,
};
export function card(
  style: keyof typeof palette,
  title: string,
  description: string,
  fields: APIEmbedField[] = [],
  footer = "Hula",
): APIEmbed & { fields: APIEmbedField[] } {
  return {
    title,
    color: palette[style],
    description: description || undefined,
    fields,
    footer: { text: footer },
  };
}
export function plain(text: string) {
  return escapeMarkdown(
    text
      .replaceAll("@", "@\u200b")
      .replaceAll("<", "‹")
      .replace(/[\r\n]+/g, " "),
  );
}
export const securityText =
  "Hula will **NEVER** ask for your email address, password, authentication code or recovery code.\n\n**Do NOT share this information with anyone, including server administrators.**";
export function verificationCards(avatar?: string) {
  const intro = card(
    "brand",
    "Connect your Minecraft account",
    "Verify your Minecraft account to unlock BedWars matchmaking and receive your player roles.",
    [
      {
        name: "1 · Link your Discord",
        value:
          "Join hypixel.net, open your Hypixel social settings and add your Discord username.",
      },
      {
        name: "2 · Verify your account",
        value: "Click **Verify Account** and enter your Minecraft username.",
      },
      {
        name: "3 · You're ready",
        value:
          "Hula will automatically synchronize your nickname, BedWars roles and available Urchin reputation roles.",
      },
    ],
  );
  if (avatar) intro.thumbnail = { url: avatar };
  return [
    intro,
    card(
      "security",
      "Your account security",
      securityText +
        "\n\nPrefer manual verification or want to keep Discord off your Hypixel profile? Contact a server administrator for assistance.",
    ),
  ];
}
export const help = () =>
  card("brand", "Welcome to Hula", "", [
    {
      name: "Account verification",
      value:
        "Add your Discord username in Hypixel social settings, then use **Verify Account**. Use **/unlink** to remove your association.",
    },
    {
      name: "Finding teammates",
      value:
        "Use **/lf** for every matchmaking request. Hula removes regular messages in this channel. You can post every 30 minutes. Contact the author directly.",
    },
    {
      name: "Updating roles",
      value:
        "Use **/refresh** to update your nickname and roles once every 30 minutes.",
    },
    {
      name: "BedWars notifications",
      value:
        "When configured, the toggle below opts you in or out of notifications for all LF posts.",
    },
    {
      name: "Account security and assistance",
      value:
        "Ask a server administrator for manual verification or disputes. Never share passwords, emails or authentication or recovery codes.",
    },
  ]);
export function syncCard(
  r: SyncResult,
  action: "verify" | "manual" | "refresh",
) {
  const rep = {
    disabled: "Disabled",
    updated: "Synchronized",
    unavailable:
      "Lookup or mapping unavailable. Existing reputation roles preserved.",
    incomplete: "Role update incomplete. Check Hula’s role permissions.",
  };
  const fields = [
    { name: "Minecraft", value: plain(r.ign), inline: true },
    { name: "Member", value: "<@" + r.member + ">", inline: true },
    { name: "Star bracket", value: "<@&" + r.stars + ">", inline: true },
    {
      name: "Lifetime FKDR bracket",
      value: "<@&" + r.fkdr + ">",
      inline: true,
    },
    {
      name: "Verification role",
      value: "<@&" + r.verified + ">",
      inline: true,
    },
    {
      name: "Urchin reputation",
      value:
        rep[r.reputation] +
        (r.reputation === "unavailable" || r.reputation === "incomplete"
          ? " Retry with /refresh or have an administrator run /admin refresh for this member."
          : ""),
      inline: false,
    },
  ];
  if (action === "manual")
    fields.push({
      name: "Verification method",
      value: "Administrator assisted",
      inline: true,
    });
  return card(
    "success",
    action === "refresh"
      ? "Player roles updated"
      : action === "manual"
        ? "Association approved"
        : "Minecraft account connected",
    (action === "refresh"
      ? "Nickname and BedWars roles synchronized."
      : "Account linked. Nickname and BedWars roles synchronized.") +
      (r.matchmaking
        ? " Matchmaking is accessible."
        : " Ask an administrator to check the matchmaking channel and its permissions."),
    fields,
  );
}
export function setupStatus(
  cfg: GuildConfig,
  maps: Mapping[],
  requested: number,
) {
  const rows = maps
    .filter((m) => m.active)
    .sort((a, b) => a.slot.localeCompare(b.slot, undefined, { numeric: true }));
  const pages = Math.max(1, Math.ceil(rows.length / 12)),
    page = Math.min(pages, requested);
  const groups = new Map<string, string[]>();
  for (const m of rows.slice((page - 1) * 12, page * 12)) {
    const group =
      m.slot === "verified" || m.slot === "unverified"
        ? "Verification roles"
        : m.slot.startsWith("stars:")
          ? "Star brackets"
          : m.slot.startsWith("fkdr:")
            ? "Lifetime FKDR brackets"
            : "Reputation roles";
    const lines = groups.get(group) ?? [];
    lines.push(m.slot + " · <@&" + m.role + ">");
    groups.set(group, lines);
  }
  const channel = (id: string | null) => (id ? "<#" + id + ">" : "Unset");
  return card(
    "admin",
    "Server configuration",
    "",
    [
      {
        name: "Channels",
        value:
          "Verification · " +
          channel(cfg.panel_channel) +
          "\nMatchmaking · " +
          channel(cfg.lf_channel),
      },
      {
        name: "BedWars notifications",
        value: cfg.notify_role ? "<@&" + cfg.notify_role + ">" : "Off",
      },
      ...Array.from(groups, ([name, lines]) => ({
        name,
        value: lines.join("\n"),
      })),
    ],
    "Hula · Page " + page + " of " + pages,
  );
}
