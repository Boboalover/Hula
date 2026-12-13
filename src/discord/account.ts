import { randomUUID } from "node:crypto";
import { ButtonStyle as B, type GuildMember } from "discord.js";
import type { Store } from "../database.js";
import { UserError } from "../common.js";
import { button, icon, row, screen } from "./ui.js";
import { card, help, verificationCards } from "./design.js";
import type { Stage } from "../modules/accounts.js";

export function panel() {
  const [intro, warning] = verificationCards();
  return screen(
    intro!,
    {
      banner: "connect",
      actions: [
        row(
          button("hula:verify", "Verify Account", B.Primary, "verify"),
          button("hula:account", "My Account", B.Secondary, "account"),
          button("hula:help", "Help", B.Secondary, "help"),
        ),
      ],
    },
    warning,
  );
}
export function progress(stage: Stage) {
  const steps = [
    "Minecraft account located",
    "Hypixel profile retrieved",
    stage === "approved"
      ? "Administrator-approved association"
      : "Discord association confirmed",
  ];
  const done = { locating: 0, found: 1, profile: 2, confirmed: 3, approved: 3 }[
    stage
  ];
  return screen(
    card(
      "brand",
      "Connecting your account…",
      [
        ...steps.slice(0, done).map((s) => icon("success", "✓") + "  " + s),
        "◌  " +
          [
            "Locating your Minecraft account…",
            "Retrieving your Hypixel profile…",
            "Checking the association…",
            "Synchronizing your roles…",
          ][done],
      ].join("\n"),
    ),
  );
}
export type Session = {
  group: string;
  guild: string;
  owner: string;
  target: string;
  version: string;
  expires: number;
  action: string;
  role?: string;
};
export class Sessions {
  private pending = new Map<string, Session>();
  constructor(private store: Store) {}
  private version(g: string, u: string) {
    const a = this.store.account(g, u);
    return JSON.stringify([
      a?.uuid,
      a?.verified_at,
      a?.state,
      this.store.guild(g).panel_message,
    ]);
  }
  issue(guild: string, owner: string, target = owner) {
    const group = randomUUID();
    const version = this.version(guild, target);
    return (action: string, role?: string) => {
      const key = "private:" + randomUUID();
      if (this.pending.size >= 2048)
        this.pending.delete(this.pending.keys().next().value!);
      this.pending.set(key, {
        group,
        guild,
        owner,
        target,
        action,
        version,
        role,
        expires: Date.now() + 600000,
      });
      return key;
    };
  }
  assertCurrent(s: Session) {
    if (
      s.expires <= Date.now() ||
      this.version(s.guild, s.target) !== s.version
    )
      throw new UserError("This account changed. Reopen My Account.");
  }
  take(key: string, g: string, u: string) {
    const s = this.pending.get(key);
    if (
      !s ||
      s.guild !== g ||
      s.owner !== u ||
      s.expires <= Date.now() ||
      this.version(g, s.target) !== s.version
    )
      throw new UserError(
        "This control has expired. Reopen My Account or /help.",
      );
    for (const [id, entry] of this.pending)
      if (entry.group === s.group) this.pending.delete(id);
    return s;
  }
}
export function disconnect(
  store: Store,
  sessions: Sessions,
  g: string,
  uid: string,
  target: string,
  admin: boolean,
) {
  const a = store.account(g, target);
  if (!a) throw new UserError("There is no linked account.");
  const key = sessions.issue(g, uid, target);
  return screen(
    card(
      "security",
      "Disconnect account?",
      "Remove the link between <@" +
        target +
        "> and \u0060" +
        a.ign +
        "\u0060, its profile and managed roles. The LF cooldown stays in place.",
    ),
    {
      badge: icon("warning", "!"),
      actions: [
        row(
          button(
            key(admin ? "admin-unlink" : "unlink"),
            "Confirm disconnect",
            B.Danger,
          ),
          button(key("cancel"), "Cancel"),
        ),
      ],
    },
  );
}
export function personal(
  store: Store,
  sessions: Sessions,
  m: GuildMember,
  guide: boolean,
  enabled: boolean,
) {
  const g = m.guild.id,
    a = store.account(g, m.id),
    cfg = store.guild(g),
    key = sessions.issue(g, m.id);
  const notify =
    cfg.notify_role && m.guild.roles.cache.has(cfg.notify_role)
      ? cfg.notify_role
      : null;
  const on = !!notify && m.roles.cache.has(notify);
  const state = notify
    ? on
      ? "Notifications enabled"
      : "Notifications disabled"
    : "Notifications unavailable";
  const toggle =
    notify && a?.state === "active"
      ? [
          button(
            key(on ? "disable" : "enable", notify),
            on ? "Disable BedWars alerts" : "Enable BedWars alerts",
            B.Secondary,
            "notifications",
          ),
        ]
      : [];
  if (guide) {
    const v = help();
    v.fields.find((f) => f.name === "BedWars notifications")!.value =
      state + " · All LF posts. " + (!a ? "Verify to opt in." : "");
    return screen(v, {
      banner: "welcome",
      actions: [row(button(key("account"), "My Account"), ...toggle)],
    });
  }
  const avatar = m.displayAvatarURL({ size: 128 }),
    support = button(key("help"), "Help");
  if (!a)
    return screen(
      card(
        "brand",
        "Your account",
        "Disconnected · Add your Discord username in Hypixel social settings, then enter your Minecraft IGN.",
      ),
      {
        banner: "account",
        avatar,
        actions: [
          row(button(key("verify"), "Verify Account", B.Primary), support),
        ],
      },
    );
  const status = store.db
    .prepare("SELECT * FROM sync_status WHERE guild=? AND user=?")
    .get(g, m.id);
  const current = store
    .mappings(g)
    .filter((r) => r.active && m.roles.cache.has(r.role));
  const role = (prefix: string) =>
    current.find((r) => r.slot.startsWith(prefix))?.role;
  const mention = (id?: string) => (id ? "<@&" + id + ">" : "Unassigned");
  const prestige = role("stars:");
  const rep = !enabled
    ? "Disabled"
    : ((
        {
          updated: "Synchronized",
          unavailable: "Lookup unavailable",
          incomplete: "Role update incomplete",
        } as Record<string, string>
      )[String(status?.reputation)] ?? "Awaiting refresh");
  const v = card(
    "brand",
    "Your account",
    "\u0060" +
      a.ign +
      "\u0060 · " +
      (a.state === "active" && !status?.failed
        ? "Connected"
        : "Sync incomplete · " + a.state) +
      "\n" +
      {
        automatic: "Hypixel social link",
        manual: "Administrator assisted",
        legacy: "Legacy connection",
      }[a.method],
    [
      {
        name: "Prestige  ·  Lifetime FKDR",
        value: mention(prestige) + "  ·  " + mention(role("fkdr:")),
      },
      { name: "Urchin reputation", value: rep },
      { name: "BedWars", value: state + " · All LF posts" },
    ],
    status?.synced
      ? "Roles last synced <t:" +
          Math.floor(Number(status.synced) / 1000) +
          ":R>"
      : "Hula",
  );
  if (prestige)
    v.color = m.roles.cache.get(prestige)?.colors.primaryColor || v.color;
  return screen(v, {
    banner: "account",
    avatar,
    actions: [
      row(
        button(key("refresh"), "Refresh Roles", B.Primary, "refresh"),
        ...toggle,
      ),
      row(button(key("disconnect"), "Disconnect Account", B.Danger), support),
    ],
  });
}
