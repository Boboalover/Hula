import { setTimeout as delay } from "node:timers/promises";
import type { DatabaseSync } from "node:sqlite";
import { log, UserError } from "../common.js";
export class HttpError extends UserError {
  constructor(
    public readonly provider: string,
    public readonly status: number,
  ) {
    super(
      status === 429
        ? provider + " is rate limited. Try again later."
        : provider +
            " could not complete the lookup. Try again later or contact a moderator.",
    );
  }
}
type CacheEntry = { expires: number; data: unknown };
export class RequestManager {
  private cache = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<unknown>>();
  private tail: Promise<unknown> = Promise.resolve();
  private calls: number[] = [];
  private blockedUntil = 0;
  private reservedUntil = 0;
  private automatic: number[] = [];
  private pause(until: number, all = false) {
    this.reservedUntil = Math.max(this.reservedUntil, until);
    if (all) this.blockedUntil = Math.max(this.blockedUntil, until);
    this.db
      ?.prepare("INSERT OR REPLACE INTO provider_pauses VALUES (?,?,?)")
      .run(this.name, this.blockedUntil, this.reservedUntil);
  }
  private failure?: { at: number; status: number };
  status() {
    const now = Date.now();
    const used = this.calls.filter((t) => t > now - 300000).length;
    const scheduled = this.automatic.filter((t) => t > now - 300000).length;
    const budget = Math.min(5, Math.floor(this.limit / 5));
    return {
      name: this.name,
      scheduled,
      budget,
      reservedUntil: this.reservedUntil > now ? this.reservedUntil : null,
      available:
        this.inflight.size === 0 &&
        this.reservedUntil <= now &&
        used < Math.floor(this.limit / 2) &&
        scheduled < budget,
      limit: this.limit,
      used,
      blockedUntil: this.blockedUntil > now ? this.blockedUntil : null,
      error:
        this.failure && this.failure.at > now - 3600000 ? this.failure : null,
    };
  }
  constructor(
    private name: string,
    private limit: number,
    private send: typeof fetch = fetch,
    private db?: DatabaseSync,
  ) {
    if (db) {
      const pause = db
        .prepare(
          "SELECT blocked,reserved FROM provider_pauses WHERE provider=?",
        )
        .get(name);
      this.blockedUntil = Number(pause?.blocked ?? 0);
      this.reservedUntil = Number(pause?.reserved ?? 0);
      for (const r of db
        .prepare(
          "SELECT called,background FROM request_windows WHERE provider=? AND called>? ORDER BY called",
        )
        .all(name, Date.now() - 300000)) {
        this.calls.push(Number(r.called));
        if (r.background) this.automatic.push(Number(r.called));
      }
    }
  }
  async get<T>(
    key: string,
    url: URL,
    headers: Record<string, string>,
    parse: (raw: unknown) => T,
    ttl = 0,
    background = false,
  ): Promise<T> {
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.data as T;
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;
    if (background && !this.status().available)
      throw new UserError(
        "Automatic refresh deferred to protect API capacity.",
      );
    if (this.inflight.size >= 24)
      throw new UserError(this.name + " is busy. Try again shortly.");
    const deadline = Date.now() + 25_000;
    const task = this.tail.then(async () => {
      const result = parse(
        await this.request(url, headers, deadline, background),
      );
      if (ttl) {
        if (this.cache.size >= 256)
          this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(key, { data: result, expires: Date.now() + ttl });
      }
      return result;
    });
    this.tail = task.catch(() => {});
    this.inflight.set(key, task);
    try {
      return await task;
    } catch (e) {
      if (background && !(e instanceof HttpError && e.status === 404)) {
        this.pause(
          Date.now() +
            (e instanceof HttpError && [401, 403].includes(e.status)
              ? 3600000
              : 300000),
        );
      }
      this.failure = {
        at: Date.now(),
        status: e instanceof HttpError ? e.status : 0,
      };
      throw e;
    } finally {
      this.inflight.delete(key);
    }
  }
  private async request(
    url: URL,
    headers: Record<string, string>,
    deadline: number,
    background: boolean,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const now = Date.now();
      this.calls = this.calls.filter((t) => t > now - 300_000);
      const ready = Math.max(
        now,
        this.blockedUntil,
        this.calls.length >= this.limit
          ? this.calls[this.calls.length - this.limit]! + 300000
          : 0,
      );
      if (ready + 200 >= deadline) throw new HttpError(this.name, 429);
      if (ready > now) await delay(ready - now);
      const sent = Date.now();
      this.db
        ?.prepare("INSERT INTO request_windows VALUES (?,?,?)")
        .run(this.name, sent, background ? 1 : 0);
      this.calls.push(sent);
      if (background) {
        this.automatic = this.automatic.filter((t) => t > sent - 300000);
        this.automatic.push(sent);
      }
      let status: number;
      try {
        const r = await this.send(url, {
          headers,
          redirect: "error",
          signal: AbortSignal.timeout(
            Math.max(1, Math.min(6000, deadline - Date.now())),
          ),
        });
        status = r.status;
        const remaining =
          r.headers.get("ratelimit-remaining") ??
          r.headers.get("x-ratelimit-remaining");
        const reset = Number(
          r.headers.get("ratelimit-reset") ??
            r.headers.get("x-ratelimit-reset"),
        );
        const retry = r.headers.get("retry-after");
        const retryMs =
          retry === null
            ? 0
            : Number.isFinite(Number(retry))
              ? Number(retry) * 1000
              : Date.parse(retry) - Date.now();
        const remoteLimit = Number(
          r.headers.get("ratelimit-limit") ??
            r.headers.get("x-ratelimit-limit"),
        );
        const exhausted =
          status === 429 ||
          (status >= 500 && retryMs > 0) ||
          (remaining !== null && Number(remaining) <= 0);
        if (
          exhausted ||
          (remaining !== null &&
            Number(remaining) <= Math.max(1, Math.ceil(remoteLimit * 0.25)))
        ) {
          const resetMs =
            reset > 1e12
              ? reset - Date.now()
              : reset > 1e9
                ? reset * 1000 - Date.now()
                : reset * 1000;
          const wait = Math.max(
            Number.isFinite(retryMs) ? retryMs : 0,
            Number.isFinite(resetMs) ? resetMs : 0,
          );
          this.pause(
            Date.now() + Math.ceil(wait > 0 ? wait : 60000),
            exhausted,
          );
        }
        if (r.ok) {
          if (status === 204) throw new HttpError(this.name, 404);
          const body = r.body?.getReader();
          if (!body) throw new HttpError(this.name, 502);
          const chunks: Uint8Array[] = [];
          let size = 0;
          for (;;) {
            const { done, value } = await body.read();
            if (done) break;
            size += value.length;
            if (size > 4 * 1024 * 1024) {
              await body.cancel();
              throw new HttpError(this.name, 502);
            }
            chunks.push(value);
          }
          return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
        }
        await r.body?.cancel();
      } catch (e) {
        if (e instanceof HttpError) throw e;
        status = 503;
      }
      log("provider_request_failed", "warn", {
        provider: this.name,
        status,
        attempt: attempt + 1,
      });
      if (background || status < 500 || attempt === 2)
        throw new HttpError(this.name, status);
      await delay(250 * 2 ** attempt);
    }
    throw new HttpError(this.name, 503);
  }
}
