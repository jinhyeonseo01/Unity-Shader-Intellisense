// Full verification in one command (`pnpm verify`): every check once, in an
// order where nothing is built or checked twice.
//
//   1. ensure-index           builds Index v6 only if its inputs changed; the
//                             next steps read it
//   2. test:core              engine unit and golden tests (libs/engine/tests)
//   3. test:site              site state tests (apps/site/tests)
//   4. check:index            determinism (current index vs one new build),
//                             file count, duplicate ids, golden lookups
//   5. check:file-view --profiles
//                             index vs runtime analysis, default profile and
//                             every single-keyword profile (includes the plain
//                             check:file-view)
//   6. check:runtime          viewer runtime fixtures
//   7. build                  site build; its prebuild finds the index current
//   8. check:site             astro check, SEO/indexability, IDE layout,
//                             Cloudflare Pages limits (reads dist/)
//   9. test:cli               the command for AI tools and what it says to common
//                             mistakes (apps/cli/tests)
//  10. build:cli              bundles it into the plugin
//  11. verify:vscode          VS Code extension: bundle, VSIX, e2e tests in
//                             VS Code (tools/verify-vscode.mjs)
//
// The heavy steps (1, 4, 5) spread their analyses over CPU cores
// (tools/_lib/parallel-tasks.mjs, `TASK_THREADS`).

import { nodeCheck, pnpmScript, runCommandSuite } from "./_lib/run-command-suite.mjs";
import { resolveRepoRootFromTool } from "./_lib/tool-paths.mjs";

runCommandSuite({
  repoRoot: resolveRepoRootFromTool(import.meta.url),
  suiteName: "verify",
  commands: [
    nodeCheck("tools/ensure-index.mjs"),
    pnpmScript("test:core"),
    pnpmScript("test:site"),
    pnpmScript("check:index"),
    pnpmScript("check:file-view", "--profiles"),
    pnpmScript("check:runtime"),
    pnpmScript("build"),
    pnpmScript("check:site"),
    pnpmScript("test:cli"),
    pnpmScript("build:cli"),
    pnpmScript("verify:vscode"),
  ],
});
