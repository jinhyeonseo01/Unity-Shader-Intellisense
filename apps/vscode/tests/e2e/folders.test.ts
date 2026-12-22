// A window with the fixture project and a folder outside any project (run.mjs):
// each is analyzed with its own packages, version and preview.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { UnityProject } from "@clerin/shader-language-server/protocol";
import { activateExtension, workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, nodeOf, openShader, SHADER_ID, waitForSidebar } from "./sidebar";

if (process.env.UNITY_SHADER_E2E_WINDOW === "folders") {
  const loose = () => vscode.workspace.workspaceFolders![1].uri;
  const openLoose = async () => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.joinPath(loose(), "Tint.shader")), { selection: new vscode.Range(7, 0, 7, 0) });
  const folderNode = () => `project:${loose().fsPath}`;
  const problems = (uri: vscode.Uri) => vscode.languages.getDiagnostics(uri).filter(({ source }) => source === "unity-shader").map(({ severity }) => severity);

  test("a folder outside a project uses an installed editor's packages and a preset", async () => {
    await activateExtension();
    const { document } = await openLoose();
    const { context } = await waitForSidebar((shown) => nodeOf(shown.context, "shader:problems")?.label === "No problems found", "the loose shader is analyzed");
    assert.equal(nodeOf(context, `${folderNode()}:version`)?.label, "Unity 6000.7.0f1 · URP 17.7.0");
    assert.deepEqual([nodeOf(context, "shader:quality")?.label, nodeOf(context, "shader:quality")?.description], ["PC", "Quality level, a preset of URP's templates"]);
    assert.equal(nodeOf(context, "shader:variants"), undefined);
    const [definition] = await vscode.commands.executeCommand<vscode.Location[]>("vscode.executeDefinitionProvider",
      document.uri, document.positionAt(document.getText().indexOf("FromUrp") + 1));
    assert.ok(definition.uri.path.endsWith("/ShaderLibrary/Core.hlsl"));
  });

  test("its version and preview do not reach the project in the same window", async () => {
    const projects = () => vscode.commands.executeCommand<UnityProject[]>("unityShader.projects");
    const [before] = await projects();
    assert.ok(await changePreview({ kind: "environment", projectRoot: loose().fsPath, shader: null, set: { quality: "Mobile", platform: "vulkan-android" } }));
    await waitForSidebar(({ context }) => nodeOf(context, "shader:quality")?.label === "Mobile", "the preset is previewed");

    await openShader();
    const { context } = await waitForSidebar((shown) => shown.context[0]?.label === "Sidebar.shader", "the project's shader is shown");
    assert.equal(nodeOf(context, "shader:preview"), undefined);
    assert.notEqual(nodeOf(context, "shader:platform")?.label, "vulkan-android");
    assert.ok(await changePreview({ kind: "environment", projectRoot: workspaceFolder().uri.fsPath, shader: SHADER_ID, set: { platform: "metal-macos" } }));

    // The choice is a setting of the folder.
    await vscode.workspace.getConfiguration("unityShader", loose()).update("standalone.unityVersion", "none", vscode.ConfigurationTarget.WorkspaceFolder);
    const [project, folder] = await waitFor(projects, ([, second]) => second?.standalone?.unityVersion === "none", "the folder has no version");
    assert.deepEqual(project, before);
    assert.equal(folder.packages, null);
    const { document } = await openLoose();
    const alone = await waitForSidebar((shown) => nodeOf(shown.context, `${folderNode()}:version`)?.label === "without Unity's packages"
      && nodeOf(shown.context, "shader:platform")?.label === "vulkan-android", "the folder is analyzed without packages, with its own preview");
    assert.match(nodeOf(alone.context, `${folderNode()}:warning0`)?.label ?? "", /analyzed alone/);
    const found = await waitFor(async () => problems(document.uri), (severities) => severities.length > 0, "the include that is not found is told");
    assert.deepEqual(found, [vscode.DiagnosticSeverity.Information]);
  });
}
