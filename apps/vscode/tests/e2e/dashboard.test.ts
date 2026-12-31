// The dashboard on the fixture project, used as its page does: by what a
// control sends.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { Dashboard } from "../../src/dashboard";
import type { PageMessage } from "../../src/page";
import { MARKETPLACE_URL, REPOSITORY_URL, webUrl } from "../../src/web-links";
import { fakeUnityEditor, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { openShader, press as pressSidebar, setValue, SHADER_ID, statusItems, waitForSidebar, rowOf } from "./sidebar";

type Shown = ReturnType<Dashboard["shown"]>;
const dashboard = (message?: PageMessage) => vscode.commands.executeCommand<Shown>("unityShader.dashboard", message);
const press = (action: string, key = "") => dashboard({ type: "action", action, key });
const set = (key: string, value: string | boolean) => dashboard({ type: "set", key, value });
const waitForDashboard = (accept: (shown: Shown) => boolean, what: string, timeoutMs?: number) => waitFor(() => dashboard(), accept, what, timeoutMs);
const open = (...at: string[]) => vscode.commands.executeCommand("unityShader.openDashboard", ...at);
const tabs = () => vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter(({ input }) => input instanceof vscode.TabInputWebview && input.viewType.endsWith("unityShader.dashboard"));
const configuration = () => vscode.workspace.getConfiguration("unityShader");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const symbols = async () => (await vscode.commands.executeCommand<vscode.SymbolInformation[]>("vscode.executeWorkspaceSymbolProvider", "Shade")).map(({ name, location }) => `${name} ${location.uri.path}:${location.range.start.line}`).sort();

test("the dashboard opens on request in one tab, and reads the usage only while its home is seen", async () => {
  await openShader();
  assert.equal(tabs().length, 0);
  // From the index line of the sidebar.
  await waitForSidebar(({ shader }) => shader.html.includes("Shader index ready"), "the index is ready");
  await pressSidebar("resources");
  const shown = await waitForDashboard(({ html, requests }) => html.includes("Shader sources") && requests > 1, "the usage is read again while it is shown");
  assert.equal(shown.page, "home");
  assert.match(shown.html, /role="meter" aria-label="Analysis cache \(estimated\)"/);
  assert.ok(shown.html.includes("Sidebar.shader › ForwardLit"));
  const stopped = async (what: string) => {
    const { requests } = await dashboard();
    await pause(2_600);
    assert.equal((await dashboard()).requests, requests, what);
  };
  await press("page", "settings");
  await stopped("the settings page needs no usage");
  await openShader();
  await waitForDashboard(({ visible }) => !visible, "the shader is in front");
  await stopped("a hidden page needs no usage");
  await open();
  const back = await waitForDashboard(({ visible }) => visible, "the tab is in front again");
  assert.deepEqual([back.page, tabs().length], ["settings", 1]);
  await open("home");
  assert.equal((await dashboard()).page, "home");
});

test("a project that is not read as Unity would says so on top, and a missing package or connection does not", async () => {
  await open("home");
  // The version of the fixture is not installed where the tests run, or it is found.
  const { html } = await waitForDashboard((now) => now.html.includes("Unity") && now.html.includes("<h1"), "the project is shown");
  assert.ok(!/class="warn"[^>]*>⚠<\/i><div><strong>Unity (connection|is not open)/.test(html));
  const version = projectFile("ProjectSettings", "ProjectVersion.txt");
  const before = await vscode.workspace.fs.readFile(version);
  const editorPath = configuration().inspect("editorPath")?.workspaceValue;
  try {
    await configuration().update("editorPath", undefined, vscode.ConfigurationTarget.Workspace);
    await writeText(version, "m_EditorVersion: 6000.9.99f1\n");
    const missing = await waitForDashboard((now) => now.html.includes("Unity 6000.9.99f1 was not found"), "the editor is missing");
    const first = missing.html.split('<div class="row ')[1];
    assert.match(first, /Unity 6000\.9\.99f1 was not found[^]*data-action="editorPath" data-key="[^"]*" class="primary"/);
    assert.ok(!missing.html.includes('class="fine"'));
    // An editor that is there ends it.
    const editor = vscode.Uri.joinPath(workspaceFolder().uri, "..", "Unity 6000.9.99f1");
    const resources = process.platform === "darwin" ? ["Unity.app", "Contents", "Resources"] : ["Editor", "Data", "Resources"];
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(editor, ...resources));
    await configuration().update("editorPath", editor.fsPath, vscode.ConfigurationTarget.Workspace);
    await waitForDashboard((now) => !now.html.includes("was not found"), "the editor is found");
  } finally {
    await vscode.workspace.fs.writeFile(version, before);
    await configuration().update("editorPath", editorPath, vscode.ConfigurationTarget.Workspace);
  }
});

test("the settings page and VS Code's settings show each other's changes, where the value is", async () => {
  await open("settings");
  const row = ({ html }: Shown, label: string) => html.split(/<div class="row[^>]*>/).find((part) => part.includes(`<strong>${label}</strong>`)) ?? "";
  const endif = "Condition after #endif";
  await waitForDashboard((now) => row(now, endif).includes("default") && row(now, endif).includes(" checked"), "the default is shown");
  assert.ok((await dashboard()).html.includes('data-key="setting:onlyUnityFiles"'));
  try {
    await set("setting:inlayHints.endif", false);
    await waitForDashboard((now) => row(now, endif).includes("set for the user") && !row(now, endif).includes(" checked"), "the change is shown");
    assert.equal(configuration().inspect("inlayHints.endif")?.globalValue, false);
    // Other tests leave settings of their own.
    const listed = ({ html }: Shown) => /data-action="resetSettings"[^>]* title="([^"]*)"/.exec(html)?.[1].includes("unityShader.inlayHints.endif") === true;
    assert.ok(listed(await dashboard()));
    await configuration().update("inlayHints.endif", true, vscode.ConfigurationTarget.Workspace);
    await waitForDashboard((now) => row(now, endif).includes("set for the workspace") && row(now, endif).includes(" checked"), "VS Code's change is shown");
    await set("setting:inlayHints.endif", false);
    await waitFor(async () => configuration().inspect("inlayHints.endif")?.workspaceValue, (value) => value === false, "the value of the workspace changes");
    // Both the workspace's and the user's value go.
    await press("resetSetting", "inlayHints.endif");
    const reset = await waitForDashboard((now) => row(now, endif).includes("· default") && !row(now, endif).includes("Reset to default"), "the default is back");
    assert.match(row(reset, endif), / checked/);
    assert.ok(!listed(reset));
    // The default of a list, and a number.
    await set("setting:analysis.cacheLimit", "768");
    await waitForDashboard((now) => /<option value="768" selected>768 MiB/.test(row(now, "Analysis cache per project")), "the limit is set");
    assert.equal(configuration().get("analysis.cacheLimit"), 768);
    await open("home");
    await waitForDashboard((now) => now.html.includes("of 768 MiB"), "the server keeps to the limit", 20_000);
  } finally {
    await configuration().update("inlayHints.endif", undefined, vscode.ConfigurationTarget.Workspace);
    await configuration().update("inlayHints.endif", undefined, vscode.ConfigurationTarget.Global);
    await configuration().update("analysis.cacheLimit", undefined, vscode.ConfigurationTarget.Global);
  }
});

test("the management actions keep files, previews and settings, and the search finds the same", async () => {
  await openShader();
  await setValue("group:_ _RIM", false);
  const previewed = async (what: string) => waitForSidebar((now) => rowOf(now, "_RIM")?.value === "Off" && rowOf(now, "_RIM")!.changed, what);
  await previewed("a keyword is previewed");
  await waitFor(statusItems, ({ index }) => index?.state === "ready", "the index is ready", 20_000);
  const found = await symbols();
  assert.ok(found.length > 0);
  const text = await vscode.workspace.fs.readFile(projectFile(...SHADER_ID.split("/")));

  await open("settings");
  await press("rebuildIndex");
  await waitForDashboard(({ html }) => /Deleted: \d[^<]*Shader index ready/.test(html), "the index was built again", 20_000);
  assert.deepEqual(await symbols(), found);
  await press("clearAnalyses");
  await waitForDashboard(({ html }) => html.includes("Dropped: "), "the analyses were dropped");
  await press("restartServer");
  await waitForDashboard(({ html }) => !html.includes("Dropped: "), "the server was replaced", 20_000);
  await waitFor(statusItems, ({ index }) => index?.state === "ready", "the index is back", 20_000);
  assert.deepEqual(await symbols(), found);
  assert.deepEqual(await vscode.workspace.fs.readFile(projectFile(...SHADER_ID.split("/"))), text);
  await openShader();
  await previewed("the preview is still there");
  await pressSidebar("resetKeywords");
  for (const tab of tabs()) await vscode.window.tabGroups.close(tab);
});

test("the rows above the files open the dashboard at their page", async () => {
  await openShader();
  await vscode.commands.executeCommand("workbench.view.extension.unityShader");
  const { dashboard: { rows } } = await waitForSidebar((now) => now.dashboard.visible, "the section is open");
  const pages: string[] = [];
  for (const { command } of rows.filter((row) => row.command !== "unityShader.newShader")) {
    await vscode.commands.executeCommand(command);
    pages.push((await waitForDashboard(({ visible }) => visible, "the dashboard is in front")).page);
  }
  assert.deepEqual(pages.slice(1), ["graph", "symbols", "settings"]);
});

test("the main shaders are those of the web version's list that the project has, and open from there", async () => {
  const editor = await fakeUnityEditor();
  const include = vscode.Uri.joinPath(editor.resources, "CGIncludes", "UnityCG.cginc");
  const before = configuration().inspect("editorPath")?.workspaceValue;
  await writeText(include, "float UnityCG;\n");
  await openShader();
  await open("home");
  await press("page", "shaders");
  try {
    await configuration().update("editorPath", editor.folder.fsPath, vscode.ConfigurationTarget.Workspace);
    const { html } = await waitForDashboard((now) => now.html.includes("UnityCG.cginc"), "the editor's include is listed");
    assert.deepEqual([...html.matchAll(/<section><h2>([^<]*)/g)].map(([, title]) => title), ["Legacy Built-in (.cginc)"]);
    await press("openShader", "<BUILTIN>/UnityCG.cginc");
    await waitFor(async () => vscode.window.activeTextEditor?.document.uri.fsPath, (path) => path === include.fsPath, "the file is open");
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
  } finally {
    await configuration().update("editorPath", before, vscode.ConfigurationTarget.Workspace);
  }
});

test("the dashboard links to the repository and the web version, which is told no name of the project's own files", async () => {
  await openShader();
  await open("home");
  const { html } = await waitForDashboard((now) => now.html.includes("Sidebar.shader"), "the shader is shown");
  const links = [...html.matchAll(/<a href="([^"]+)"/g)].map(([, url]) => url);
  assert.deepEqual(links, [webUrl("home", null), REPOSITORY_URL, MARKETPLACE_URL]);
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");

  const lighting = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl";
  const site = "https://uslearn.clerindev.com";
  assert.equal(webUrl("home", lighting, 12, "en"), `${site}/ide/?file=${encodeURIComponent(lighting)}&line=12`);
  assert.equal(webUrl("graph", "<BUILTIN>/UnityCG.cginc", 12, "ko"), `${site}/ko/ide/graph/?file=${encodeURIComponent("<BUILTIN>/UnityCG.cginc")}`);
  assert.equal(webUrl("symbols", lighting, 12, "it"), `${site}/ide/index/`);
  for (const own of ["Assets/Secret.shader", "Packages/com.company.secret/A.hlsl", "Packages/com.unity.render-pipelines.universal.secret/A.hlsl"]) assert.equal(webUrl("home", own, 1, "en"), `${site}/ide/`);
});
