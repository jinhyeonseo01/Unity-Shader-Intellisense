// A window with the fixture project and a folder outside any project (run.mjs):
// each is analyzed with its own packages, version and preview.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { UnityProject } from "@clerin/shader-language-server/protocol";
import { activateExtension, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, childrenOf, fieldOf, fileOf, openFiles, openShader, openSidebar, projectOf, SHADER_ID, sidebar, statusItems, statusOf, tabOf, waitForSidebar } from "./sidebar";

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
    assert.ok(await changePreview({ kind: "environment", projectRoot: loose().fsPath, set: { quality: "Mobile", platform: "vulkan-android" } }));
    await waitForSidebar((shown) => tabOf(shown, "environment").startsWith("Mobile"), "the preset is previewed");

    await openShader();
    const shown = await waitForSidebar((now) => fileOf(now) === "Sidebar.shader" && fieldOf(now, "platform") !== undefined, "the project's shader is shown");
    assert.ok(!(await statusItems()).context?.text.includes("Preview"));
    assert.notEqual(fieldOf(shown, "platform")!.value, "vulkan-android");
    assert.ok(await changePreview({ kind: "environment", projectRoot: workspaceFolder().uri.fsPath, set: { platform: "metal-macos" } }));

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

  const hovers = (uri: vscode.Uri, position: vscode.Position) => vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, position)
    .then((found) => found.flatMap(({ contents }) => contents.map((content) => typeof content === "string" ? content : content.value)).join("\n"));

  test("a file opened by itself is analyzed, and one that is not Unity's can be left to other extensions", async () => {
    await activateExtension();
    const file = vscode.Uri.joinPath(loose(), "..", "Alone", "Alone.hlsl");
    const text = "float4 Half(float4 color)\n{\n    float4 half_color = color * 0.5;\n    return half_color + dot(color, color);\n}\n";
    await writeText(file, text);
    await openSidebar();
    const { document } = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
    const dot = document.positionAt(text.indexOf("dot") + 1);
    await waitFor(() => hovers(file, dot), (found) => found.includes("dot"), "an intrinsic has a hover");
    await waitForSidebar((now) => fileOf(now) === "Alone.hlsl" && now.shader.html.includes("file outside a Unity project"), "the sidebar has the file");
    assert.match((await statusItems()).project!.text, /Unity 6000\.7\.0f1/);

    const formats = () => vscode.commands.executeCommand<vscode.TextEdit[] | undefined>("vscode.executeFormatDocumentProvider", file, { tabSize: 2, insertSpaces: true });
    const folds = () => vscode.commands.executeCommand<vscode.FoldingRange[]>("vscode.executeFoldingRangeProvider", file);
    assert.ok((await formats())?.length);
    const settings = vscode.workspace.getConfiguration("unityShader");
    await settings.update("onlyUnityFiles", true, vscode.ConfigurationTarget.Workspace);
    try {
      await waitFor(statusItems, ({ project }) => project?.text === "Not a Unity file", "the file is left alone");
      assert.equal(await hovers(file, dot), "");
      await waitFor(formats, (edits) => !edits?.length, "it is not formatted");
      // The project keeps its features, formatting too, beside such a file.
      const { document: own } = await openShader();
      await waitForSidebar((now) => fileOf(now) === "Sidebar.shader", "the project's shader is analyzed");
      assert.ok(await vscode.commands.executeCommand<vscode.TextEdit[] | undefined>("vscode.executeFormatDocumentProvider", own.uri, { tabSize: 2, insertSpaces: true }));
      // It becomes Unity's once it is saved with an include of Unity's.
      const editor = await vscode.window.showTextDocument(document);
      await editor.edit((edit) => edit.insert(new vscode.Position(0, 0), '#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"\n'));
      await document.save();
      await waitFor(() => hovers(file, dot.translate(1)), (found) => found.includes("dot"), "the saved file is Unity's");
      await waitFor(folds, (ranges) => ranges.length > 0, "it folds");
    } finally {
      await settings.update("onlyUnityFiles", undefined, vscode.ConfigurationTarget.Workspace);
    }
  });

  test("a file of a project that is not open is analyzed with it and names the project, until another shader is edited", async () => {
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
    assert.equal(fileOf(await sidebar()), "Far.hlsl");
    // The dashboard is no editor: the file stays the one it is about.
    await vscode.commands.executeCommand("unityShader.openDashboard", "home");
    const home = () => vscode.commands.executeCommand<{ html: string }>("unityShader.dashboard");
    await waitFor(home, ({ html }) => /Other Game · Unity 6000\.7\.3f1[^]*data-action="openFileProject"[^]*<h1/.test(html), "the home names the project");
    await openShader();
    await waitForSidebar((now) => fileOf(now) === "Sidebar.shader" && !now.shader.html.includes('class="elsewhere"'), "the project's own shader ends it");
  });
}
