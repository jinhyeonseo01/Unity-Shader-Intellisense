// The files of a project that differ from the last commit, as git tells them.
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { isCheckedFile } from "@clerin/shader-language-server/offline";

const run = promisify(execFile);

/** The shader and C# files, without the deleted ones. Null where git does not know the folder. */
export async function changedFiles(root: string): Promise<{ file: string; writtenMs: number }[] | null> {
  const git = async (...args: string[]) => (await run("git", ["-C", root, ...args], { maxBuffer: 1 << 26, windowsHide: true })).stdout;
  let changed: string[];
  try {
    // `status` tells paths from the top of the repository, which can be above the project.
    const top = (await git("rev-parse", "--show-toplevel")).trim();
    const entries = (await git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--", ".")).split("\0").filter(Boolean);
    changed = entries.map((entry) => path.join(top, entry.slice(3)));
  } catch {
    return null;
  }
  return (await Promise.all(changed.filter(isCheckedFile).map(async (file) => {
    const found = await stat(file).catch(() => null);
    return found ? [{ file, writtenMs: found.mtimeMs }] : [];
  }))).flat();
}
