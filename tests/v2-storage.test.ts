import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  copyFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  ChannelType,
  DiscordAPIError,
  Client,
  MessagePayload,
  type ButtonInteraction,
} from "discord.js";
import { fixture } from "./fixtures.js";
import { saveBackup, integrity } from "../src/backup.js";
import { Store } from "../src/database.js";
import { Busy } from "../src/common.js";
import { publish } from "../src/modules/matchmaking.js";
import { listing, changeListing, editModal } from "../src/discord/listings.js";
import type { Session } from "../src/discord/account.js";
let dir: string, path: string, f: ReturnType<typeof fixture>, store: Store;
const edit = vi.fn(),
  lock = new Busy();
function change(
  revision = 0,
  close = false,
  user = "123",
  admin = false,
  mode = "4s",
) {
  const i = {
    guildId: "guild",
    channelId: "lf",
    user: { id: user },
    memberPermissions: { has: () => admin },
    member: { permissions: { has: () => admin } },
    channel: { type: ChannelType.GuildText, messages: { edit } },
    isModalSubmit: () => !close,
    fields: {
      getTextInputValue: (k: string) =>
        k === "mode" ? mode : k === "message" ? "<@&999> @here" : "",
    },
  };
  return changeListing(
    store,
    i as unknown as ButtonInteraction<"cached">,
    {
      role: "msg:" + revision,
      action: close ? "lf-close" : "lf-edit",
    } as Session,
    lock,
    false,
  );
}
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "hula-v2-"));
  path = join(dir, "test.sqlite");
  f = fixture(path);
  store = f.store;
  await f.accounts.verify(f.m, "BridgeFern");
  store.db.exec("UPDATE guilds SET notify_role='999',lf_channel='lf'");
  edit.mockReset();
  await publish(
    store,
    "guild",
    "123",
    { mode: "3s", stars: 200, fkdr: 5 },
    false,
    () => true,
    async (post) => {
      const body = MessagePayload.create(
        { client: new Client({ intents: [] }) } as never,
        post,
      ).resolveBody().body as {
        allowed_mentions: unknown;
        components: unknown;
      };
      expect(body?.allowed_mentions).toEqual({ parse: [], roles: ["999"] });
      expect(JSON.stringify(body?.components).match(/<@&999>/g)).toHaveLength(
        1,
      );
      return { id: "msg", channelId: "lf" };
    },
  );
});
afterEach(() => {
  if (store.db.isOpen) store.db.close();
  rmSync(dir, { recursive: true, force: true });
});
it("reopens a listing after restart, edits and closes silently with the original cooldown", async () => {
  const cooldown = () =>
    store.db.prepare("SELECT until FROM cooldowns WHERE command='lf'").get();
  const until = cooldown();
  store.db.close();
  store = new Store(path);
  await change();
  await change(1, true, "456", true);
  expect(edit).toHaveBeenCalledTimes(2);
  for (const [id, p] of edit.mock.calls) {
    expect(id).toBe("msg");
    expect(p.allowedMentions).toEqual({ parse: [], roles: [] });
    expect(JSON.stringify(p)).not.toMatch(/<@&999>|@here|Requirements/);
  }
  expect(JSON.stringify(edit.mock.calls[0])).toContain("4s");
  expect(JSON.stringify(edit.mock.calls[1])).toContain("Party found");
  expect(JSON.stringify(edit.mock.calls[1])).not.toContain("custom_id");
  expect(cooldown()).toEqual(until);
  expect(
    store.db.prepare("SELECT closed,input FROM listings").get(),
  ).toMatchObject({ closed: 1, input: null });
  await expect(change(2)).rejects.toThrow("closed");
  expect(f.api.player).toHaveBeenCalledOnce();
  expect(f.api.tags).toHaveBeenCalledOnce();
});
it("validates author and channel on opening a listing", () => {
  const i = {
    guildId: "guild",
    channelId: "lf",
    user: { id: "456" },
    memberPermissions: { has: () => false },
  };
  expect(() => listing(store, i as never, "msg", 0)).toThrow("author");
  expect(() =>
    listing(store, { ...i, channelId: "off" } as never, "msg", 0),
  ).toThrow("changed");
  const modal = editModal(
    "key",
    { mode: "Doubles", fkdr: 0, message: "hi" },
    false,
  ).toJSON();
  expect(modal.components).toHaveLength(4);
});
it.each([true, false])(
  "denies unauthorized change even at submission · close %s",
  async (close) => {
    await expect(change(0, close, "456")).rejects.toThrow("author");
    expect(edit).not.toHaveBeenCalled();
  },
);
it("prevents stale and concurrent edits and validates mode", async () => {
  await expect(change(0, false, "123", false, "Other")).rejects.toThrow("mode");
  const r = await Promise.allSettled([change(), change()]);
  expect(r.map((x) => x.status)).toEqual(["fulfilled", "rejected"]);
  await expect(change()).rejects.toThrow("changed");
});
it("distinguishes permission errors and deleted messages", async () => {
  for (const code of [50013, 10008]) {
    edit.mockRejectedValueOnce(
      new DiscordAPIError(
        { message: "error", code },
        code,
        404,
        "PATCH",
        "https://discord.com/api/test",
        {},
      ),
    );
    await expect(change()).rejects.toThrow();
    expect(!!store.db.prepare("SELECT * FROM listings").get()).toBe(
      code === 50013,
    );
  }
});
it("backs up an open WAL store and independently restores associations, listing, cooldowns and mappings", async () => {
  const file = await saveBackup(path);
  const copy = join(dir, "restored.sqlite");
  copyFileSync(file, copy);
  const restored = new Store(copy);
  try {
    integrity(restored.db);
    for (const t of [
      "guilds",
      "accounts",
      "mappings",
      "listings",
      "cooldowns",
      "sync_status",
      "provider_pauses",
      "request_windows",
      "refresh_attempts",
      "migrations",
      "reputation",
    ])
      expect(restored.db.prepare("SELECT * FROM " + t).all()).toEqual(
        store.db.prepare("SELECT * FROM " + t).all(),
      );
    expect(restored.db.prepare("SELECT * FROM migrations").all()).toHaveLength(
      9,
    );
  } finally {
    restored.db.close();
  }
});
it("rotates only validated periodic files and rejects non-databases", async () => {
  await saveBackup(path);
  await saveBackup(path, "update");
  for (let n = 0; n < 3; n++) await saveBackup(path, "periodic", 2);
  expect(readdirSync(path + ".backups")).toHaveLength(4);
  const bad = join(dir, "bad.sqlite");
  writeFileSync(bad, "invalid");
  await expect(saveBackup(bad)).rejects.toThrow();
  await expect(saveBackup(join(dir, "missing.sqlite"))).rejects.toThrow();
});
