// Full verification in one command (`pnpm verify`): every check once, in an
// order where nothing is built or checked twice.
//
//   1. ensure-index           builds Index v6 only if its inputs changed; the
//                             next steps read it
//   2. test:core              analysis-core unit and golden tests
//   3. check:index            determinism (current index vs one new build),
//                             file count, duplicate ids, golden lookups
//   4. check:file-view --profiles
//                             index vs runtime analysis, default profile and
//                             every single-keyword profile (includes the plain
//                             check:file-view)
//   5. check:runtime          viewer runtime fixtures
//   6. build                  site build; its prebuild finds the index current
//   7. check:site             astro check, SEO/indexability, IDE layout,
//                             Cloudflare Pages limits (reads dist/)
//
// The heavy steps (1, 3, 4) spread their analyses over CPU cores
// (tools/_lib/parallel-tasks.mjs, `TASK_THREADS`).

import { nodeCheck, pnpmScript, runCommandSuite } from "./_lib/run-command-suite.mjs";
import { resolveRepoRootFromTool } from "./_lib/tool-paths.mjs";

runCommandSuite({
  repoRoot: resolveRepoRootFromTool(import.meta.url),
  suiteName: "verify",
  commands: [
    nodeCheck("tools/ensure-index.mjs"),
    pnpmScript("test:core"),
    pnpmScript("check:index"),
    pnpmScript("check:file-view", "--profiles"),
    pnpmScript("check:runtime"),
    pnpmScript("build"),
    pnpmScript("check:site"),
  ],
});
