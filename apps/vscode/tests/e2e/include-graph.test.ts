// The include graph and the include tree on the fixture project, used as their
// pages do. What the page's script draws is checked by the manifest it is sent.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { Dashboard } from "../../src/dashboard";
import type { GraphTabs } from "../../src/graph-tabs";
import type { ShownInclude } from "../../src/includes-view";
import type { PageMessage } from "../../src/page";
import { activateExtension, featuresHeader, featuresShader, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { waitForSidebar } from "./sidebar";

type Graph = ReturnType<Dashboard["shown"]>["graph"];
const SHADER = "Assets/Shaders/Features.shader";
const HEADER = "Assets/Shaders/Features.hlsl";
const COLORS = "Packages/com.example.shaders/ShaderLibrary/Colors.hlsl";
const graph = async (message?: PageMessage) => (await vscode.commands.executeCommand<ReturnType<Dashboard["shown"]>>("unityShader.dashboard", message)).graph;
const press = (action: string, key = "") => graph({ type: "action", action: `graph:${action}`, key });
const waitForGraph = (accept: (shown: Graph) => boolean, what: string) => waitFor(() => graph(), accept, what);
const tabs = (index?: number, message?: PageMessage) => vscode.commands.executeCommand<ReturnType<GraphTabs["shown"]>>("unityShader.graphTabs", index, message);
const waitForTabs = (accept: (shown: ReturnType<GraphTabs["shown"]>) => boolean, what: string) => waitFor(() => tabs(), accept, what);
const open = async (uri: vscode.Uri, line = 0) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false, viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(line, 0, line, 0) });
const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).replace(/\s+/g, " ");
const closeTabs = async () => {
  await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter(({ input }) => input instanceof vscode.TabInputWebview));
};
const waitForIndex = () => waitFor(() => vscode.commands.executeCommand("unityShader.projectIndex", workspaceFolder().uri.fsPath).then((index) => index, () => null), (index) => index !== null, "the project is indexed");
/** The lines of the two passes that include the header. */
const passLines = async () => (await vscode.workspace.openTextDocument(featuresShader())).getText().split("\n").flatMap((line, at) => line.includes("Features.hlsl") ? [at] : []);

test("the graph follows the edited file into its pass, and all that is written is one press away", async () => {
  await activateExtension();
  await waitForIndex();
  const [, second] = await passLines();
  await open(featuresShader(), second);
  await vscode.commands.executeCommand("unityShader.openGraph");
  // Beside the code: it reads nothing while it is not seen.
  await vscode.commands.executeCommand("workbench.action.moveEditorToNextGroup");
  let shown = await waitForGraph(({ view, files }) => view?.focus === SHADER && files.includes(COLORS), "the graph of the pass is shown");
  assert.deepEqual([shown.state.pinned, shown.state.scope, shown.view!.viewport !== undefined], [null, "pass", true]);
  assert.match(plain(shown.html), /Features\.shader › .* · Follows the file you edit\./);
  // The page draws it, and tells where the graph is placed.
  await waitForGraph(({ view }) => view?.viewport != null, "the page has placed the graph");

  await open(featuresHeader());
  shown = await waitForGraph(({ view }) => view?.focus === HEADER, "the header is in the center");
  assert.match(plain(shown.html), /Read through Features\.shader :\d+/);
  await press("scope", "project");
  shown = await waitForGraph(({ html }) => html.includes("Conditions are not looked at here"), "the whole project is shown");
  assert.ok(shown.files.length > 3 && shown.view!.focus === HEADER);
  await press("scope", "pass");
  await waitForGraph(({ html }) => html.includes("Solid: the pass reads it"), "the pass is back");
});

test("a pinned graph stays, tells that the includes changed, and shows them when asked", async () => {
  const added = projectFile("Assets", "Shaders", "Added.hlsl");
  await writeText(added, "float added;\n");
  const editor = await open(featuresHeader());
  await vscode.commands.executeCommand("unityShader.openGraph");
  await waitForGraph(({ view, state }) => view?.focus === HEADER && !state.pinned, "the graph follows");
  await press("pin");
  await open(featuresShader());
  const before = await waitForGraph(({ state }) => state.pinned?.file === HEADER, "it is pinned");
  assert.equal(before.view!.focus, HEADER);
  const again = await open(featuresHeader());
  assert.equal(again.document, editor.document);
  await again.edit((edit) => edit.insert(new vscode.Position(0, 0), '#include "Added.hlsl"\n#include "Nowhere.hlsl"\n'));
  await vscode.commands.executeCommand("unityShader.openDashboard", "graph");
  try {
    const stale = await waitForGraph((now) => now.stale, "the change is told");
    assert.ok(!stale.files.some((file) => file.endsWith("Added.hlsl")) && stale.html.includes("The includes changed since this was read."));
    await press("refresh");
    const fresh = await waitForGraph((now) => now.files.some((file) => file.endsWith("Added.hlsl")), "the change is shown");
    assert.ok(!fresh.stale && fresh.files.includes("?Nowhere.hlsl") && fresh.view!.focus === HEADER);
  } finally {
    await open(featuresHeader());
    await vscode.commands.executeCommand("workbench.action.files.revert");
    await vscode.workspace.fs.delete(added);
  }
  await vscode.commands.executeCommand("unityShader.openDashboard", "graph");
  await waitForGraph(({ stale }) => stale, "the revert is told too");
  await press("pin");
  await waitForGraph(({ state, stale }) => !state.pinned && !stale, "it follows again");
});

test("two passes stand in tabs of their own beside each other, of which one follows, and opening a file keeps the place", async () => {
  const [first] = await passLines();
  await open(featuresShader(), first);
  await vscode.commands.executeCommand("unityShader.openGraph");
  await waitForGraph(({ view, state }) => view?.focus === SHADER && !state.pinned && state.scope === "pass", "the graph follows");
  await press("detach");
  await waitForTabs((shown) => shown.length === 1 && shown[0].files.includes(HEADER), "the first tab");
  const other = (await waitForTabs(([tab]) => tab.html.includes('data-key="graph:pass"'), "the passes can be chosen"))[0];
  const choices = [...other.html.matchAll(/<option value="([^"]*)"( selected)?>/g)].map(([, key, selected]) => ({ key, selected: selected !== undefined }));
  assert.equal(choices.length, 2);
  await vscode.commands.executeCommand("unityShader.openDashboard", "graph");
  await press("detach");
  await waitForTabs((shown) => shown.length === 2 && shown[1].html.includes('data-key="graph:pass"'), "the second tab");
  await tabs(1, { type: "set", key: "graph:pass", value: choices.find(({ selected }) => !selected)!.key });
  // The first pass does not include the colors, the second does.
  let [one, two] = await waitForTabs(([a, b]) => !a.files.includes(COLORS) && b.files.includes(COLORS), "each has its pass");
  assert.ok(one.state.pinned && two.state.pinned && one.title === "Graph: Features.shader");

  // The place in the graph is there after a way to the source and back.
  await waitForTabs(([, b]) => b.visible && b.view?.viewport != null, "the page has placed the graph");
  const view = { ...two.view!, focus: HEADER, selected: COLORS, viewport: { x: 12, y: 34, scale: 0.5 } };
  await tabs(1, { type: "set", key: "graph:view", value: JSON.stringify(view) });
  await tabs(1, { type: "action", action: "graph:line", key: `2|${HEADER}` });
  await waitFor(async () => vscode.window.activeTextEditor, (editor) => editor?.document.uri.toString() === featuresHeader().toString() && editor.selection.active.line === 1, "the line is open");
  [one, two] = await tabs();
  assert.deepEqual(two.view, view);
  assert.ok(two.html.includes("Colors.hlsl"));

  await tabs(0, { type: "action", action: "graph:pin", key: "" });
  await tabs(1, { type: "action", action: "graph:pin", key: "" });
  [one, two] = await waitForTabs(([a]) => a.active, "the one that follows is shown instead");
  assert.deepEqual([one.state.pinned, two.state.pinned === null], [null, false]);
  await closeTabs();
  assert.equal((await tabs()).length, 0);
});

test("the include tree has the lines of the pass, those that are off with their reason, and the files that include it", async () => {
  await vscode.commands.executeCommand("unityShader.includes.focus");
  const added = projectFile("Assets", "Shaders", "Tree.shader");
  const header = projectFile("Assets", "Shaders", "Tree.hlsl");
  await writeText(header, '#ifndef TREE\n#define TREE\n#include "Features.hlsl"\n#endif\n');
  await writeText(added, ['Shader "Tests/Tree"', "{", "SubShader", "{", "Pass", "{", "HLSLPROGRAM", '#include "Tree.hlsl"', '#include "Tree.hlsl"', "#ifdef NEVER", '#include "Example.hlsl"', "#endif", '#include "Nowhere.hlsl"',
    "ENDHLSL", "}", "}", "}"].join("\n"));
  try {
    await open(added, 8);
    const rows = (nodes: ShownInclude[]) => nodes.map(({ label, description, icon }) => [label, description, icon]);
    const { includes } = await waitForSidebar(({ includes: now }) => now.nodes[0]?.children.length === 4 && now.description.includes("Tree.shader"), "the tree of the pass");
    assert.deepEqual(rows(includes.nodes[0].children), [
      ["Tree.hlsl", ":8", "file-hlsl.svg"], ["Tree.hlsl", ":9  already read", "references"], ["Example.hlsl", ":11  not compiled", "circle-slash"], ["Nowhere.hlsl", ":13  not found", "warning"]]);
    assert.deepEqual(rows(includes.nodes[0].children[0].children), [["Features.hlsl", ":3", "file-hlsl.svg"]]);
    assert.ok(includes.nodes[0].children.slice(1).every(({ children }) => children.length === 0));
    await open(featuresHeader());
    const by = await waitForSidebar(({ includes: now }) => now.nodes[1]?.children.some(({ label }) => label === "Tree.hlsl") === true, "the header's includers");
    assert.ok(by.includes.nodes[1].children.some(({ label }) => label === "Features.shader"));
  } finally {
    await open(added);
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    await vscode.workspace.fs.delete(added);
    await vscode.workspace.fs.delete(header);
  }
});

test("a file is shown in the graph from the file list without being opened", async () => {
  await open(featuresShader());
  await vscode.commands.executeCommand("unityShader.showInGraph", { projectRoot: workspaceFolder().uri.fsPath, file: COLORS, program: null });
  const shown = await waitForGraph(({ view }) => view?.focus === COLORS, "the file is in the center");
  assert.equal(shown.state.scope, "project");
  assert.ok(plain(shown.html).includes("Included by"));
  // The includes from a shader to a file of its pass.
  await vscode.commands.executeCommand("unityShader.showInGraph", { projectRoot: workspaceFolder().uri.fsPath, file: "Assets/Gone.hlsl", program: null });
  await waitForGraph(({ html }) => html.includes("The file is not in the index of the project."), "a file that is gone is told");
  await vscode.commands.executeCommand("unityShader.openGraph");
  await waitForGraph(({ view, state }) => view?.focus === SHADER && !state.pinned, "it follows again");
  await closeTabs();
});
