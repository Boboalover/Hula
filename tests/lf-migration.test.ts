import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("retires threshold mappings while preserving guild and member state", () => {
  const db = new DatabaseSync(":memory:");
  const migrate = (file: string) =>
    db.exec(
      readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"),
    );
  try {
    for (const file of [
      "001_initial.sql",
      "002_uuid_owner.sql",
      "003_lf_notifications.sql",
    ])
      migrate(file);
    db.exec(`INSERT INTO guilds(guild,lf_channel,notify_role) VALUES ('g','lf','bedwars');
      INSERT INTO accounts VALUES ('g','u','uuid','Player','active');
      INSERT INTO notification_preferences VALUES ('g','u','bedwars');
      INSERT INTO cooldowns VALUES ('g','u','lf',1800000);
      INSERT INTO lf_notifications VALUES ('g','stars',200,'old');`);
    const snapshot = () =>
      ["guilds", "accounts", "notification_preferences", "cooldowns"].map(
        (table) => db.prepare("SELECT * FROM " + table).all(),
      );
    const before = snapshot();
    migrate("004_retire_lf_notifications.sql");
    expect(snapshot()).toEqual(before);
    expect(
      db
        .prepare("SELECT name FROM sqlite_master WHERE name='lf_notifications'")
        .get(),
    ).toBeUndefined();
  } finally {
    db.close();
  }
});
