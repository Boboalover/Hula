import { escapeMarkdown, type APIEmbed, type APIEmbedField } from "discord.js";
import type { SyncResult } from "../modules/accounts.js";
import type { GuildConfig, Mapping } from "../database.js";
import { palette } from "./ui.js";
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
        name: "1　Join hypixel.net",
        value: "Open Minecraft Java Edition and join **hypixel.net**.",
      },
      {
        name: "2　Link Discord",
        value: "Open Hypixel social settings and add your Discord username.",
      },
      {
        name: "3　Connect",
        value: "Click **Verify Account** and enter your Minecraft IGN.",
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
        "\n\nIf you prefer manual verification or do not want to link your Discord username through Hypixel, contact a server administrator.",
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
  const partial =
    ["unavailable", "incomplete"].includes(r.reputation) ||
    r.nickname === "failed";
  const v = card(
    partial ? "security" : "success",
    action === "manual"
      ? "Association approved"
      : action === "refresh"
        ? partial
          ? "Roles need attention"
          : "You're all synced"
        : "You're verified",
    "\u0060" +
      r.ign +
      "\u0060 · <@" +
      r.member +
      ">\n<@&" +
      r.verified +
      "> · " +
      (r.matchmaking
        ? "Matchmaking available"
        : "Ask an administrator to check LF access."),
    [
      {
        name: "Prestige  ·  Lifetime FKDR",
        value: "<@&" + r.stars + ">  ·  <@&" + r.fkdr + ">",
      },
      {
        name: "Nickname",
        value: {
          current: "Up to date",
          updated: "Synchronized",
          restricted:
            "Skipped · Discord protects this nickname or Hula lacks permission.",
          failed: "Update failed · retry with /refresh.",
        }[r.nickname],
      },
      {
        name: "Urchin reputation",
        value:
          rep[r.reputation] +
          (partial && ["incomplete", "unavailable"].includes(r.reputation)
            ? " Retry with /refresh."
            : ""),
      },
    ],
    action === "manual" ? "Administrator-approved association" : "Hula",
  );
  if (r.avatar) v.thumbnail = { url: r.avatar };
  return v;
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
