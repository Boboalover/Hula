import {
  ChannelType,
  PermissionFlagsBits as P,
  ButtonStyle,
  type Guild,
  type Attachment,
  type ChatInputCommandInteraction,
} from "discord.js";
import { z } from "zod";
import type { Store } from "../database.js";
import { UserError } from "../common.js";
import { safeRole } from "./member.js";
import { slotName, checkSend } from "./setup.js";
import { card } from "./design.js";
import { screen, button, row } from "./ui.js";
import { privateLog } from "./logs.js";
import { reference } from "./catalog.js";
import type { Sessions } from "./account.js";

const snow = z.string().regex(/^[1-9]\d{16,19}$/);
const configFile = z.strictObject({
  version: z.literal(2),
  guild: snow,
  panel_channel: snow.nullable(),
  lf_channel: snow.nullable(),
  log_channel: snow.nullable(),
  notify_role: snow.nullable(),
  roles: z.record(
    z
      .string()
      .regex(
        /^(?:verified|unverified|tagged|tag:(?:S|BC|CC|CONF|RN|C)|(?:stars|fkdr):\d{1,7}(?:\.\d{1,4})?)$/,
      ),
    snow,
  ),
});
type Snapshot = z.infer<typeof configFile>;
const bindings = [
  "panel_channel",
  "lf_channel",
  "log_channel",
  "notify_role",
] as const;
export function snapshot(store: Store, guild: string): Snapshot {
  const { panel_channel, lf_channel, log_channel, notify_role } =
    store.guild(guild);
  const roles = Object.fromEntries(
    store
      .mappings(guild)
      .filter((m) => m.active)
      .map((m) => [m.slot, m.role])
      .sort(([a], [b]) => a!.localeCompare(b!)),
  );
  return {
    version: 2,
    guild,
    panel_channel,
    lf_channel,
    log_channel,
    notify_role,
    roles,
  };
}
export function validate(store: Store, g: Guild, data: unknown) {
  const parsed = configFile.safeParse(data);
  if (!parsed.success || parsed.data.guild !== g.id)
    throw new UserError("Use a valid Hula v2 export from this server.");
  const next = parsed.data;
  const maps = store.mappings(g.id);
  const used = new Set<string>();
  for (const [slot, id] of Object.entries(next.roles)) {
    if (
      slotName(slot) !== slot ||
      used.has(id) ||
      maps.some((m) => m.role === id && m.slot !== slot)
    )
      throw new UserError("Conflicting mapping · " + slot);
    safeRole(g.roles.cache.get(id));
    used.add(id);
  }
  if (next.notify_role) {
    const role = safeRole(g.roles.cache.get(next.notify_role));
    if (
      !role.mentionable ||
      used.has(role.id) ||
      maps.some((m) => m.role === role.id)
    )
      throw new UserError("Choose a separate mentionable BedWars role.");
  }
  const ids = [next.panel_channel, next.lf_channel, next.log_channel].filter(
    Boolean,
  );
  if (new Set(ids).size !== ids.length)
    throw new UserError("Choose separate channels.");
  if (next.log_channel) privateLog(g.channels.cache.get(next.log_channel));
  for (const id of [next.panel_channel, next.lf_channel]) {
    if (!id) continue;
    const ch = g.channels.cache.get(id);
    if (ch?.type !== ChannelType.GuildText)
      throw new UserError("Channel missing · " + id);
    checkSend(ch, id === next.panel_channel);
    if (id === next.lf_channel) {
      const me = g.members.me,
        role = next.roles.verified,
        os = ch.permissionOverwrites.cache;
      if (
        !me ||
        !role ||
        !ch.permissionsFor(me).has([P.ManageMessages, P.ReadMessageHistory]) ||
        !os.get(g.id)?.deny.has(P.ViewChannel, false) ||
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
        throw new UserError(
          "Run /setup matchmaking with the intended Verified role and channel first.",
        );
    }
  }
  return next;
}
export async function download(
  file: Pick<Attachment, "size" | "url" | "name">,
) {
  const url = new URL(file.url);
  if (
    file.size > 65536 ||
    !file.name.endsWith(".json") ||
    url.origin !== "https://cdn.discordapp.com" ||
    url.username ||
    url.password ||
    !/^\/attachments\/\d+\/\d+\/[^/]+\.json$/.test(url.pathname)
  )
    throw new UserError("Upload a Discord JSON attachment under 64 KiB.");
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      redirect: "error",
    });
    const reader = response.body?.getReader();
    if (!response.ok || !reader) throw new Error();
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new UserError("Could not read the file. Upload a fresh JSON export.");
  }
}
type Preset = keyof typeof reference;
export function detect(store: Store, g: Guild, kind: Preset) {
  const next = snapshot(store, g.id),
    issues: string[] = [],
    maps = store.mappings(g.id);
  const candidates = new Map<string, string[]>(),
    ranges: { lo: number; hi: number; slot: string }[] = [];
  for (const role of g.roles.cache.values()) {
    const name = role.name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/ prestige$/, "")
      .replace(/[–—]/g, "-");
    let slot: string | undefined;
    if (kind === "fkdr") {
      const normalized = name
        .normalize("NFKC")
        .replaceAll(",", ".")
        .replace(/[−‑]/g, "-");
      const m =
        /^(?:fkdr\s*[:|·]?\s*)?(\d{1,7}(?:\.\d{1,4})?)\s*(?:-\s*(\d{1,7}(?:\.\d{1,4})?)|\+)\s*(?:[:|·]?\s*fkdr)?$/.exec(
          normalized,
        );
      if (!m || !normalized.includes("fkdr")) continue;
      const lo = Number(m[1]),
        hi = m[2] ? Number(m[2]) : Infinity;
      slot = "fkdr:" + lo;
      ranges.push({ lo, hi, slot });
    } else
      slot = Object.entries(reference[kind]).find(
        ([, label]) =>
          label.toLowerCase() === name ||
          (label === "Sunrise" && name === "sunshine"),
      )?.[0];
    if (slot) candidates.set(slot, [...(candidates.get(slot) ?? []), role.id]);
  }
  const invalid = new Set<string>();
  for (const r of ranges) {
    const nextMin = Math.min(
      ...[
        ...ranges.map((x) => x.lo),
        ...Object.keys(next.roles)
          .filter((s) => s.startsWith("fkdr:"))
          .map((s) => Number(s.slice(5))),
      ].filter((n) => n > r.lo),
    );
    if (
      r.hi <= r.lo ||
      (r.hi !== nextMin && (r.hi > nextMin || nextMin - r.hi > 0.010001))
    ) {
      invalid.add(r.slot);
      if (r.hi > nextMin) invalid.add("fkdr:" + nextMin);
    }
  }
  for (const slot of new Set([
    ...Object.keys(reference[kind]),
    ...candidates.keys(),
  ])) {
    const matches = candidates.get(slot) ?? [],
      id = matches[0];
    if (matches.length > 1) {
      issues.push(slot + " · duplicate name or threshold");
      continue;
    }
    if (!id) {
      if (!next.roles[slot]) issues.push(slot + " · no match");
      continue;
    }
    if (invalid.has(slot)) {
      issues.push(slot + " · ambiguous bracket");
      continue;
    }
    if (
      (next.roles[slot] && next.roles[slot] !== id) ||
      id === next.notify_role ||
      maps.some((m) => m.role === id && m.slot !== slot)
    ) {
      issues.push(slot + " · existing conflict");
      continue;
    }
    try {
      if (slotName(slot) !== slot) throw new Error();
      safeRole(g.roles.cache.get(id));
    } catch {
      issues.push(slot + " · unsafe or above Hula");
      continue;
    }
    next.roles[slot] = id;
  }
  return { next, issues };
}
export function differences(before: Snapshot, after: Snapshot) {
  const result: string[] = [];
  for (const k of bindings)
    if (before[k] !== after[k])
      result.push(
        k + " · " + (before[k] ?? "off") + " → " + (after[k] ?? "off"),
      );
  for (const k of new Set([
    ...Object.keys(before.roles),
    ...Object.keys(after.roles),
  ])) {
    const a = before.roles[k],
      b = after.roles[k];
    if (a !== b)
      result.push(
        k +
          " · " +
          (a ? "<@&" + a + ">" : "—") +
          " → " +
          (b ? "<@&" + b + ">" : "retire"),
      );
  }
  return result;
}
type Plan = {
  before: Snapshot;
  next: Snapshot;
  kind?: Preset;
  expires: number;
};
export class Plans {
  private pending = new Map<string, Plan>();
  async preview(
    store: Store,
    i: ChatInputCommandInteraction<"cached">,
    sessions: Sessions,
  ) {
    const g = i.guild,
      sub = i.options.getSubcommand(),
      before = snapshot(store, g.id);
    if (sub === "export") {
      return {
        ...screen(
          card(
            "admin",
            "Server configuration",
            "Store this file privately. It contains channel and role IDs.",
          ),
          { download: "hula.json" },
        ),
        files: [
          {
            attachment: Buffer.from(JSON.stringify(before, null, 2)),
            name: "hula.json",
          },
        ],
      };
    }
    const kind = sub === "import" ? undefined : (sub as Preset);
    const { next, issues } = kind
      ? detect(store, g, kind)
      : {
          next: validate(
            store,
            g,
            await download(i.options.getAttachment("file", true)),
          ),
          issues: [],
        };
    const diff = differences(before, next),
      all = [...diff, ...issues];
    const key = sessions.issue(g.id, i.user.id),
      apply = key("admin-apply");
    if (diff.length) {
      if (this.pending.size >= 32)
        this.pending.delete(this.pending.keys().next().value!);
      this.pending.set(apply, {
        before,
        next,
        kind,
        expires: Date.now() + 600000,
      });
    }
    const msg = screen(
      card(
        "admin",
        "Review " + sub,
        diff.length + " changes · " + issues.length + " skipped",
        [
          {
            name: "Preview",
            value: all.slice(0, 12).join("\n") || "Already up to date.",
          },
        ],
        all.length > 12
          ? "Read the attached full review before confirming."
          : "No changes until confirmed.",
      ),
      {
        download: all.length > 12 ? "review.txt" : undefined,
        actions: diff.length
          ? [
              row(
                button(apply, "Apply changes", ButtonStyle.Primary),
                button(key("admin-cancel"), "Cancel"),
              ),
            ]
          : [],
      },
    );
    return {
      ...msg,
      files:
        all.length > 12
          ? [{ attachment: Buffer.from(all.join("\n")), name: "review.txt" }]
          : [],
    };
  }
  apply(store: Store, g: Guild, key: string) {
    const plan = this.pending.get(key);
    this.pending.delete(key);
    if (
      !plan ||
      plan.expires <= Date.now() ||
      JSON.stringify(snapshot(store, g.id)) !== JSON.stringify(plan.before) ||
      (plan.kind &&
        JSON.stringify(detect(store, g, plan.kind).next) !==
          JSON.stringify(plan.next))
    )
      throw new UserError(
        "Configuration changed or expired. Generate a new preview.",
      );
    const cfg = plan.kind ? plan.next : validate(store, g, plan.next);
    store.transaction(() => {
      if (!plan.kind)
        store.db
          .prepare(
            "UPDATE guilds SET panel_message=CASE WHEN panel_channel IS ? THEN panel_message ELSE NULL END,panel_channel=?,lf_channel=?,log_channel=?,notify_role=? WHERE guild=?",
          )
          .run(
            cfg.panel_channel,
            cfg.panel_channel,
            cfg.lf_channel,
            cfg.log_channel,
            cfg.notify_role,
            g.id,
          );
      store.db.prepare("UPDATE mappings SET active=0 WHERE guild=?").run(g.id);
      const insert = store.db.prepare(
        "INSERT OR REPLACE INTO mappings VALUES(?,?,?,1)",
      );
      for (const [slot, id] of Object.entries(cfg.roles))
        insert.run(g.id, slot, id);
    });
    return differences(plan.before, cfg);
  }
}
