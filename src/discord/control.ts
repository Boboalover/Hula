import {
  ChannelType,
  PermissionFlagsBits as P,
  type Guild,
  type GuildMember,
} from "discord.js";
import type { Store } from "../database.js";
import { UserError } from "../common.js";
import { scheduleLabel } from "../modules/automatic.js";
import type { Accounts } from "../modules/accounts.js";
import { safeRole, memberPort } from "./member.js";
import { card } from "./design.js";
import { button, icon, menu, row, screen } from "./ui.js";
import { reference } from "./catalog.js";
import { privateLog } from "./logs.js";
export const categories = [
  "Overview",
  "Verification",
  "Prestige roles",
  "FKDR roles",
  "Reputation",
  "Matchmaking",
  "Notifications",
  "Diagnostics",
  "Logs",
  "Database",
];
const relative = (t: unknown) =>
  t ? "<t:" + Math.floor(Number(t) / 1000) + ":R>" : "Unavailable";
const list = (values: string[]) => values.join(" · ") || "None";
const mention = (id: string) => "<@&" + id + ">";

export function memberReport(store: Store, m: GuildMember) {
  const g = m.guild.id,
    uid = m.id,
    a = store.account(g, uid),
    port = memberPort(m);
  const status = store.db
    .prepare("SELECT * FROM sync_status WHERE guild=? AND user=?")
    .get(g, uid);
  const last = store.db
    .prepare("SELECT tags,checked FROM reputation WHERE guild=? AND user=?")
    .get(g, uid);
  const maps = store.mappings(g);
  const actual = maps.filter((r) => port.roleIds.has(r.role));
  const desired: string[] = status?.expected
    ? JSON.parse(String(status.expected))
    : [];
  if (!a) {
    const welcome = maps.find((r) => r.active && r.slot === "unverified");
    if (welcome) desired.push(welcome.role);
  }
  const tags: string[] = last ? JSON.parse(String(last.tags)) : [];
  if (tags.length)
    desired.push(
      ...maps
        .filter(
          (r) =>
            r.active &&
            (r.slot === "tagged" || tags.includes(r.slot.replace(/^tag:/, ""))),
        )
        .map((r) => r.role),
    );
  const cooldowns = store.db
    .prepare(
      "SELECT command,until FROM cooldowns WHERE guild=? AND user=? AND until>?",
    )
    .all(g, uid, Date.now());
  const verified = maps.find((x) => x.active && x.slot === "verified");
  const channel = store.guild(g).lf_channel;
  const mismatched =
    desired.some(
      (id) =>
        !port.roleIds.has(id) || !maps.some((r) => r.active && r.role === id),
    ) || actual.some((r) => !desired.includes(r.role));
  const blocked = maps.filter(
    (r) =>
      (desired.includes(r.role) || port.roleIds.has(r.role)) &&
      !m.guild.roles.cache.get(r.role)?.editable,
  );
  return screen(
    card(
      "admin",
      "Member diagnostics",
      "<@" + uid + "> · " + (a?.state ?? "Disconnected"),
      [
        { name: "Expected at last sync", value: list(desired.map(mention)) },
        {
          name: "Current managed roles",
          value: list(actual.map((r) => mention(r.role))).slice(0, 850),
        },
        {
          name: "Synchronization",
          value:
            (a?.state === "syncing" ||
            a?.state === "unlinking" ||
            status?.failed ||
            mismatched
              ? "Check mappings and run /admin refresh or finish unlinking."
              : "No recorded mismatch.") +
            "\n" +
            (blocked.length
              ? "Check role order · " +
                list(blocked.map((r) => r.slot)).slice(0, 480)
              : "") +
            "\nNickname · " +
            (m.guild.ownerId === uid
              ? "Server owner protected"
              : !m.manageable
                ? "Member above Hula"
                : !port.canNick
                  ? "Grant Manage Nicknames"
                  : a && a.ign !== m.nickname
                    ? "Can refresh"
                    : "Allowed"),
        },
        {
          name: "Last successful Urchin lookup",
          value:
            relative(last?.checked) +
            " · " +
            (status?.reputation ?? "No sync recorded"),
        },
        {
          name: "LF access",
          value:
            a?.state === "active" &&
            verified &&
            port.roleIds.has(verified.role) &&
            port.hasMatchmakingAccess(channel)
              ? "Available"
              : "Check verification and LF channel grants.",
        },
        {
          name: "Cooldowns",
          value: list(
            cooldowns.map((c) => c.command + " " + relative(c.until)),
          ),
        },
      ],
      "Expected roles reflect stored sync data.",
    ),
    { avatar: port.avatar },
  );
}
function database(store: Store) {
  try {
    return store.db.prepare("PRAGMA quick_check(1)").get()?.quick_check === "ok"
      ? "Operational"
      : "Check failed · stop writes and inspect backups";
  } catch {
    return "Check unavailable";
  }
}
export async function control(
  store: Store,
  g: Guild,
  accounts: Accounts,
  allowed: ReadonlySet<string>,
  category = "Overview",
  page = 0,
) {
  if (!categories.includes(category) || !Number.isInteger(page) || page < 0)
    throw new UserError("Reopen /setup status.");
  const cfg = store.guild(g.id),
    maps = store
      .mappings(g.id)
      .filter((r) => r.active)
      .sort((a, b) =>
        a.slot.localeCompare(b.slot, undefined, { numeric: true }),
      );
  const active = new Map(maps.map((m) => [m.slot, m.role]));
  const has = (id: string | null) =>
    id ? g.channels.cache.get(id) : undefined;
  const lf = has(cfg.lf_channel),
    panel = has(cfg.panel_channel),
    logs = has(cfg.log_channel),
    notify = cfg.notify_role && g.roles.cache.get(cfg.notify_role);
  const me = g.members.me;
  const health = accounts.health;
  const providers =
    "Hypixel · " +
    (health?.hypixel ? "Configured" : "Missing key") +
    "\nUrchin · " +
    (!accounts.reputationEnabled
      ? "Disabled"
      : health?.urchin
        ? "Configured"
        : "Missing key");
  const actions: ReturnType<typeof menu | typeof row>[] = [
    menu("control", categories),
  ];
  const fields: { name: string; value: string }[] = [];
  const add = (name: string, value: string) => fields.push({ name, value });
  const filters: Record<string, (s: string) => boolean> = {
    "Prestige roles": (s) => s.startsWith("stars:"),
    "FKDR roles": (s) => s.startsWith("fkdr:"),
    Reputation: (s) => s.startsWith("tag"),
    Verification: (s) => s.endsWith("verified"),
  };
  const channel = (id: string | null) =>
    id ? (has(id) ? "<#" + id + ">" : "Missing · " + id) : "Unset";
  const notification = notify
    ? mention(notify.id) +
      (notify.mentionable ? " · Mentionable" : " · Enable role mentions")
    : cfg.notify_role
      ? "Role deleted"
      : "Off";
  if (category === "Overview") {
    add(
      "System",
      "Discord · " +
        (g.client.isReady() ? "Online" : "Reconnecting") +
        "\nDatabase · " +
        database(store),
    );
    add("Provider settings", providers);
    add("Automatic role refresh", scheduleLabel(store, g.id, accounts));
    add(
      "Server",
      "Verification · " +
        channel(cfg.panel_channel) +
        "\nMatchmaking · " +
        channel(cfg.lf_channel) +
        "\nNotifications · " +
        notification +
        "\nLogs · " +
        channel(cfg.log_channel),
    );
    add(
      "Roles",
      Object.entries(filters)
        .map(
          ([k, f]) =>
            k + " · " + maps.filter((m) => f(m.slot)).length + " mapped",
        )
        .join("\n"),
    );
  } else if (filters[category]) {
    if (category === "Verification") add("Panel", channel(cfg.panel_channel));
    const selected = maps.filter((m) => filters[category]!(m.slot)),
      pages = Math.max(1, Math.ceil(selected.length / 12));
    add(
      "Mappings · " + (page + 1) + " / " + pages,
      selected
        .slice(page * 12, page * 12 + 12)
        .map(
          (m) =>
            (reference.prestiges[m.slot] ??
              reference.reputation[m.slot] ??
              "") +
            " " +
            m.slot +
            "  ·  " +
            (g.roles.cache.has(m.role) ? mention(m.role) : "Deleted " + m.role),
        )
        .join("\n") || "No mappings yet.",
    );
    const nav = (p: number, label: string) =>
      button("control:" + category + ":" + p, label);
    if (pages > 1)
      actions.push(
        row(
          ...(page ? [nav(page - 1, "Previous")] : []),
          ...(page + 1 < pages ? [nav(page + 1, "Next")] : []),
        ),
      );
  } else if (category === "Diagnostics") {
    const issues: string[] = [];
    for (const [p, label] of [
      [P.ManageRoles, "Manage Roles"],
      [P.ManageNicknames, "Manage Nicknames"],
    ] as const)
      if (!me?.permissions.has(p)) issues.push("Grant " + label);
    if (!allowed.has(g.id)) issues.push("Check guild allowlist");
    for (const slot of ["verified", "stars:0", "fkdr:0"])
      if (!active.has(slot)) issues.push("Map " + slot + " with /setup roles");
    if (panel?.type !== ChannelType.GuildText || !me || !cfg.panel_message)
      issues.push("Run /setup verification");
    else {
      if (
        !panel
          .permissionsFor(me)
          .has([
            P.ViewChannel,
            P.SendMessages,
            P.ReadMessageHistory,
            P.AttachFiles,
          ])
      )
        issues.push("Panel needs View, Send, History and Attach Files");
      try {
        const msg = await panel.messages.fetch({
          message: cfg.panel_message,
          force: true,
        });
        if (
          msg.author.id !== me.id ||
          !JSON.stringify(msg.components).includes("hula:account")
        )
          issues.push("Repair verification panel");
      } catch {
        issues.push("Panel missing or unreadable · rerun verification setup");
      }
    }
    if (lf?.type !== ChannelType.GuildText || !me)
      issues.push("Run /setup matchmaking");
    else
      for (const [p, name] of [
        [P.ViewChannel, "View Channel"],
        [P.SendMessages, "Send Messages"],
        [P.ManageMessages, "Manage Messages"],
        [P.ReadMessageHistory, "Read Message History"],
        [P.EmbedLinks, "Embed Links"],
      ] as const)
        if (!lf.permissionsFor(me).has(p)) issues.push("LF · grant " + name);
    if (cfg.log_channel)
      try {
        privateLog(logs);
      } catch {
        issues.push("Check /setup logs privacy and permissions");
      }
    if (cfg.notify_role)
      try {
        safeRole(notify || null);
        if (!notify || !notify.mentionable)
          issues.push("Make BedWars mentionable");
      } catch {
        issues.push("Replace missing or unsafe BedWars role");
      }
    if (lf?.type === ChannelType.GuildText && me && lf.permissionOverwrites) {
      const os = lf.permissionOverwrites.cache,
        role = active.get("verified");
      if (
        !os.get(g.id)?.deny.has(P.ViewChannel, false) ||
        !role ||
        !os
          .get(role)
          ?.allow.has(
            [P.ViewChannel, P.SendMessages, P.UseApplicationCommands],
            false,
          ) ||
        os.some(
          (o) =>
            o.allow.has(P.ViewChannel, false) && ![me.id, role].includes(o.id),
        )
      )
        issues.push("Check LF visibility grants and run /setup matchmaking.");
    }
    const bad = maps.flatMap((m) => {
      const r = g.roles.cache.get(m.role);
      try {
        safeRole(r);
        return [];
      } catch {
        return [
          m.slot +
            " · " +
            (!r
              ? "deleted " + m.role
              : r.editable
                ? "unsafe"
                : "move below Hula"),
        ];
      }
    });
    add(
      "Database · " + database(store),
      allowed.has(g.id) ? "Guild allowlisted" : "Not allowlisted",
    );
    add("Permissions and channels", issues.join("\n") || "Checks passed");
    if (bad.length)
      add(
        "Repair role mappings",
        bad.slice(0, 12).join("\n") +
          (bad.length > 12 ? "\n+" + (bad.length - 12) + " more" : ""),
      );
    for (const [k, slots] of Object.entries(reference)) {
      if (k === "fkdr") {
        const mins = [...active.keys()]
          .filter((s) => s.startsWith("fkdr:"))
          .map((s) => Number(s.slice(5)))
          .sort((a, b) => a - b);
        add(
          "Lifetime FKDR · inclusive minima",
          mins.length
            ? list(mins.slice(0, 20).map(String)) +
                (mins.length > 20 ? " · See FKDR roles" : "")
            : "Map fkdr:0 first",
        );
        continue;
      }
      add(
        "Unmapped · " + k,
        list(
          Object.keys(slots)
            .filter((s) => !active.has(s))
            .map((s) => s.split(":").at(-1)!),
        ),
      );
    }
    add("Provider configuration", providers);
    add("Automatic role refresh", scheduleLabel(store, g.id, accounts));
    add(
      "Five-minute usage · errors in last hour",
      health?.rates
        .map(
          (r) =>
            r.name +
            " " +
            r.used +
            "/" +
            r.limit +
            (health.automatic?.guild === g.id && r.name !== "Minecraft"
              ? " · auto " + r.scheduled + "/" + r.budget
              : "") +
            (r.blockedUntil
              ? " · paused until " + relative(r.blockedUntil)
              : r.reservedUntil
                ? " · manual only until " + relative(r.reservedUntil)
                : "") +
            (r.error
              ? " · " +
                (r.error.status || "invalid response") +
                " " +
                relative(r.error.at)
              : ""),
        )
        .join("\n") || "No provider telemetry",
    );
  } else if (category === "Database")
    add(
      "SQLite",
      database(store) +
        " · " +
        store.db.prepare("SELECT COUNT(*) AS n FROM migrations").get()?.n +
        " migrations",
    );
  else if (category === "Logs")
    add("Private events", channel(cfg.log_channel) + " · /setup logs");
  else if (category === "Notifications")
    add("All LF posts", notification + " · Opt in via My Account or /help.");
  else
    add(
      "Verified members",
      channel(cfg.lf_channel) +
        " · /lf every 30 minutes. Use /setup matchmaking to repair access.",
    );
  return screen(
    card(
      "admin",
      category === "Overview" ? "Server overview" : category,
      "",
      fields,
      "Configuration only · No live provider probes",
    ),
    {
      banner: category === "Overview" ? "control" : undefined,
      actions,
      badge: icon("settings", "◇"),
    },
  );
}
