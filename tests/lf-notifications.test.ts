import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChatInputCommandInteraction } from "discord.js";
import { fixture } from "./fixtures.js";
import { publish } from "../src/modules/matchmaking.js";
import { setup } from "../src/discord/setup.js";

let f: ReturnType<typeof fixture>;
beforeEach(async () => {
  f = fixture();
  await f.accounts.verify(f.m, "BridgeFern");
  f.store.db
    .prepare("UPDATE guilds SET notify_role='general' WHERE guild='guild'")
    .run();
  f.api.player.mockClear();
  f.api.tags.mockClear();
  f.api.resolve.mockClear();
});
afterEach(() => f.store.db.close());
const map = (metric: string, minimum: number, role: string | null) => {
  const i = {
    guild: { id: "guild" },
    options: {
      getSubcommand: () => "notifications",
      getString: () => metric,
      getNumber: () => minimum,
      getRole: () =>
        role ? { id: role, mentionable: true, managed: false } : null,
    },
  };
  return setup(i as unknown as ChatInputCommandInteraction<"cached">, f.store);
};
it.each([
  [{}, ["general"]],
  [{ stars: 200 }, ["stars-opt-in"]],
  [{ fkdr: 2.5 }, ["fkdr-opt-in"]],
  [{ fkdr: 0 }, ["zero"]],
  [{ stars: 201 }, []],
  [{ stars: 200, fkdr: 2.5 }, []],
])("routes the LF requirements %j to exactly %j", async (filters, roles) => {
  await map("stars", 200, "stars-opt-in");
  await map("fkdr", 2.5, "fkdr-opt-in");
  await map("fkdr", 0, "zero");
  const send = vi.fn().mockResolvedValue(undefined);
  await publish(
    f.store,
    "guild",
    "123",
    { mode: "4s", ...filters, message: "@everyone <@&injected>" },
    false,
    () => true,
    send,
  );
  const post = send.mock.calls[0]?.[0];
  expect(post.allowedMentions).toEqual({ parse: [], roles });
  expect(post.content).toBe(roles.length ? "<@&" + roles[0] + ">" : undefined);
  expect(f.api.player).not.toHaveBeenCalled();
  expect(f.api.tags).not.toHaveBeenCalled();
  expect(f.api.resolve).not.toHaveBeenCalled();
});
it("handles an unavailable role without falling back to the general audience", async () => {
  await map("stars", 200, "old-role");
  const send = vi.fn().mockResolvedValue(undefined);
  await publish(
    f.store,
    "guild",
    "123",
    { mode: "4s", stars: 200 },
    false,
    (id) => id === "general",
    send,
  );
  expect(send.mock.calls[0]?.[0].allowedMentions.roles).toEqual([]);
});
it("supports replacing and retiring a rule; rejects everyone and conflicting purposes", async () => {
  await map("stars", 200, "old-role");
  await map("stars", 200, "new-role");
  expect(f.store.notificationRules("guild")).toEqual([
    { metric: "stars", minimum: 200, role: "new-role" },
  ]);
  for (const role of ["guild", "general", "new-role", "verified-role"])
    await expect(map("fkdr", 3, role)).rejects.toThrow();
  await expect(map("stars", 3.5, "fractional")).rejects.toThrow();
  await map("stars", 200, null);
  expect(f.store.notificationRules("guild")).toEqual([]);
});
