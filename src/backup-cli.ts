import { saveBackup, integrity } from "./backup.js";
import { Store } from "./database.js";
import { copyFileSync, constants, unlinkSync } from "node:fs";
import { basename } from "node:path";
import { log } from "./common.js";
const update = process.argv[2] === "--update";
try {
  const path = process.env.DATABASE_PATH || "data/hula.sqlite";
  const file = await saveBackup(path, update ? "update" : "manual");
  log("backup_validated", "info", { file: basename(file) });
  if (update) {
    const rehearsal = file + ".rehearsal";
    copyFileSync(file, rehearsal, constants.COPYFILE_EXCL);
    const db = new Store(rehearsal);
    try {
      integrity(db.db);
    } finally {
      db.db.close();
    }

    unlinkSync(rehearsal);
    log("migration_rehearsal_passed");
  }
} catch {
  log(
    "backup_or_rehearsal_failed_check_path_permissions_and_integrity",
    "error",
  );
  process.exitCode = 1;
}
