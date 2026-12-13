import { setTimeout as delay } from "node:timers/promises";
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
  private failure?: { at: number; status: number };
  status() {
    const now = Date.now();
    return {
      name: this.name,
      limit: this.limit,
      used: this.calls.filter((t) => t > now - 300000).length,
      blockedUntil: this.blockedUntil > now ? this.blockedUntil : null,
      error:
        this.failure && this.failure.at > now - 3600000 ? this.failure : null,
    };
  }
  constructor(
    private name: string,
    private limit: number,
    private send: typeof fetch = fetch,
  ) {}
  async get<T>(
    key: string,
    url: URL,
    headers: Record<string, string>,
    parse: (raw: unknown) => T,
    ttl = 0,
  ): Promise<T> {
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.data as T;
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;
    if (this.inflight.size >= 24)
      throw new UserError(this.name + " is busy. Try again shortly.");
    const deadline = Date.now() + 25_000;
    const task = this.tail.then(async () => {
      const result = parse(await this.request(url, headers, deadline));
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
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const now = Date.now();
      this.calls = this.calls.filter((t) => t > now - 300_000);
      const ready = Math.max(
        now,
        this.blockedUntil,
        this.calls.length >= this.limit ? this.calls[0]! + 300_000 : 0,
      );
      if (ready + 200 >= deadline) throw new HttpError(this.name, 429);
      if (ready > now) await delay(ready - now);
      this.calls.push(Date.now());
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
        if (remaining === "0" || status === 429)
          this.blockedUntil =
            Date.now() +
            Math.max(
              Number.isFinite(retryMs) ? retryMs : 0,
              Number.isFinite(reset)
                ? reset * 1000 - (reset > 1e9 ? Date.now() : 0)
                : 0,
              1000,
            );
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
      if ((status !== 429 && status < 500) || attempt === 2)
        throw new HttpError(this.name, status);
      await delay(250 * 2 ** attempt);
    }
    throw new HttpError(this.name, 503);
  }
}
