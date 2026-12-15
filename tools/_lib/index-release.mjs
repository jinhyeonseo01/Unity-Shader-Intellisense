// The released copy of Index v6, committed to git for the Cloudflare Pages
// build. Generating the index takes minutes and several GB, so
// it happens on a developer machine: `pnpm release:index` copies the current
// index here, and the Pages build only restores it. A release built from other
// inputs than the checkout's is refused, never regenerated there.
//
//   release/index-v6/stamp.json    fingerprint of the inputs it was built from
//   release/index-v6/current.json  as in apps/site/public/generated/v6
//   release/index-v6/data/         the folder current.json names (kept under one
//                                  name, so a new release diffs as changed files)
//
// Not part of INDEX_INPUTS: changing how a release is made or restored does not
// change the index.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  INDEX_INPUTS, INDEX_ROOT, currentIndexDir, ensureIndex, indexFingerprint, listFiles, repoRoot, writeIndexStamp,
} from "./index-build.mjs";

export const RELEASE_DIR = path.join(repoRoot, "release", "index-v6");

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

/**
 * Input files a fresh checkout would not have under the same path: untracked,
 * ignored, or renamed only in letter case (git on Windows does not notice that,
 * and the fingerprint covers paths).
 */
function filesUnknownToGit() {
  const listed = execFileSync("git", ["ls-files", "-z", "--", ...INDEX_INPUTS], { cwd: repoRoot, encoding: "utf8", maxBuffer: 1 << 26 });
  const tracked = new Set(listed.split("\0"));
  return INDEX_INPUTS.flatMap((input) => listFiles(path.join(repoRoot, input)))
    .map((file) => path.relative(repoRoot, file).split(path.sep).join("/"))
    .filter((file) => !tracked.has(file));
}

/** Copies the current index (building it first when stale) into RELEASE_DIR. */
export function releaseIndex() {
  const unknown = filesUnknownToGit();
  if (unknown.length > 0) {
    throw new Error(`git does not have these index inputs under this path (add them, or fix the letter case), so the Pages build would not match:\n  ${unknown.join("\n  ")}`);
  }
  ensureIndex();
  const fingerprint = indexFingerprint();
  fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
  fs.cpSync(currentIndexDir(), path.join(RELEASE_DIR, "data"), { recursive: true });
  fs.copyFileSync(path.join(INDEX_ROOT, "current.json"), path.join(RELEASE_DIR, "current.json"));
  fs.writeFileSync(path.join(RELEASE_DIR, "stamp.json"), `${JSON.stringify({ fingerprint }, null, 2)}\n`);
  return fingerprint;
}

/** Puts the released index where the site build reads it. Throws when it is missing or stale. */
export function restoreReleasedIndex() {
  const fingerprint = indexFingerprint();
  const released = readJson(path.join(RELEASE_DIR, "stamp.json"))?.fingerprint ?? null;
  const root = readJson(path.join(RELEASE_DIR, "current.json"))?.root ?? null;
  if (released !== fingerprint || !root) {
    const state = released ? `was built from other inputs (${released.slice(0, 12)}, checkout ${fingerprint.slice(0, 12)})` : "is missing";
    throw new Error(`the released index ${state}. Run \`pnpm release:index\`, commit release/index-v6 and push again.`);
  }
  fs.rmSync(INDEX_ROOT, { recursive: true, force: true });
  fs.cpSync(path.join(RELEASE_DIR, "data"), path.join(INDEX_ROOT, root), { recursive: true });
  fs.copyFileSync(path.join(RELEASE_DIR, "current.json"), path.join(INDEX_ROOT, "current.json"));
  writeIndexStamp(fingerprint);
  return fingerprint;
}
