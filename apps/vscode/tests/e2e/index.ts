// The module VS Code loads in the instance run.mjs starts (extensionTestsPath)
// and calls run() on. Each test file registers its tests when imported.
import { runRegisteredTests } from "./harness";

/** In the order they run. */
const FILES: Record<string, () => Promise<unknown>> = {
  "index-status": () => import("./index-status.test"),
  "project-rename": () => import("./project-rename.test"),
  "shader-names": () => import("./shader-names.test"),
  projects: () => import("./projects.test"),
  "project-files": () => import("./project-files.test"),
  "language-features": () => import("./language-features.test"),
  diagnostics: () => import("./diagnostics.test"),
  "status-items": () => import("./status-items.test"),
  grammar: () => import("./grammar.test"),
  sidebar: () => import("./sidebar.test"),
  dashboard: () => import("./dashboard.test"),
  "include-graph": () => import("./include-graph.test"),
  symbols: () => import("./symbols.test"),
  "new-shader": () => import("./new-shader.test"),
  "files-view": () => import("./files-view.test"),
  "editor-keywords": () => import("./editor-keywords.test"),
  conditions: () => import("./conditions.test"),
  preprocessed: () => import("./preprocessed.test"),
  formatting: () => import("./formatting.test"),
  "editor-hints": () => import("./editor-hints.test"),
  "variant-checks": () => import("./variant-checks.test"),
  unity: () => import("./unity.test"),
};

/** All of them, or those that run.mjs was given. */
export async function run(): Promise<void> {
  const chosen = process.env.UNITY_SHADER_E2E_FILES?.split(",");
  for (const [name, register] of Object.entries(FILES)) if (!chosen || chosen.includes(name)) await register();
  await runRegisteredTests();
}
