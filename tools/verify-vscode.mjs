// Builds and checks the VS Code extension (`pnpm verify:vscode`; also the last
// step of `pnpm verify`):
//
//   1. build     bundles the extension, the language server and the e2e tests
//                (apps/vscode/scripts/build.mjs)
//   2. package   checks the VSIX file list and packs it (scripts/package.mjs)
//   3. e2e       installs the VSIX in the oldest VS Code the extension supports
//                and runs the tests there (tests/e2e/run.mjs); the first run
//                downloads that VS Code into apps/vscode/.vscode-test/

import { nodeCheck, runCommandSuite } from "./_lib/run-command-suite.mjs";
import { resolveRepoRootFromTool } from "./_lib/tool-paths.mjs";

runCommandSuite({
  repoRoot: resolveRepoRootFromTool(import.meta.url),
  suiteName: "verify:vscode",
  commands: [
    nodeCheck("apps/vscode/scripts/build.mjs"),
    nodeCheck("apps/vscode/scripts/package.mjs"),
    nodeCheck("apps/vscode/tests/e2e/run.mjs"),
  ],
});
