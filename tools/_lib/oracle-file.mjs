// The files that keep what Unity answered, which the engine's tests read.

import fs from "node:fs";

/** What a compiler said first, without where it was, which changes with the cases before it. */
export const firstMessage = ([message = ""]) => message.replace(/ at kernel K$/, "").replace(/'Assets[^']*?\(\d+,\d+\): /, "'").trim();

/** Writes the groups of answers with one answer on a line, so that a change shows as the lines of its cases. */
export function writeOracle(file, unityVersion, groups) {
  const rows = (values) => `{\n${Object.entries(values).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n")}\n  }`;
  fs.writeFileSync(file, `{\n  "unityVersion": ${JSON.stringify(unityVersion)},\n${Object.entries(groups).map(([group, values]) => `  "${group}": ${rows(values)}`).join(",\n")}\n}\n`);
}
