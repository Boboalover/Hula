import { DiscordAPIError } from "discord.js";
import type { Store } from "../database.js";
import type { Accounts, SyncResult } from "./accounts.js";
import type { MemberPort } from "./roles.js";
import { Busy, log } from "../common.js";

const day = 86_400_000,
  week = 7 * day;
export function cadence(mode: "auto" | "weekly", size: number, budget: number) {
  // Leave room for downtime and contention. Never cram missed jobs into a burst.
  const minute = 60000;
  const minimum = budget ? Math.ceil(5 / budget) : Infinity;
  const daily = Math.floor((1440 * 0.75) / minimum);
  const period = mode === "auto" && size <= daily ? day : week;
  const spacing =
    minute *
    Math.max(
      minimum,
      Math.floor((period * 0.75) / (minute * Math.max(1, size))),
    );
  return { period, daily, spacing };
}
export function schedule(store: Store, guild: string, accounts: Accounts) {
  const h = accounts.health;
  if (!h?.automatic || h.automatic.guild !== guild) return;
  const rates = h.rates.filter(
    (r) =>
      r.name === "Hypixel" ||
      (r.name === "Urchin" && accounts.reputationEnabled && h.urchin),
  );
  const budget = rates.length ? Math.min(...rates.map((r) => r.budget)) : 0;
  const { n } = store.db
    .prepare("SELECT count(*) n FROM accounts WHERE guild=? AND state='active'")
    .get(guild)!;
  const size = Number(n);
  const plan = cadence(h.automatic.mode, size, budget);
  const recent = store.db
    .prepare(
      "SELECT attempted,outcome FROM refresh_attempts WHERE guild=? ORDER BY attempted DESC LIMIT 1",
    )
    .get(guild);
  const maps = store.mappings(guild);
  const ready = ["verified", "stars:0", "fkdr:0"].every((slot) =>
    maps.some((m) => m.active && m.slot === slot),
  );
  const pause = !h.hypixel
    ? "Hypixel key missing"
    : !ready
      ? "Check required mappings"
      : !budget
        ? "Insufficient API budget"
        : rates.some((r) => !r.available)
          ? "Waiting for API capacity"
          : null;
  return {
    ...plan,
    pause,
    size,
    last: Number(recent?.attempted ?? 0),
    outcome: recent?.outcome,
  };
}
export function scheduleLabel(store: Store, guild: string, accounts: Accounts) {
  const plan = schedule(store, guild, accounts);
  if (!plan) return "Off";
  return [
    plan.period === day ? "Daily" : "Weekly",
    plan.size + " linked",
    plan.pause,
    plan.size > plan.daily * 7 ? "May exceed a week" : null,
    plan.last
      ? "Last attempt <t:" +
        Math.floor(plan.last / 1000) +
        ":R> · " +
        plan.outcome
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
export type AutomaticResult = {
  id: string;
  result?: SyncResult;
  outcome: string;
  changes: string[];
};
export class AutomaticRefresh {
  private running = false;
  constructor(
    private store: Store,
    private accounts: Accounts,
    private locks: Busy,
    private allowed: ReadonlySet<string>,
  ) {}
  async tick(
    guild: string,
    fetchMember: (id: string) => Promise<MemberPort>,
  ): Promise<AutomaticResult | undefined> {
    if (this.running || !this.allowed.has(guild)) return;
    const plan = schedule(this.store, guild, this.accounts);
    const now = Date.now();
    if (
      !plan ||
      plan.pause ||
      !plan.size ||
      (plan.last && plan.last + plan.spacing > now)
    )
      return;
    const db = this.store.db;
    const row = db
      .prepare(
        `SELECT a.user FROM accounts a
 LEFT JOIN sync_status s USING(guild,user)
 LEFT JOIN refresh_attempts r USING(guild,user)
 WHERE a.guild=? AND a.state='active' AND coalesce(s.synced,a.verified_at,0)<=?
 AND coalesce(r.retry_after,0)<=?
 ORDER BY max(coalesce(s.synced,a.verified_at,0),coalesce(r.attempted,0)),a.user LIMIT 1`,
      )
      .get(guild, now - plan.period, now);
    if (!row) return;
    const id = String(row.user);
    this.running = true;
    try {
      return await this.locks.run(guild + ":" + id, async () => {
        const record = (outcome: string, delay: number) =>
          db
            .prepare(
              "INSERT OR REPLACE INTO refresh_attempts VALUES(?,?,?,?,?)",
            )
            .run(guild, id, now, now + delay, outcome);
        record("pending", 3600000);
        let outcome = "failed",
          result: SyncResult | undefined;
        const changes: string[] = [];
        try {
          const m = await fetchMember(id);
          if (m.guild !== guild || m.id !== id)
            throw new Error("Member mismatch");
          const before = new Set(m.roleIds);
          result = await this.accounts.refresh(m, "scheduled");
          outcome =
            ["unavailable", "incomplete"].includes(result.reputation) ||
            result.nickname === "failed"
              ? "partial"
              : "synced";
          for (const mapping of this.store.mappings(guild)) {
            if (before.has(mapping.role) !== m.roleIds.has(mapping.role))
              changes.push(
                mapping.slot +
                  (before.has(mapping.role) ? " − " : " + ") +
                  "<@&" +
                  mapping.role +
                  ">",
              );
          }
          if (result.nickname === "updated") changes.push("Nickname updated");
        } catch (e) {
          if (e instanceof DiscordAPIError && e.code === 10007)
            outcome = "absent";
          else log("automatic_refresh_deferred", "warn");
        }
        record(
          outcome,
          outcome === "absent"
            ? week
            : outcome === "failed"
              ? Math.min(day, Math.max(3600000, plan.spacing))
              : 0,
        );
        return { id, outcome, changes, result };
      });
    } finally {
      this.running = false;
    }
  }
}
