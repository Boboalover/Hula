import { Store } from "../database.js";
import { UserError, log, cooldownMs } from "../common.js";
import {
  ignSchema,
  type Player,
  type Providers,
  type Tag,
} from "../integrations/providers.js";
import { apply, roles, type MemberPort } from "./roles.js";
export type Stage = "locating" | "found" | "profile" | "confirmed" | "approved";
export interface SyncResult {
  avatar?: string;
  nickname: Awaited<ReturnType<typeof apply>>;
  ign: string;
  member: string;
  stars: string;
  fkdr: string;
  verified: string;
  reputation: "disabled" | "updated" | "unavailable" | "incomplete";
  matchmaking: boolean;
}
export class Accounts {
  constructor(
    private store: Store,
    private api: Providers,
  ) {}
  get health() {
    return this.api.health?.();
  }
  get reputationEnabled() {
    return this.api.reputationEnabled ?? !!this.api.tags;
  }
  async verify(
    m: MemberPort,
    input: string,
    approval?: { administrator: string; reason?: string },
    progress?: (step: Stage) => Promise<void>,
  ) {
    if (approval && this.store.account(m.guild, m.id))
      throw new UserError(
        "This member already has an association. Inspect /admin status, use /admin refresh for incomplete synchronization, or resolve a dispute before /admin unlink.",
      );
    if (this.store.account(m.guild, m.id)?.state === "active")
      throw new UserError("Already verified. Use /refresh to synchronize.");
    if (!ignSchema.safeParse(input).success)
      throw new UserError(
        "Enter a Minecraft Java username using up to 16 letters, numbers or underscores.",
      );
    await progress?.("locating");
    const mc = await this.api.resolve(input);
    await progress?.("found");
    const p = await this.api.player(mc.id);
    await progress?.("profile");
    if (!approval) {
      if (!p.discord)
        throw new UserError(
          "Add your Discord username in Hypixel social settings, then try Verify again.",
        );
      const matches = m.username.includes("#")
        ? p.discord === m.username
        : p.discord.toLowerCase() === m.username.toLowerCase();
      if (!matches)
        throw new UserError(
          "The linked Discord username differs from yours. Check your username in Hypixel social settings.",
        );
    }
    roles(this.store.mappings(m.guild), p, undefined);
    this.store.link(m.guild, m.id, p.uuid, mc.name, approval);
    await progress?.(approval ? "approved" : "confirmed");
    try {
      return await this.sync(m, { ...p, ign: mc.name });
    } catch {
      throw new UserError(
        "Association saved. Nickname or role synchronization is incomplete. Check Hula’s permissions and role order, then retry with /admin refresh or /refresh.",
      );
    }
  }
  async refresh(m: MemberPort, admin: boolean | "scheduled" = false) {
    const a = this.store.account(m.guild, m.id);
    if (!a || a.state === "unlinking")
      throw new UserError("Verify your account first or finish unlinking.");
    if (admin === "scheduled" && a.state !== "active")
      throw new UserError("Only active links can be refreshed automatically.");
    if (!admin) this.store.checkCooldown(m.guild, m.id, "refresh");
    const cached = this.store.db
      .prepare(
        "SELECT stars,kills,deaths FROM profiles WHERE guild=? AND user=? AND expires>?",
      )
      .get(m.guild, m.id, Date.now());
    const p = cached
      ? {
          uuid: a.uuid,
          ign: a.ign,
          discord: undefined,
          stars: Number(cached.stars),
          kills: Number(cached.kills),
          deaths: Number(cached.deaths),
        }
      : admin === "scheduled"
        ? await this.api.player(a.uuid, true)
        : await this.api.player(a.uuid);
    const msg = await this.sync(m, p, !cached, admin === "scheduled");
    if (!admin)
      this.store.until(m.guild, m.id, "refresh", Date.now() + cooldownMs);
    return msg;
  }
  private async sync(
    m: MemberPort,
    p: Player,
    cache = true,
    background = false,
  ): Promise<SyncResult> {
    const db = this.store.db;
    db.prepare(
      "INSERT INTO sync_status(guild,user,failed) VALUES (?,?,1) ON CONFLICT(guild,user) DO UPDATE SET failed=1",
    ).run(m.guild, m.id);
    const result = await this.synchronize(m, p, cache, background);
    db.prepare(
      "UPDATE sync_status SET failed=0,synced=?,expected=?,nickname=?,reputation=? WHERE guild=? AND user=?",
    ).run(
      Date.now(),
      JSON.stringify([result.verified, result.stars, result.fkdr]),
      result.nickname,
      result.reputation,
      m.guild,
      m.id,
    );
    return result;
  }
  private async synchronize(
    m: MemberPort,
    p: Player,
    cache = true,
    background = false,
  ): Promise<SyncResult> {
    const maps = this.store.mappings(m.guild);
    const core = roles(maps, p, undefined);
    // Keep the welcome role until all required Discord writes have succeeded.
    const welcome = maps.filter(
      (row) => row.slot === "unverified" && m.roleIds.has(row.role),
    );
    if (welcome.length)
      m.check(
        welcome.map((row) => row.role),
        false,
      );
    const nickname = await apply(m, core.managed, core.wanted, p.ign);
    this.store.transaction(() => {
      this.store.db
        .prepare(
          "UPDATE accounts SET ign=?,state='active' WHERE guild=? AND user=?",
        )
        .run(p.ign, m.guild, m.id);
      if (cache)
        this.store.db
          .prepare("INSERT OR REPLACE INTO profiles VALUES (?,?,?,?,?,?)")
          .run(m.guild, m.id, p.stars, p.kills, p.deaths, Date.now() + 300_000);
    });
    try {
      for (const row of welcome) await m.remove(row.role);
    } catch (e) {
      this.store.db
        .prepare("UPDATE accounts SET state='syncing' WHERE guild=? AND user=?")
        .run(m.guild, m.id);
      throw e;
    }
    const result: SyncResult = {
      ign: p.ign,
      member: m.id,
      avatar: m.avatar,
      nickname,
      stars: core.stars,
      fkdr: core.fkdr,
      verified: core.verified,
      matchmaking: m.hasMatchmakingAccess(this.store.guild(m.guild).lf_channel),
      reputation: "disabled",
    };
    if (!this.api.tags)
      return this.api.reputationEnabled
        ? { ...result, reputation: "unavailable" }
        : result;
    let tags: Tag[], plan: ReturnType<typeof roles>;
    try {
      tags = background
        ? await this.api.tags(p.uuid, true)
        : await this.api.tags(p.uuid);
      this.store.db
        .prepare("INSERT OR REPLACE INTO reputation VALUES (?,?,?,?)")
        .run(m.guild, m.id, JSON.stringify(tags), Date.now());
      plan = roles(maps, p, tags);
    } catch {
      log("reputation_lookup_deferred", "warn");
      return { ...result, reputation: "unavailable" };
    }
    const repRoles = maps
      .filter((m) => m.slot === "tagged" || m.slot.startsWith("tag:"))
      .map((m) => m.role);
    try {
      await apply(
        m,
        repRoles,
        plan.wanted.filter((r) => repRoles.includes(r)),
        undefined,
      );
    } catch {
      log("reputation_roles_incomplete", "warn");
      return { ...result, reputation: "incomplete" };
    }
    return { ...result, reputation: "updated" };
  }
  async unlink(m: MemberPort) {
    const a = this.store.account(m.guild, m.id);
    if (!a) throw new UserError("There is no linked account.");
    this.store.db
      .prepare("UPDATE accounts SET state='unlinking' WHERE guild=? AND user=?")
      .run(m.guild, m.id);
    const optedIn = this.store.db
      .prepare(
        "SELECT role FROM notification_preferences WHERE guild=? AND user=?",
      )
      .all(m.guild, m.id)
      .map((r) => String(r.role));
    const maps = this.store.mappings(m.guild);
    const welcome = maps.find((row) => row.active && row.slot === "unverified");
    await apply(
      m,
      [...new Set([...maps.map((r) => r.role), ...optedIn])],
      welcome ? [welcome.role] : [],
      m.nickname === a.ign ? null : undefined,
    );
    this.erase(m.guild, m.id);
  }
  erase(g: string, u: string) {
    this.store.transaction(() => {
      this.store.db
        .prepare("DELETE FROM accounts WHERE guild=? AND user=?")
        .run(g, u);
      this.store.db
        .prepare(
          "DELETE FROM cooldowns WHERE guild=? AND user=? AND command!='lf'",
        )
        .run(g, u);
    });
  }
}
