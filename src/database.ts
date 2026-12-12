import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { UserError } from "./common.js";
export interface Account {
  guild: string;
  user: string;
  uuid: string;
  ign: string;
  state: "active" | "syncing" | "unlinking";
}
export interface Mapping {
  slot: string;
  role: string;
  active: number;
}
export interface NotificationRule {
  metric: "stars" | "fkdr";
  minimum: number;
  role: string;
}
export interface GuildConfig {
  panel_channel: string | null;
  panel_message: string | null;
  lf_channel: string | null;
  notify_role: string | null;
}
export class Store {
  readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)",
    );
    const dir = new URL("../migrations/", import.meta.url);
    for (const name of readdirSync(dir)
      .filter((n) => /^\d+_.*\.sql$/.test(n))
      .sort()) {
      this.transaction(() => {
        if (this.db.prepare("SELECT 1 FROM migrations WHERE name=?").get(name))
          return;
        this.db.exec(readFileSync(new URL(name, dir), "utf8"));
        this.db.prepare("INSERT INTO migrations VALUES (?)").run(name);
      });
    }
    this.prune();
  }
  prune() {
    this.db.prepare("DELETE FROM profiles WHERE expires<=?").run(Date.now());
    this.db.prepare("DELETE FROM cooldowns WHERE until<=?").run(Date.now());
  }
  transaction<T>(fn: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  guild(id: string) {
    this.db.prepare("INSERT OR IGNORE INTO guilds(guild) VALUES (?)").run(id);
    return this.db
      .prepare("SELECT * FROM guilds WHERE guild=?")
      .get(id) as unknown as GuildConfig;
  }
  account(g: string, u: string) {
    return this.db
      .prepare("SELECT * FROM accounts WHERE guild=? AND user=?")
      .get(g, u) as unknown as Account | undefined;
  }
  mappings(g: string) {
    return this.db
      .prepare("SELECT slot,role,active FROM mappings WHERE guild=?")
      .all(g) as unknown as Mapping[];
  }
  notificationRules(g: string) {
    return this.db
      .prepare(
        "SELECT metric,minimum,role FROM lf_notifications WHERE guild=? ORDER BY metric,minimum",
      )
      .all(g) as unknown as NotificationRule[];
  }
  link(g: string, u: string, uuid: string, ign: string) {
    this.guild(g);
    this.db
      .prepare("INSERT OR IGNORE INTO accounts VALUES (?,?,?,?,'syncing')")
      .run(g, u, uuid, ign);
    const row = this.account(g, u);
    if (row?.uuid !== uuid || row.state === "unlinking")
      throw new UserError(
        "An association already exists. Contact a moderator for an ownership review.",
      );
    return row;
  }
  checkCooldown(g: string, u: string, cmd: string) {
    const row = this.db
      .prepare(
        "SELECT until FROM cooldowns WHERE guild=? AND user=? AND command=? AND until>?",
      )
      .get(g, u, cmd, Date.now());
    if (row)
      throw new UserError(
        "Try again <t:" + Math.ceil(Number(row.until) / 1000) + ":R>.",
      );
  }
  until(g: string, u: string, cmd: string, until: number) {
    this.db
      .prepare("INSERT OR REPLACE INTO cooldowns VALUES (?,?,?,?)")
      .run(g, u, cmd, until);
  }
}
