// A window with the fixture project and a folder outside any project (run.mjs):
// each is analyzed with its own packages, version and preview.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { UnityProject } from "@clerin/shader-language-server/protocol";
import { activateExtension, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, childrenOf, fieldOf, fileOf, openFiles, openShader, openSidebar, projectOf, SHADER_ID, statusItems, statusOf, tabOf, waitForSidebar } from "./sidebar";

if (process.env.UNITY_SHADER_E2E_WINDOW === "folders") {
  const loose = () => vscode.workspace.workspaceFolders![1].uri;
  const openLoose = async () => {
    await openSidebar();
    return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.joinPath(loose(), "Tint.shader")), { selection: new vscode.Range(7, 0, 7, 0) });
  };
  const problems = (uri: vscode.Uri) => vscode.languages.getDiagnostics(uri).filter(({ source }) => source === "unity-shader").map(({ severity }) => severity);

  test("a folder outside a project uses an installed editor's packages and a preset", async () => {
    await activateExtension();
    const { document } = await openLoose();
    const shown = await waitForSidebar((now) => statusOf(now, "problems")?.label === "No problems found" && fieldOf(now, "platform") !== undefined, "the loose shader is analyzed");
    assert.match(projectOf(shown, loose().fsPath), /Unity 6000\.7\.0f1 · URP 17\.7\.0/);
    assert.equal(tabOf(shown, "environment"), "PC");
    assert.ok(shown.shader.html.includes("Quality level: PC, a preset of URP&#39;s templates"));
    assert.equal(statusOf(shown, "variants"), undefined);
    const [definition] = await vscode.commands.executeCommand<vscode.Location[]>("vscode.executeDefinitionProvider",
      document.uri, document.positionAt(document.getText().indexOf("FromUrp") + 1));
    assert.ok(definition.uri.path.endsWith("/ShaderLibrary/Core.hlsl"));
  });

  test("the file tree lists the project without an index, and names the folder only", async () => {
    await activateExtension();
    await openFiles();
    const { files } = await waitForSidebar((shown) => childrenOf(shown, "basic", "Packages") !== undefined, "the project is listed");
    assert.deepEqual(files.nodes.map(({ label, description, children }) => [label, description, children!.length > 0]),
      [["basic", undefined, true], ["loose", "folder outside a Unity project", false]]);
  });

  test("its version and preview do not reach the project in the same window", async () => {
    const projects = () => vscode.commands.executeCommand<UnityProject[]>("unityShader.projects");
    const [before] = await projects();
    assert.ok(await changePreview({ kind: "environment", projectRoot: loose().fsPath, shader: null, set: { quality: "Mobile", platform: "vulkan-android" } }));
    await waitForSidebar((shown) => tabOf(shown, "environment").startsWith("Mobile"), "the preset is previewed");

    await openShader();
    const shown = await waitForSidebar((now) => fileOf(now) === "Sidebar.shader" && fieldOf(now, "platform") !== undefined, "the project's shader is shown");
    assert.ok(!(await statusItems()).context?.text.includes("Preview"));
    assert.notEqual(fieldOf(shown, "platform")!.value, "vulkan-android");
    assert.ok(await changePreview({ kind: "environment", projectRoot: workspaceFolder().uri.fsPath, shader: SHADER_ID, set: { platform: "metal-macos" } }));

    // The choice is a setting of the folder.
    await vscode.workspace.getConfiguration("unityShader", loose()).update("standalone.unityVersion", "none", vscode.ConfigurationTarget.WorkspaceFolder);
    const [project, folder] = await waitFor(projects, ([, second]) => second?.standalone?.unityVersion === "none", "the folder has no version");
    assert.deepEqual(project, before);
    assert.equal(folder.packages, null);
    const { document } = await openLoose();
    const alone = await waitForSidebar((now) => projectOf(now, loose().fsPath).includes("without Unity's packages")
      && fieldOf(now, "platform")?.value === "vulkan-android", "the folder is analyzed without packages, with its own preview");
    assert.match(projectOf(alone, loose().fsPath), /analyzed alone/);
    const found = await waitFor(async () => problems(document.uri), (severities) => severities.length > 0, "the include that is not found is told");
    assert.deepEqual(found, [vscode.DiagnosticSeverity.Information]);
  });

  test("a file of a project that is not open names the project, until another shader is edited", async () => {
    await activateExtension();
    const other = vscode.Uri.joinPath(loose(), "..", "Other Game");
    const file = vscode.Uri.joinPath(other, "Assets", "Far.hlsl");
    await writeText(vscode.Uri.joinPath(other, "ProjectSettings", "ProjectVersion.txt"), "m_EditorVersion: 6000.7.3f1\n");
    await writeText(vscode.Uri.joinPath(other, "Packages", "manifest.json"), "{}");
    await writeText(file, "float far;\n");
    await openSidebar();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
    const { shader } = await waitForSidebar((now) => now.shader.html.includes('class="elsewhere"'), "the sidebar names the project");
    assert.match(shader.html, /Far\.hlsl is in a Unity project that is not open in this window[^]*Other Game · Unity 6000\.7\.3f1[^]*data-action="openFileProject"/);
    assert.equal((await statusItems()).project?.text, "Not open here: Other Game");
    // The dashboard is no editor: the file stays the one it is about.
    await vscode.commands.executeCommand("unityShader.openDashboard", "home");
    const home = () => vscode.commands.executeCommand<{ html: string }>("unityShader.dashboard");
    await waitFor(home, ({ html }) => /Other Game · Unity 6000\.7\.3f1[^]*data-action="openFileProject"[^]*<h1/.test(html), "the home names the project");
    await openShader();
    await waitForSidebar((now) => fileOf(now) === "Sidebar.shader" && !now.shader.html.includes('class="elsewhere"'), "the project's own shader ends it");
  });
}
