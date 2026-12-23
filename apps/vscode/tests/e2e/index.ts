// The module VS Code loads in the instance run.mjs starts (extensionTestsPath)
// and calls run() on. Each test file registers its tests when imported.
import { runRegisteredTests } from "./harness";
import "./index-status.test";
import "./project-rename.test";
import "./shader-names.test";
import "./document-sync.test";
import "./projects.test";
import "./project-files.test";
import "./language-features.test";
import "./diagnostics.test";
import "./status-items.test";
import "./grammar.test";
import "./sidebar.test";
import "./dashboard.test";
import "./include-graph.test";
import "./symbols.test";
import "./new-shader.test";
import "./files-view.test";
import "./editor-keywords.test";
import "./conditions.test";
import "./preprocessed.test";
import "./editor-hints.test";
import "./variant-checks.test";
import "./unity.test";

export function run(): Promise<void> {
  return runRegisteredTests();
}
