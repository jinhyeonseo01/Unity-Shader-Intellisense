#!/usr/bin/env node
// Asks Unity whether it compiles each file of apps/cli/tests/mistakes/cases.mjs,
// so that what the tests of the command line expect is true.
//
//   pnpm oracle:mistakes --unity "<path to Unity.exe>"   (or UNITY_EXE)
//
// Exits with 1 when a case says something else than Unity. Run it after a Unity
// update (docs/guides/UNITY_PACKAGE_UPDATE.md) and after changing a case.

import fs from "node:fs";
import path from "node:path";
import { MISTAKES } from "../../apps/cli/tests/mistakes/cases.mjs";
import { runInOracleProject, unityExecutable } from "../_lib/unity-editor.mjs";

const cases = Object.entries(MISTAKES).filter(([, { compiles }]) => compiles !== null);
// TemplateCompile compiles every pass, without a keyword and with each one.
const report = runInOracleProject("oracle:mistakes", unityExecutable("oracle:mistakes"), {
  folder: "TemplateCheck",
  method: "TemplateCompile.Run",
  report: "template-compile",
  // Without a graphics device Unity compiles no kernel.
  options: ["-force-d3d12"],
  write(folder) {
    for (const [name, { text }] of cases) fs.writeFileSync(path.join(folder, name), text);
    return `${cases.length} files written`;
  },
});
const said = [...report.failures.map(({ shader, messages }) => [shader, messages]), ...report.importErrors.map((error) => error.split(/: (.*)/s, 2))];
let wrong = 0;
for (const [name, { compiles, misses, says, variants = [] }] of cases) {
  const messages = said.filter(([file]) => path.posix.basename(file) === name).map(([, message]) => message);
  const told = [...says, ...variants].some(([severity]) => severity !== "info");
  const problem = compiles !== (messages.length === 0) ? `Unity ${messages.length ? "refuses" : "compiles"} it`
    : !compiles && !told && !misses ? "it names no problem, nor what is missed" : compiles && told ? "it expects a problem in what Unity compiles" : null;
  if (problem) wrong++;
  console.log(`${problem ? "WRONG" : "ok   "} ${name}${problem ? `: ${problem}` : ""}${messages.length ? `\n        ${messages[0].split("\n")[0]}` : ""}`);
}
console.log(`[oracle:mistakes] Unity ${report.unityVersion}: ${cases.length} cases, ${wrong} wrong`);
process.exit(wrong ? 1 : 0);
