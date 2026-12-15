// Lines of the package sources on disk (`Packages/`) found by their text.
// Tests, checks and fixtures name the code they point at this way instead of a
// line number, so a Unity package update that only moves code keeps them
// working, and text that is gone fails by name.

import fs from "node:fs";
import path from "node:path";
import { PACKAGE_SOURCE_DIRS } from "../analysis-core/preprocess/include-resolver";

const cache = new Map<string, string[]>();

function packageLines(fileId: string): string[] {
  const known = cache.get(fileId);
  if (known) return known;
  const alias = Object.keys(PACKAGE_SOURCE_DIRS).find((a) => fileId.startsWith(`${a}/`));
  const abs = alias ? path.join(process.cwd(), PACKAGE_SOURCE_DIRS[alias]!, fileId.slice(alias.length + 1)) : "";
  if (!alias || !fs.existsSync(abs)) throw new Error(`not a package file: ${fileId}`);
  const lines = fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n").split("\n");
  cache.set(fileId, lines);
  return lines;
}

/** 1-based line of the `occurrence`-th line of a package file containing `needle`; throws when there is none. */
export function packageLineWith(fileId: string, needle: string | RegExp, occurrence = 1): number {
  const lines = packageLines(fileId);
  let seen = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const hit = typeof needle === "string" ? lines[index]!.includes(needle) : needle.test(lines[index]!);
    if (hit && (seen += 1) === occurrence) return index + 1;
  }
  throw new Error(`${fileId} has no line ${occurrence > 1 ? `#${occurrence} ` : ""}with ${String(needle)}`);
}
