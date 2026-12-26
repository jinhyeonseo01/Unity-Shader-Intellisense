// What the files of the Unity package make the editor show. The tests write
// them as Unity would, with this process as the running editor.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as vscode from "vscode";
import type { VariantReport } from "@clerin/shader-language-server/protocol";
import { projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, openShader, press, projectOf, ROCK, rowOf, SHADER_ID, setValue, sidebar, tabOf, waitForSidebar } from "./sidebar";

const root = () => workspaceFolder().uri.fsPath;
const stateFile = (name: string) => projectFile("Library", "ShaderIntelliSense", `${name}.json`);
const SESSION = { format: 2, session: "e2e" };
const EDITOR = { ...SESSION, bridge: "0.0.1", unity: "6000.7.1f1", process: process.pid, graphicsApi: 21, quality: 0, assets: [] };
const tell = (name: string, content: object) => writeText(stateFile(name), JSON.stringify(content));

async function setInstalled(installed: boolean): Promise<void> {
  const lockUri = projectFile("Packages", "packages-lock.json");
  const lock = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(lockUri)));
  if (installed) lock.dependencies["com.clerin.shader-intellisense"] = { version: "https://example.com/bridge.git", depth: 0, source: "git", dependencies: {}, hash: "0" };
  else delete lock.dependencies["com.clerin.shader-intellisense"];
  await writeText(lockUri, JSON.stringify(lock, null, 2));
}

/** As Unity unpacks it: a name is only missing when every package is there to look in. */
const unpacked = () => projectFile("Library", "PackageCache", "com.clerin.shader-intellisense@0");

/** Runs the test with the package installed and the editor running, and quits the editor after it. */
async function withUnity(run: () => Promise<void>): Promise<void> {
  await openShader();
  await setInstalled(true);
  try {
    await tell("editor", EDITOR);
    await waitForSidebar((shown) => /Connected to Unity/.test(projectOf(shown, root())), "the project is connected to Unity");
    await run();
  } finally {
    await vscode.workspace.fs.delete(projectFile("Library", "ShaderIntelliSense"), { recursive: true });
    await setInstalled(false);
  }
}

test("the project tells whether Unity is connected", async () => {
  await openShader();
  await waitForSidebar((shown) => /Connect Unity…/.test(projectOf(shown, root())), "the project offers to connect Unity");
  await withUnity(async () => {
    await tell("editor", { ...EDITOR, format: 1 });
    await waitForSidebar((shown) => /has another version/.test(projectOf(shown, root())), "the sidebar asks for the other version");
    await vscode.workspace.fs.delete(stateFile("editor"));
    await waitForSidebar((shown) => /Not connected to Unity/.test(projectOf(shown, root())), "the sidebar tells that Unity is closed");
  });
  assert.ok((await vscode.commands.getCommands()).includes("unityShader.connectUnity"));
});

test("the first shader opened from Unity shows the sidebar and the dashboard behind it, once", async () => {
  const dashboards = () => vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs)
    .filter(({ input }) => input instanceof vscode.TabInputWebview && input.viewType.endsWith("unityShader.dashboard"));
  const inFront = () => vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  const other = projectFile("Assets", "Shaders", "Features.shader");
  await vscode.window.tabGroups.close(dashboards());
  await withUnity(async () => {
    // VS Code gets the file after Unity told of it: until then another one is in front.
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(other));
    await vscode.commands.executeCommand("workbench.view.explorer");
    await waitFor(sidebar, ({ shader }) => shader.place === null, "the sidebar shows something else");
    await tell("opened", { ...SESSION, asset: SHADER_ID, time: 1 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(dashboards().length, 0);

    const document = await vscode.workspace.openTextDocument(projectFile(...SHADER_ID.split("/")));
    await vscode.window.showTextDocument(document, { selection: new vscode.Range(4, 0, 4, 0) });
    await waitFor(async () => dashboards().length, (count) => count === 1, "the dashboard has a tab");
    await waitFor(sidebar, ({ shader }) => shader.place !== null, "the sidebar shows the shader");
    await waitFor(async () => inFront(), (input) => input instanceof vscode.TabInputText && input.uri.toString() === document.uri.toString(), "the shader is in front");
    assert.equal(vscode.window.activeTextEditor?.selection.active.line, 4);
    assert.equal(dashboards()[0].isActive, false);

    await vscode.window.tabGroups.close(dashboards());
    await tell("opened", { ...SESSION, asset: "Assets/Shaders/Features.shader", time: 2 });
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(other));
    await waitForSidebar(({ shader }) => shader.html.includes("Features.shader"), "the other shader is shown");
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(dashboards().length, 0);
  });
});

test("a shader that follows Unity's selection is shown with the selected material before it is saved", async () => {
  const select = (materials: object[]) => tell("selection", { ...SESSION, materials });
  const material = (keywords: string[], unsaved: boolean) => ({
    guid: "a".repeat(32), fileId: "2100000", name: "Live", path: "Assets/Live.mat", shader: SHADER_ID, keywords, unsaved,
  });
  const notice = (text: RegExp) => (shown: Awaited<ReturnType<typeof sidebar>>) => text.test(shown.shader.html);
  await withUnity(async () => {
    await select([]);
    await setValue("follow", true);
    await waitForSidebar(notice(/No material selected in Unity uses this shader/), "nothing is selected");
    const before = Date.now();
    // A new material has the keyword on.
    await select([material([], true)]);
    const shown = await waitForSidebar((now) => rowOf(now, "_RIM")?.value === "Off" && tabOf(now, "material") === "Live.mat, selected in Unity", "the material's keyword is off");
    assert.ok(Date.now() - before < 1_000, `it took ${Date.now() - before} ms`);
    assert.match(shown.shader.html, /Assets\/Live\.mat, not saved in Unity/);
    await select([material(["_RIM"], false)]);
    await waitForSidebar((now) => rowOf(now, "_RIM")?.value === "On" && !notice(/not saved in Unity/)(now), "the keyword is on, and saved");
  });
  await waitForSidebar(notice(/Not connected to Unity\. The material chosen below is used/), "the earlier choice is back");
  await setValue("follow", false);
  await waitForSidebar((shown) => !notice(/Follow the selection in Unity/)(shown), "a project without the package has no selection to follow");
});

test("the material a shader is shown with is selected in Unity, while it is connected", async () => {
  const offered = ({ shader }: Awaited<ReturnType<typeof sidebar>>) => shader.html.includes('data-action="selectInUnity"');
  const requests = stateFile("editor").with({ path: stateFile("editor").path.replace("editor.json", "requests") });
  try {
    await withUnity(async () => {
      await changePreview({ kind: "material", projectRoot: root(), shader: SHADER_ID, material: ROCK });
      await waitForSidebar(offered, "the material can be selected in Unity");
      await press("selectInUnity");
      // The folder comes with the first request.
      const [[name]] = await waitFor(async () => (await Promise.resolve(vscode.workspace.fs.readDirectory(requests)).catch(() => [])).filter(([file]) => file.endsWith(".json")),
        (found) => found.length === 1, "Unity is asked");
      const asked = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(requests, name))));
      assert.deepEqual(asked, { ...SESSION, operation: "select", guid: ROCK.kind === "project" && ROCK.guid, fileId: "2100000" });
      await tell(`results/${name.replace(".json", "")}`, { ...SESSION, error: "" });
      await waitFor(async () => (await vscode.workspace.fs.readDirectory(vscode.Uri.joinPath(requests, "..", "results"))).length, (left) => left === 0, "the answer is read");
    });
    await waitForSidebar((shown) => !offered(shown), "nothing can be selected without Unity");
  } finally {
    await changePreview({ kind: "material", projectRoot: root(), shader: SHADER_ID, material: { kind: "new" } });
  }
});

test("the code of a Shader Graph is shown when Unity gives it, and hosts the file of its function", async () => {
  const header = projectFile("Assets", "Graphs", "Ripple.hlsl");
  const graph = projectFile("Assets", "Graphs", "Ripple.shadergraph");
  const code = graph.with({ scheme: "unity-shader-graph", path: `${graph.path}.shader` });
  const node = {
    m_Type: "UnityEditor.ShaderGraph.CustomFunctionNode", m_ObjectId: "1", m_FunctionName: "Ripple", m_SourceType: 0,
    m_FunctionSource: "c".repeat(32), m_Precision: 1, m_Slots: [],
  };
  const about = { m_Type: "UnityEditor.ShaderGraph.GraphData", m_ObjectId: "0", m_Path: "Shader Graphs", m_GraphPrecision: 1, m_Properties: [], m_Keywords: [], m_Nodes: [{ m_Id: "1" }] };
  const source = ["/* UNITY: Original start of shader */", "#pragma vertex vert", "#pragma fragment frag", '#include "Assets/Graphs/Ripple.hlsl"',
    "float4 vert(float4 p : POSITION) : SV_Position { return p; }", "float4 frag() : SV_Target { Ripple_float(); return 0; }"].join("\n");
  const shownText = () => vscode.workspace.textDocuments.find(({ uri }) => uri.toString() === code.toString())?.getText() ?? "";
  try {
    await writeText(header, "void Ripple_float() { }\n");
    await writeText(header.with({ path: `${header.path}.meta` }), `guid: ${"c".repeat(32)}\n`);
    await writeText(graph, [about, node].map((object) => JSON.stringify(object, null, 4)).join("\n\n"));
    await waitForSidebar(({ files }) => JSON.stringify(files.nodes).includes("Ripple.shadergraph"), "the graph is listed");
    await vscode.window.showTextDocument(code, { preview: false });
    assert.match(shownText(), /Functions in HLSL files: Ripple\nShader "Shader Graphs\/Ripple"/);
    await withUnity(async () => {
      const requests = projectFile("Library", "ShaderIntelliSense", "requests");
      const asked = async () => (await Promise.resolve(vscode.workspace.fs.readDirectory(requests)).catch(() => [])).filter(([file]) => file.endsWith(".json"));
      const answer = async () => {
        for (const [name] of await asked()) {
          const request = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(requests, name))));
          assert.deepEqual(request, { ...SESSION, operation: "source", asset: "Assets/Graphs/Ripple.shadergraph" });
          await tell(`results/${name.replace(".json", "")}`, { ...SESSION, error: "", name: "Shader Graphs/Ripple", properties: [],
            subShaders: [{ tags: [], passes: [{ name: "Forward", tags: [], source }] }] });
          await vscode.workspace.fs.delete(vscode.Uri.joinPath(requests, name));
        }
      };
      await waitFor(async () => (await answer(), shownText()), (text) => text.includes("Ripple_float();"), "the open document has the code");
      const document = await vscode.workspace.openTextDocument(code);
      const call = document.positionAt(document.getText().indexOf("Ripple_float();") + 2);
      const found = await waitFor(async () => await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>("vscode.executeDefinitionProvider", code, call), (places) => places.length === 1, "the call has its definition");
      assert.equal(("uri" in found[0] ? found[0].uri : found[0].targetUri).fsPath, header.fsPath);
      assert.deepEqual(vscode.languages.getDiagnostics(code), []);
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(header));
      await waitForSidebar(({ shader }) => /Ripple/.test(shader.html) && /Forward/.test(shader.html), "the header is shown in the pass of the graph");
      // As from Unity's menu, which can start VS Code only on the project.
      await tell("opened", { ...SESSION, asset: "Assets/Graphs/Ripple.shadergraph", time: 3 });
      await waitFor(async () => vscode.window.activeTextEditor?.document.uri.toString(), (uri) => uri === code.toString(), "the graph opened in Unity is in front");
    });
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(projectFile("Assets", "Graphs"), { recursive: true });
  }
});

test("the environment is the one Unity has, also before it is saved", async () => {
  await withUnity(async () => {
    const values = /The values are those Unity has now/;
    const shown = await waitForSidebar((now) => values.test(now.shader.html), "the values come from Unity");
    // The number is Vulkan's, which each desktop editor but the one of macOS can draw with.
    if (process.platform !== "darwin") assert.match(shown.shader.html, /<option value="vulkan-(?:windows|linux)" selected/);
    const quality = { m_CurrentQuality: 0, m_QualitySettings: [{ name: "Only in memory", customRenderPipeline: { instanceID: 0 } }] };
    const before = Date.now();
    await tell("editor", { ...EDITOR, assets: [{
      path: "ProjectSettings/QualitySettings.asset", guid: "", objects: [{ fileId: "1", script: "", data: JSON.stringify({ QualitySettings: quality }) }],
    }] });
    await waitForSidebar((now) => /Only in memory/.test(now.shader.html), "a level that is not saved is listed");
    assert.ok(Date.now() - before < 1_000, `it took ${Date.now() - before} ms`);
  });
  await waitForSidebar((now) => !/Only in memory|The values are those Unity has now/.test(now.shader.html), "the values of the files are back");
});

test("errors of Unity's compiler are shown in their file, open or not, until it changes", async () => {
  const file = projectFile("Assets", "Shaders", "Compiled.hlsl");
  const text = "float compiled()\n{\n    return 1;\n}\n";
  const ofUnity = () => vscode.languages.getDiagnostics(file).filter(({ source }) => source === "unity");
  await writeText(file, text);
  try {
    await withUnity(async () => {
      const sha256 = createHash("sha256").update(text).digest("hex");
      await tell("compile-messages", { ...SESSION, sources: [{ file: "Assets/Shaders/Compiled.hlsl", sha256 }], messages: [{
        shader: "Assets/Shaders/Features.shader", file: "Assets/Shaders/Compiled.hlsl", line: 3, severity: "Error",
        message: "'compiled': too simple", variants: ["Pass: Lit"], platforms: ["D3D12"],
      }] });
      const [shown] = await waitFor(async () => ofUnity(), (found) => found.length === 1, "the closed file has the error");
      assert.equal(shown.message, "'compiled': too simple\nAssets/Shaders/Features.shader Pass: Lit (D3D12)");
      assert.deepEqual([shown.range.start.line, shown.range.start.character, shown.severity], [2, 4, vscode.DiagnosticSeverity.Error]);

      const document = await vscode.workspace.openTextDocument(file);
      const editor = await vscode.window.showTextDocument(document);
      await editor.edit((edit) => edit.insert(new vscode.Position(0, 0), "// above\n"));
      await waitFor(async () => ofUnity(), (found) => found[0]?.range.start.line === 3, "the error moves with its line");
      await document.save();
      await waitFor(async () => ofUnity(), (found) => found.length === 0, "the error goes when the file is saved");
    });
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    await vscode.workspace.fs.delete(file);
  }
});

test("names of shaders that only Unity knows are offered, and are not missing while it runs", async () => {
  const uri = projectFile("Assets", "Shaders", "UnityNames.shader");
  const missing = async () => vscode.languages.getDiagnostics(uri).map(({ code }) => code);
  try {
    await writeText(vscode.Uri.joinPath(unpacked(), "package.json"), '{ "name": "com.clerin.shader-intellisense", "version": "0.0.1" }');
    await withUnity(async () => {
      await writeText(uri, 'Shader "Test/UnityNames" { SubShader { Pass { } }\n  Fallback "Shader Graphs/Water"\n}');
      const document = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(document);
      await waitFor(missing, (codes) => codes.includes("SL_FALLBACK_NOT_FOUND"), "the name is in no file");
      await tell("shaders", { ...SESSION, names: ["Shader Graphs/Water", "Standard"] });
      await waitFor(missing, (codes) => !codes.length, "Unity knows the name");
      const { items } = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", uri, new vscode.Position(1, '  Fallback "'.length));
      assert.deepEqual(["Shader Graphs/Water", "Standard"].filter((name) => !items.some(({ label }) => label === name)), []);
    });
    await waitFor(missing, (codes) => codes.includes("SL_FALLBACK_NOT_FOUND"), "nothing tells the name any more");
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(uri);
    await vscode.workspace.fs.delete(unpacked(), { recursive: true });
  }
});

test("the report of a pass has what Unity said of it, apart from what was checked", async () => {
  const { uri } = (await openShader()).document;
  const sha256 = createHash("sha256").update(await vscode.workspace.fs.readFile(uri)).digest("hex");
  const open = () => vscode.commands.executeCommand("unityShader.showVariantReport", uri.toString(), { line: 5 });
  const report = async (wanted: (report: VariantReport) => boolean, text: string) => (await waitFor(async () => {
    const tabs = await vscode.commands.executeCommand<{ report: VariantReport | null; old: boolean; html: string }[]>("unityShader.variantReports");
    // The files written for the test can still have the shader checked again.
    if (tabs[0]?.old) await open();
    return tabs;
  }, ([tab]) => !!tab?.report && !tab.old && wanted(tab.report), text))[0];
  try {
    await withUnity(async () => {
      await open();
      await report(({ done }) => done, "the file is checked");
      await tell("compile-messages", { ...SESSION, sources: [{ file: SHADER_ID, sha256 }], messages: [{
        shader: SHADER_ID, file: SHADER_ID, line: 16, severity: "Error", message: "too simple", platforms: ["D3D12"],
        variants: ["Compiling Subshader: 0, Pass: ForwardLit, Fragment program with _DETAIL_B"],
      }] });
      const after = await report((now) => now.passes.some(({ unity }) => unity.length > 0), "the open report has the message");
      assert.deepEqual(after.report!.passes.map(({ unity }) => unity.length), [1]);
      assert.match(after.html, /What Unity&#39;s compiler said[^]*:16<p>too simple<\/p>[^]*Fragment, D3D12: <code>_DETAIL_B<\/code>[^]*data-action="combination" data-key="[^"]*_DETAIL_B[^]*Checked combinations/);
      await tell("compile-messages", { ...SESSION, sources: [], messages: [] });
      const quiet = await report((now) => now.passes.every(({ unity }) => !unity.length), "the message goes when Unity has none");

      const key = quiet.report!.passes[0].combinations.at(-1)!.keywords.join(" ");
      for (const action of ["select", "compile"]) await vscode.commands.executeCommand("unityShader.variantReports", { type: "action", action, key });
      const requests = projectFile("Library", "ShaderIntelliSense", "requests");
      const stages: string[] = [];
      await waitFor(async () => {
        for (const [name] of (await Promise.resolve(vscode.workspace.fs.readDirectory(requests)).catch(() => [])).filter(([file]) => file.endsWith(".json"))) {
          const request = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(requests, name))));
          // A graph of an earlier test is asked for again.
          if (request.operation !== "compile") continue;
          assert.deepEqual([request.asset, request.passName, request.keywords.join(" ")], [SHADER_ID, "ForwardLit", key]);
          const fails = request.stage === "fragment";
          await tell(`results/${name.replace(".json", "")}`, { ...SESSION, error: "", success: !fails, size: fails ? 0 : 570, bindings: [],
            constantBuffers: fails ? [] : [{ name: "UnityPerDraw", size: 736, constants: [{ type: "float4x4", name: "unity_ObjectToWorld", offset: 0, count: 0 }] }],
            messages: fails ? [{ shader: SHADER_ID, file: SHADER_ID, line: 16, severity: "Error", message: "not drawn yet", variants: [], platforms: ["D3D12"] }] : [] });
          await vscode.workspace.fs.delete(vscode.Uri.joinPath(requests, name));
          stages.push(request.stage);
        }
        return stages;
      }, (answered) => answered.length === 2, "Unity is asked for both stages");
      const compiled = await report((now) => now.passes[0].combinations.at(-1)!.compiled !== null, "the report has what Unity compiled");
      assert.match(compiled.html, /Compiled<\/span> vertex · 570 bytes[^]*UnityPerDraw[^]*float4x4 unity_ObjectToWorld[^]*Did not compile<\/span> fragment[^]*:16<\/button> not drawn yet/);
    });
    // A build needs no package in the project.
    const variantName = "ForwardLit (ScriptableRenderPipeline) (SubShader: 0) (ShaderType: Fragment)";
    await writeText(projectFile("Temp", "shader-stripping.json"),
      JSON.stringify({ shaders: [{ name: "Test/Sidebar", pipelines: [{ variants: [{ variantName, inputVariants: 48, outputVariants: 5 }] }] }] }));
    const built = await report(({ build }) => build !== null, "the open report has the numbers of the build");
    assert.match(built.html, /Last build[^]*Built at [^]*<th scope="row">fragment<\/th><td class="number">48<\/td><td class="number">5<\/td>/);
    await vscode.workspace.fs.delete(projectFile("Temp"), { recursive: true });
    assert.match((await report(({ build }) => build === null, "the numbers go with the file")).html, /There are no numbers of a build/);
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  }
});
