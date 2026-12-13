// Run from the stopped host checkout. The first v2 upgrade can run this file from TEMP.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  renameSync,
  rmSync,
  lstatSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { platform } from "node:process";
import process from "node:process";

const root = resolve(".");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const run = (cwd, program, args) =>
  execFileSync(program, args, { cwd, stdio: "inherit" });
try {
  if (
    git("branch", "--show-current") !== "main" ||
    git("status", "--porcelain", "--untracked-files=no")
  )
    throw new Error();
  git("fetch", "origin", "main");
  const target = git("rev-parse", "FETCH_HEAD"),
    current = git("rev-parse", "HEAD");
  git("merge-base", "--is-ancestor", current, target);
  if (
    git(
      "ls-tree",
      "-r",
      "--name-only",
      target,
      ".env",
      "data",
      "node_modules",
      "dist",
    )
  )
    throw new Error();
  process.stdout.write(
    "Preparing " + target + " · previous revision " + current + "\n",
  );
  const stage = mkdtempSync(join(root, ".hula-stage-"));
  try {
    const archive = join(stage, "release.tar");
    git("archive", "--format=tar", "--output=" + archive, target);
    run(stage, "tar", ["-xf", archive]);
    for (const task of ["ci --include=dev", "run build"]) {
      if (platform === "win32")
        run(stage, "cmd.exe", ["/d", "/c", "npm.cmd " + task]);
      else run(stage, "npm", task.split(" "));
    }
    run(root, process.execPath, [
      "--env-file-if-exists=.env",
      join(stage, "dist", "backup-cli.js"),
      "--update",
    ]);
    const previous = mkdtempSync(join(root, ".hula-previous-"));
    const moved = [];
    try {
      for (const name of ["dist", "node_modules"]) {
        const dest = join(root, name);
        if (existsSync(dest)) {
          if (!lstatSync(dest).isDirectory()) throw new Error();
          renameSync(dest, join(previous, name));
          moved.push([join(previous, name), dest]);
        }
        renameSync(join(stage, name), dest);
        moved.push([dest, join(stage, name)]);
      }
      git(
        "merge",
        "--ff-only",
        "--no-autostash",
        "--no-overwrite-ignore",
        target,
      );
    } catch (e) {
      for (const [from, to] of moved.reverse()) renameSync(from, to);
      throw e;
    }
    process.stdout.write(
      "Release installed. Previous build retained at " + previous + "\n",
    );
  } finally {
    rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  }
} catch {
  process.stderr.write(
    "Update stopped. Check main, tracked changes, build, database and backup permissions. Inspect git status before starting.\n",
  );
  process.exitCode = 1;
}
