import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, it, expect, vi } from "vitest";
import { DiscordAPIError } from "discord.js";
import { lfPost, publish } from "../src/modules/matchmaking.js";
import { fixture } from "./fixtures.js";
describe("looking for party", () => {
  it.each([
    [{}, undefined],
    [{ stars: 200 }, "200+ ✫"],
    [{ fkdr: 5 }, "5+ FKDR"],
    [{ stars: 0, fkdr: 0 }, "0+ ✫  ·  0+ FKDR"],
  ])("renders only supplied requirements %j", (filters, value) => {
    const p = lfPost("123", "Player", { mode: "4s", ...filters }, "999");
    const text = JSON.stringify(p.components);
    if (value) expect(text).toContain(value);
    else expect(text).not.toContain("Requirements");
    expect(text).not.toContain("Message");
    expect(p.allowedMentions.roles).toEqual(["999"]);
    expect(p.allowedMentions.parse).toEqual([]);
  });
  it("neutralizes embedded mentions while keeping author contact", () => {
    const p = lfPost(
      "123",
      "Player",
      { mode: "4v4", message: "@here <@&77>" },
      null,
    );
    expect(JSON.stringify(p.components)).not.toContain("@here");
    expect(JSON.stringify(p.components)).toContain("<@123>");
  });
  it("rejects concurrent posts, persists cooldown across restart and unlink", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hula-"));
    const path = join(dir, "db.sqlite");
    const f = fixture(path),
      send = vi.fn(async () => ({ id: "msg", channelId: "lf" }));
    try {
      await f.accounts.verify(f.m, "BridgeFern");
      f.api.player.mockClear();
      f.api.tags.mockClear();
      const post = () =>
        publish(
          f.store,
          "guild",
          "123",
          { mode: "Doubles" },
          false,
          () => false,
          send,
        );
      const r = await Promise.allSettled([post(), post()]);
      expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(f.api.player).not.toHaveBeenCalled();
      expect(f.api.tags).not.toHaveBeenCalled();
      await f.accounts.unlink(f.m);
      f.store.db.close();
      const again = fixture(path);
      try {
        await again.accounts.verify(again.m, "BridgeFern");
        await expect(
          publish(
            again.store,
            "guild",
            "123",
            { mode: "3s" },
            false,
            () => false,
            send,
          ),
        ).rejects.toThrow("Try again");
      } finally {
        again.store.db.close();
      }
    } finally {
      if (f.store.db.isOpen) f.store.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("requires verification and honors disabled modes", async () => {
    const f = fixture();
    try {
      const send = vi.fn();
      await expect(
        publish(
          f.store,
          "guild",
          "123",
          { mode: "4s" },
          false,
          () => false,
          send,
        ),
      ).rejects.toThrow("Verify");
      await f.accounts.verify(f.m, "BridgeFern");
      await expect(
        publish(
          f.store,
          "guild",
          "123",
          { mode: "Other" },
          false,
          () => false,
          send,
        ),
      ).rejects.toThrow("mode");
      expect(send).not.toHaveBeenCalled();
    } finally {
      f.store.db.close();
    }
  });
  it("releases reservation after definite Discord rejection", async () => {
    const f = fixture();
    try {
      await f.accounts.verify(f.m, "BridgeFern");
      const error = new DiscordAPIError(
        { message: "Missing Permissions", code: 50013 },
        50013,
        403,
        "POST",
        "https://discord.com/api/test",
        {},
      );
      await expect(
        publish(
          f.store,
          "guild",
          "123",
          { mode: "4s" },
          false,
          () => false,
          async () => {
            throw error;
          },
        ),
      ).rejects.toThrow();
      expect(() => f.store.checkCooldown("guild", "123", "lf")).not.toThrow();
    } finally {
      f.store.db.close();
    }
  });
});
