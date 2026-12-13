import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  MessageFlags,
  PermissionFlagsBits,
  type Interaction,
} from "discord.js";
import { fixture, raw, uuid } from "./fixtures.js";
import { parsePlayer } from "../src/integrations/providers.js";
import { interactions } from "../src/discord/interactions.js";
import * as members from "../src/discord/member.js";
import {
  setupStatus,
  verificationCards,
  plain,
} from "../src/discord/design.js";

let f: ReturnType<typeof fixture>;
const approval = { administrator: "456", reason: "Reviewed with member" };
beforeEach(() => {
  f = fixture();
});
afterEach(() => {
  vi.restoreAllMocks();
  f.store.db.close();
});
it.each([undefined, "someone.else"])(
  "accepts an administrator-approved association with social link %s",
  async (discord) => {
    f.api.player.mockResolvedValue({ ...parsePlayer(raw, uuid), discord });
    const result = await f.accounts.verify(f.m, "BridgeFern", approval);
    expect(result).toMatchObject({
      ign: "BridgeFern",
      reputation: "updated",
      member: f.m.id,
    });
    for (const id of [result.stars, result.fkdr, result.verified])
      expect(f.m.roleIds.has(id)).toBe(true);
    expect(f.m.nickname).toBe("BridgeFern");
    expect(f.api.player).toHaveBeenCalledWith(uuid);
    expect(f.store.account("guild", "123")).toMatchObject({
      method: "manual",
      approved_by: "456",
      reason: approval.reason,
      verified_at: expect.any(Number),
      state: "active",
    });
    await f.accounts.refresh(f.m, true);
    expect(f.store.account("guild", "123")?.method).toBe("manual");
  },
);
it("requires a real profile and preserves account constraints", async () => {
  await expect(f.accounts.verify(f.m, "@everyone", approval)).rejects.toThrow(
    "username",
  );
  expect(f.api.resolve).not.toHaveBeenCalled();
  f.api.player.mockRejectedValueOnce(new Error("Hypixel unavailable"));
  await expect(f.accounts.verify(f.m, "BridgeFern", approval)).rejects.toThrow(
    "Hypixel",
  );
  expect(f.store.account("guild", "123")).toBeUndefined();
  await f.accounts.verify(f.m, "BridgeFern");
  expect(f.store.account("guild", "123")).toMatchObject({
    method: "automatic",
    approved_by: null,
  });
  await expect(
    f.accounts.verify({ ...f.m, id: "other" }, "BridgeFern", approval),
  ).rejects.toThrow("association");
  await expect(f.accounts.verify(f.m, "BridgeFern", approval)).rejects.toThrow(
    "association",
  );
});
it("preserves reputation roles on manual lookup failure", async () => {
  f.m.roleIds.add("tag:RN-role");
  f.api.tags.mockRejectedValue(new Error("offline"));
  expect(
    (await f.accounts.verify(f.m, "BridgeFern", approval)).reputation,
  ).toBe("unavailable");
  expect(f.m.roleIds.has("tag:RN-role")).toBe(true);
});
it.each([false, true])(
  "checks actual guild Administrator permission and privately verifies the target (%s)",
  async (authorized) => {
    const fetch = vi.fn().mockResolvedValue({});
    vi.spyOn(members, "memberPort").mockReturnValue(f.m);
    const editReply = vi.fn(),
      deferReply = vi.fn();
    const i = {
      guildId: "guild",
      guild: { id: "guild", members: { fetch } },
      inCachedGuild: () => true,
      isChatInputCommand: () => true,
      isButton: () => false,
      isModalSubmit: () => false,
      commandName: "admin",
      memberPermissions: { has: () => true },
      member: {
        permissions: {
          has: (p: bigint) =>
            authorized && p === PermissionFlagsBits.Administrator,
        },
      },
      options: {
        getUser: () => ({ id: "123" }),
        getSubcommand: () => "verify",
        getString: (key: string) =>
          key === "ign" ? "BridgeFern" : approval.reason,
      },
      user: { id: "456" },
      deferReply,
      editReply,
      deferred: true,
    };
    await interactions(
      f.store,
      f.accounts,
      false,
      new Set(["guild"]),
    )(i as unknown as Interaction);
    expect(deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
    if (authorized) {
      expect(fetch).toHaveBeenCalledWith({ user: "123", force: true });
      expect(
        JSON.stringify(editReply.mock.calls.at(-1)?.[0].components),
      ).toContain("Association approved");
      expect(f.store.account("guild", "123")?.approved_by).toBe("456");
    } else {
      expect(fetch).not.toHaveBeenCalled();
      expect(f.store.account("guild", "123")).toBeUndefined();
    }
  },
);
it("preserves existing associations and marks their audit origin unknown", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const apply = (file: string) =>
      db.exec(
        readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"),
      );
    for (const file of [
      "001_initial.sql",
      "002_uuid_owner.sql",
      "003_lf_notifications.sql",
      "004_retire_lf_notifications.sql",
    ])
      apply(file);
    db.exec(
      "INSERT INTO guilds(guild) VALUES ('g'); INSERT INTO accounts VALUES ('g','u','old','Before','active')",
    );
    apply("005_verification_audit.sql");
    expect(db.prepare("SELECT * FROM accounts").get()).toMatchObject({
      user: "u",
      uuid: "old",
      state: "active",
      method: "legacy",
      verified_at: null,
      approved_by: null,
      reason: null,
    });
  } finally {
    db.close();
  }
});
it("provides a prominent security warning and paginates large role configurations", () => {
  const cards = verificationCards();
  expect(cards.map((c) => c.title)).toEqual([
    "Connect your Minecraft account",
    "Your account security",
  ]);
  expect(cards[1]?.color).toBe(0xfcd34d);
  for (const word of [
    "email address",
    "password",
    "authentication code",
    "recovery code",
    "server administrators",
  ])
    expect(cards[1]?.description).toContain(word);
  const roles = Array.from({ length: 200 }, (_, i) => ({
    slot: "stars:" + i,
    active: 1,
    role: "123456789012345678",
  }));
  for (let page = 1; page <= 17; page++) {
    const c = setupStatus(f.store.guild("guild"), roles, page);
    expect(c.footer?.text).toContain("Page " + page + " of 17");
    expect(c.fields.length).toBeLessThanOrEqual(25);
    expect(c.fields.every((field) => field.value.length <= 1024)).toBe(true);
    expect(JSON.stringify(c).length).toBeLessThan(6000);
  }
  expect(plain("<@123> @everyone **note**")).not.toMatch(/<@|@everyone/);
});
