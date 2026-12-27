// Two windows after each other on one project (run.mjs): the first leaves a
// preview, and the second has it back. In between the project gets URP and
// loses the material the first one chose.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, workspaceFolder } from "./extension";
import type { Dashboard } from "../../src/dashboard";
import type { GraphTabs } from "../../src/graph-tabs";
import type { SymbolTabs } from "../../src/symbols-page";
import { test, waitFor } from "./harness";
import { changePreview, choose, fieldOf, openShader, openSidebar, press, ROCK, rowOf, setValue, SHADER_ID, sidebarFile, tabOf, waitForSidebar } from "./sidebar";

const graphTabs = () => vscode.commands.executeCommand<ReturnType<GraphTabs["shown"]>>("unityShader.graphTabs");
const symbolTabs = () => vscode.commands.executeCommand<ReturnType<SymbolTabs["shown"]>>("unityShader.symbolTabs");
const graph = async () => (await vscode.commands.executeCommand<ReturnType<Dashboard["shown"]>>("unityShader.dashboard")).graph;

// A page keeps what brings its tab back once it is told, and a hidden page is
// gone: one that is hidden at once has kept nothing.
const kept = () => new Promise((resolve) => setTimeout(resolve, 1_000));

if (process.env.UNITY_SHADER_E2E_WINDOW === "first") {
  test("a preview is left for the window that opens next", async () => {
    await openShader();
    const projectRoot = workspaceFolder().uri.fsPath;
    assert.ok(await changePreview({ kind: "keywords", projectRoot, shader: SHADER_ID, selections: [{ options: ["_DETAIL_A", "_DETAIL_B"], value: "_DETAIL_A" }], follow: [] }));
    assert.ok(await changePreview({ kind: "environment", projectRoot, set: { platform: "vulkan-android" } }));
    assert.ok(await changePreview({ kind: "material", projectRoot, shader: SHADER_ID, material: ROCK }));
    await waitForSidebar((shown) => rowOf(shown, "_DETAIL_A")?.changed === true && !!fieldOf(shown, "platform")?.change, "both are previewed");
    await vscode.commands.executeCommand("unityShader.openDashboard", "settings");
    await vscode.commands.executeCommand("unityShader.showInGraph", { projectRoot, file: SHADER_ID, program: null });
    await waitFor(graph, ({ view }) => view?.focus === SHADER_ID, "the graph is shown");
    await vscode.commands.executeCommand("unityShader.dashboard", { type: "action", action: "graph:detach", key: "" });
    await waitFor(graphTabs, ([first]) => first?.ready && first.files.length > 0, "the tab is drawn");
    await kept();
    const press = (action: string, key: string) => vscode.commands.executeCommand("unityShader.dashboard", { type: "action", action, key });
    await vscode.commands.executeCommand("unityShader.showSymbol", { projectRoot, name: "Scale", kind: "function" });
    await press("symbols:kind", "function");
    await press("symbols:detach", "");
    await waitFor(symbolTabs, ([first]) => first?.ready && (first.detail?.definitions.length ?? 0) > 0, "the tab of the symbols is drawn");
    await kept();
    await vscode.commands.executeCommand("unityShader.openDashboard", "settings");
    await kept();
  });
} else if (process.env.UNITY_SHADER_E2E_WINDOW === "second") {
  test("the dashboard comes back with its page", async () => {
    const shown = await waitFor(() => vscode.commands.executeCommand<ReturnType<Dashboard["shown"]>>("unityShader.dashboard"), ({ visible, html }) => visible && html !== "", "the tab is back");
    assert.equal(shown.page, "settings");
    assert.equal(shown.graph.state.pinned?.file, SHADER_ID);
    assert.equal(shown.symbols.state.query, "Scale");
  });

  test("a search in a tab of its own comes back, and asks again when it is seen", async () => {
    const tab = vscode.window.tabGroups.all.flatMap((group) => group.tabs).find(({ label }) => label.startsWith("Symbols: "));
    assert.ok(tab, "the tab is back");
    await vscode.commands.executeCommand("workbench.action.openEditorAtIndex", tab.group.tabs.indexOf(tab));
    const [{ state, detail }] = await waitFor(symbolTabs, ([first]) => (first?.detail?.definitions.length ?? 0) > 0, "the symbols are there");
    assert.deepEqual([state.query, state.kinds, state.selected, detail?.name], ["Scale", ["function"], { name: "Scale", kind: "function" }, "Scale"]);
  });

  test("a graph in a tab of its own comes back, and reads its project again when it is seen", async () => {
    const tab = vscode.window.tabGroups.all.flatMap((group) => group.tabs).find(({ label }) => label.startsWith("Graph: "));
    assert.ok(tab, "the tab is back");
    // VS Code makes the page once its tab is in front.
    await vscode.commands.executeCommand("workbench.action.openEditorAtIndex", tab.group.tabs.indexOf(tab));
    const [shown] = await waitFor(graphTabs, ([first]) => first?.files.length > 0, "the graph is drawn");
    assert.deepEqual([shown.state.pinned?.file, shown.state.scope, shown.view?.focus], [SHADER_ID, "project", SHADER_ID]);
  });

  test("a new window previews what the last one did, without what the project has lost", async () => {
    await activateExtension();
    await openSidebar();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(sidebarFile("Sidebar.shader")),
      { selection: new vscode.Range(15, 0, 15, 0) });
    const shown = await waitForSidebar((now) => fieldOf(now, "platform")?.value === "vulkan-android"
      && tabOf(now, "material") === "New material", "the preview is back and the lost material is not");
    assert.deepEqual([rowOf(shown, "_DETAIL_A")?.value, rowOf(shown, "_DETAIL_A")?.about], ["A", "Originally Off Revert"]);
  });

  test("the environment previews a setting of the project's URP asset, in the line of its quality level", async () => {
    let shown = await waitForSidebar((now) => fieldOf(now, "settings.ssao") !== undefined, "the form has the settings");
    assert.equal(fieldOf(shown, "settings.ssao")!.value, "On");
    assert.ok(shown.shader.html.includes('data-key="scope:scene"') && shown.shader.html.includes("Fog"));
    const level = () => /<label class="option"><input type="radio" name="quality"[^>]* checked>[^]*?<\/label>/.exec(shown.shader.html)![0];
    assert.match(level(), /<small>the project&#39;s<\/small><small class="line">[^<]* · SSAO on<\/small>/);
    assert.ok(!level().includes("changed"));
    await setValue("settings.ssao", false);
    shown = await waitForSidebar((now) => fieldOf(now, "settings.ssao")!.change === "Originally On", "the form shows the previewed setting");
    assert.ok(fieldOf(shown, "settings.ssao")!.value === "Off" && level().includes("changed"));
    // Its own value again is no preview.
    await setValue("settings.ssao", true);
    await waitForSidebar((now) => fieldOf(now, "settings.ssao")!.change === "", "the setting is back");
    // A Volume Profile of the scene, from the list of the project's: "None" and four.
    await press("pickVolumeProfile");
    await choose(4);
    shown = await waitForSidebar((now) => fieldOf(now, "scene.ssao")!.value === "—", "the profile is previewed");
    assert.match(shown.shader.html, />Scene_Profile</);
    await press("revert", "volumeProfile");
    await waitForSidebar((now) => fieldOf(now, "scene.ssao")!.value === "Before Opaque", "the project's profiles are back");
    await changePreview({ kind: "resetAll" });
    await waitForSidebar((now) => !rowOf(now, "_DETAIL_A")!.changed && !fieldOf(now, "platform")!.change, "everything is back");
  });
}
