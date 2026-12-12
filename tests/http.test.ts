import { it, expect, vi } from "vitest";
import { RequestManager } from "../src/integrations/http.js";
const url = new URL("https://example.invalid/test");
const identity = (v: unknown) => v;
it("honors provider reset and Retry-After (seconds) without repeated requests", async () => {
  const send = vi.fn().mockResolvedValue(
    new Response("{}", {
      status: 429,
      headers: { "retry-after": "60", "X-RateLimit-Reset": "45" },
    }),
  );
  const manager = new RequestManager("Coral", 600, send);
  await expect(manager.get("1", url, {}, identity)).rejects.toThrow(
    "rate limited",
  );
  await expect(manager.get("2", url, {}, identity)).rejects.toThrow(
    "rate limited",
  );
  expect(send).toHaveBeenCalledTimes(1);
});
it("observes remaining zero on a success and rolling local limits", async () => {
  for (const options of [
    {
      limit: 300,
      headers: { "RateLimit-Remaining": "0", "RateLimit-Reset": "60" },
    },
    { limit: 1, headers: undefined },
  ]) {
    const send = vi
        .fn()
        .mockResolvedValue(new Response("{}", { headers: options.headers })),
      manager = new RequestManager("Hypixel", options.limit, send);
    await manager.get("1", url, {}, identity);
    await expect(manager.get("2", url, {}, identity)).rejects.toThrow(
      "rate limited",
    );
    expect(send).toHaveBeenCalledTimes(1);
  }
});
it("deduplicates in-flight requests and caches the projection", async () => {
  const send = vi.fn().mockResolvedValue(new Response('{"player":1}')),
    manager = new RequestManager("Minecraft", 10, send);
  const load = () => manager.get("a", url, {}, () => 1, 60_000);
  expect(await Promise.all([load(), load(), load()])).toEqual([1, 1, 1]);
  expect(await load()).toBe(1);
  expect(send).toHaveBeenCalledTimes(1);
});
it("retries transient errors and stops at three attempts", async () => {
  const send = vi
    .fn()
    .mockImplementation(async () => new Response("{}", { status: 503 }));
  await expect(
    new RequestManager("Hypixel", 100, send).get("a", url, {}, identity),
  ).rejects.toThrow("lookup");
  expect(send).toHaveBeenCalledTimes(3);
});
it("does not retry forbidden requests", async () => {
  const send = vi.fn().mockResolvedValue(new Response("{}", { status: 403 }));
  await expect(
    new RequestManager("Urchin", 100, send).get("a", url, {}, identity),
  ).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});
