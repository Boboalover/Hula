import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fixture } from "./fixtures.js";
import { slotName } from "../src/discord/setup.js";
import { setupStatus } from "../src/discord/design.js";
let f: ReturnType<typeof fixture>;
beforeEach(() => {
  f = fixture();
  f.store.db
    .prepare("INSERT INTO mappings VALUES (?,?,?,1)")
    .run("guild", slotName("unverified"), "welcome");
  f.m.roleIds.add("welcome");
});
afterEach(() => f.store.db.close());
it("keeps the welcome role when the activation transaction fails", async () => {
  f.store.db.exec(
    "CREATE TRIGGER fail_activation BEFORE UPDATE ON accounts BEGIN SELECT RAISE(ABORT,'write failure'); END",
  );
  await expect(f.accounts.verify(f.m, "BridgeFern")).rejects.toThrow(
    "incomplete",
  );
  expect(f.m.roleIds.has("welcome")).toBe(true);
});
it.each([undefined, { administrator: "456" }])(
  "switches welcome and verified roles for %j and restores on unlink",
  async (approval) => {
    const { accounts, m } = f;
    await accounts.verify(m, "BridgeFern", approval);
    expect(m.roleIds.has("welcome")).toBe(false);
    expect(m.roleIds.has("verified-role")).toBe(true);
    m.roleIds.add("welcome");
    await accounts.refresh(m);
    expect(m.roleIds.has("welcome")).toBe(false);
    await accounts.unlink(m);
    expect(m.roleIds).toEqual(new Set(["friends", "welcome"]));
  },
);
it("preserves Unverified on rejected association and interrupted role assignment", async () => {
  f.m.username = "different";
  await expect(f.accounts.verify(f.m, "BridgeFern")).rejects.toThrow("differs");
  expect(f.m.roleIds.has("welcome")).toBe(true);
  const add = f.m.add;
  f.m.add = async (id) => {
    if (id === "verified-role") throw new Error("denied");
    await add.call(f.m, id);
  };
  await expect(
    f.accounts.verify(f.m, "BridgeFern", { administrator: "456" }),
  ).rejects.toThrow("incomplete");
  expect(f.m.roleIds.has("welcome")).toBe(true);
  f.m.add = add;
  await f.accounts.refresh(f.m, true);
  expect(f.m.roleIds.has("welcome")).toBe(false);
});
it("retains a retryable association when restoring Unverified fails", async () => {
  await f.accounts.verify(f.m, "BridgeFern");
  const add = f.m.add;
  f.m.add = vi.fn().mockRejectedValue(new Error("denied"));
  await expect(f.accounts.unlink(f.m)).rejects.toThrow();
  expect(f.store.account("guild", "123")?.state).toBe("unlinking");
  f.m.add = add;
  await f.accounts.unlink(f.m);
  expect(f.m.roleIds.has("welcome")).toBe(true);
});
it("groups the optional mapping with verification roles", () => {
  const status = setupStatus(
    f.store.guild("guild"),
    f.store.mappings("guild").filter((row) => row.slot.endsWith("verified")),
    1,
  );
  expect(
    status.fields.find((field) => field.name === "Verification roles")?.value,
  ).toContain("unverified · <@&welcome>");
});
