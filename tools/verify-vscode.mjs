// Builds and checks the VS Code extension (`pnpm verify:vscode`; also the last
// step of `pnpm verify`):
//
//   1. test:server  the language server's unit tests (libs/language-server/tests)
//   2. build        bundles the extension, the language server and the e2e tests,
//                   and writes the grammars (apps/vscode/scripts/build.mjs)
//   3. grammars     tokenizes a sample and every shader of Packages/ and the
//                   fixtures with the grammars (scripts/check-grammars.mjs)
//   4. package      checks the VSIX file list and packs it (scripts/package.mjs)
//   5. e2e          installs the VSIX in the oldest VS Code the extension supports
//                   and runs the tests there (tests/e2e/run.mjs); the first run
//                   downloads that VS Code into apps/vscode/.vscode-test/
//
// With names of e2e test files (`pnpm verify:vscode dashboard symbols`) it only
// builds, packs and runs those: a quick check while a change is being made.

import { nodeCheck, pnpmScript, runCommandSuite } from "./_lib/run-command-suite.mjs";
import { resolveRepoRootFromTool } from "./_lib/tool-paths.mjs";

const e2eFiles = process.argv.slice(2);
const all = e2eFiles.length === 0;

runCommandSuite({
  repoRoot: resolveRepoRootFromTool(import.meta.url),
  suiteName: "verify:vscode",
  commands: [
    ...(all ? [pnpmScript("test:server")] : []),
    nodeCheck("apps/vscode/scripts/build.mjs"),
    ...(all ? [nodeCheck("apps/vscode/scripts/check-grammars.mjs")] : []),
    nodeCheck("apps/vscode/scripts/package.mjs"),
    nodeCheck("apps/vscode/tests/e2e/run.mjs", ...e2eFiles),
  ],
});
