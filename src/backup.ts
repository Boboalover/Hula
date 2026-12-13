import { backup, DatabaseSync } from "node:sqlite";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  renameSync,
  unlinkSync,
  openSync,
  closeSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

export function integrity(db: DatabaseSync) {
  if (
    db.prepare("PRAGMA integrity_check(1)").get()?.integrity_check !== "ok" ||
    db.prepare("PRAGMA foreign_key_check").get() ||
    !db
      .prepare(
        "SELECT 1 FROM sqlite_schema WHERE name='accounts' AND type='table'",
      )
      .get()
  )
    throw new Error("Hula database verification failed");
}
function protect(dir: string) {
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 });
  if (!lstatSync(dir).isDirectory()) throw new Error("Unsafe backup folder");
  if (process.platform === "win32") {
    const sid = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], {
      encoding: "utf8",
    }).match(/S-1-[\d-]+/)?.[0];
    if (!sid) throw new Error("Cannot secure backup directory");
    execFileSync(
      "icacls.exe",
      [dir, "/inheritance:r", "/grant:r", "*" + sid + ":(OI)(CI)F"],
      { stdio: "pipe" },
    );
  } else chmodSync(dir, 0o700);
}
export async function saveBackup(
  path: string,
  kind: "manual" | "periodic" | "update" = "manual",
  keep = 7,
) {
  if (!Number.isInteger(keep) || keep < 1 || !lstatSync(path).isFile())
    throw new Error("Check database and retention settings");
  const dir = resolve(path) + ".backups";
  protect(dir);
  const name =
    kind +
    "-" +
    new Date().toISOString().replaceAll(":", "-") +
    "-" +
    randomUUID() +
    ".sqlite";
  const target = join(dir, name),
    temp = target + ".partial";
  const source = new DatabaseSync(path, { readOnly: true });
  try {
    closeSync(openSync(temp, "wx", 0o600));
    await backup(source, temp);
    const check = new DatabaseSync(temp);
    try {
      check.exec("PRAGMA journal_mode=DELETE");
      integrity(check);
    } finally {
      check.close();
    }
    renameSync(temp, target);
  } finally {
    source.close();
    if (existsSync(temp)) unlinkSync(temp);
  }
  if (kind === "periodic") {
    const old = readdirSync(dir)
      .filter((n) =>
        /^periodic-\d{4}-\d\d-\d\dT[\d.-]+Z-[a-f0-9-]{36}\.sqlite$/.test(n),
      )
      .sort()
      .reverse()
      .slice(keep);
    for (const file of old) unlinkSync(join(dir, file));
  }
  return target;
}
