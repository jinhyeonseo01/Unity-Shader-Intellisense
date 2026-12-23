// The symbol explorer, the quick search and the hover's way to them, on the
// fixture project.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { Dashboard } from "../../src/dashboard";
import type { SymbolFinder } from "../../src/find-symbol";
import type { PageMessage } from "../../src/page";
import type { SymbolTabs } from "../../src/symbols-page";
import { activateExtension, featuresHeader, featuresShader, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";

type Shown = ReturnType<Dashboard["shown"]>["symbols"];
const HEADER = "Assets/Shaders/Features.hlsl";
const dashboard = async (message?: PageMessage) => (await vscode.commands.executeCommand<ReturnType<Dashboard["shown"]>>("unityShader.dashboard", message)).symbols;
const press = (action: string, key = "") => dashboard({ type: "action", action: `symbols:${action}`, key });
const set = (key: string, value: string) => dashboard({ type: "set", key: `symbols:${key}`, value });
const waitForSymbols = (accept: (shown: Shown) => boolean, what: string) => waitFor(() => dashboard(), accept, what);
const tabs = () => vscode.commands.executeCommand<ReturnType<SymbolTabs["shown"]>>("unityShader.symbolTabs");
const finder = (query?: string) => vscode.commands.executeCommand<ReturnType<SymbolFinder["shown"]>>("unityShader.symbolFinder", query);
const names = ({ found }: Shown) => found?.symbols.map(({ name }) => name) ?? [];
const open = async (uri: vscode.Uri, line = 0) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false, viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(line, 0, line, 0) });
const closeAll = () => vscode.commands.executeCommand("workbench.action.closeAllEditors");
const editorAt = (file: string, line: number) => waitFor(async () => vscode.window.activeTextEditor,
  (editor) => editor?.document.uri.path.endsWith(file) === true && editor.selection.active.line === line, `${file} is open at the definition`);

test("symbols are searched without a shader, narrowed by filters, and none is left out without a way back", async () => {
  await activateExtension();
  await closeAll();
  await vscode.commands.executeCommand("unityShader.openSymbols");
  await waitForSymbols(({ found }) => found?.state === "ready" && found.total > 0, "the symbols of the project are listed");
  await set("query", "scale");
  let shown = await waitForSymbols((now) => names(now)[0] === "Scale", "the name comes first");
  assert.ok(shown.found!.symbols[0].count >= 2);
  assert.equal(shown.found!.symbols[0].about, "Multiplies by the scale the pass defines.");
  await set("query", "multiplies pass defines");
  await waitForSymbols((now) => names(now).join() === "Scale", "a description finds it");

  await set("addKind", "struct");
  shown = await waitForSymbols(({ found }) => found?.total === 0, "the filter leaves it out");
  assert.match(shown.html, /The filters leave out all 1 symbols found\.[^]*data-action="symbols:clear"/);
  await press("clear");
  shown = await waitForSymbols((now) => names(now).join() === "Scale", "it is back");
  assert.deepEqual([shown.state.query, shown.state.kinds], ["multiplies pass defines", []]);
  await set("query", "nosuchname");
  await waitForSymbols(({ html }) => html.includes("No symbol has all of these words"), "there is none");
  // The way of listing is kept for the next one, the search is not.
  await set("query", "");
  await press("byKind");
  await waitForSymbols(({ html }) => /<h3>Function · \d+<\/h3>[^]*<h3>Macro · \d+<\/h3>/.test(html), "the kinds are after each other");
  await press("byKind");
});

test("a chosen name shows its definitions and those of the pass, and leads to the code and the graph", async () => {
  const lines = (await vscode.workspace.openTextDocument(featuresShader())).getText().split("\n");
  await open(featuresShader(), lines.findIndex((line) => line.includes("Features.hlsl")));
  await vscode.commands.executeCommand("unityShader.openSymbols");
  await set("query", "Scale");
  await waitForSymbols((now) => names(now)[0] === "Scale", "it is found");
  await press("select", "function|Scale");
  const { detail, html } = await waitForSymbols((now) => now.detail?.name === "Scale" && now.detail.program !== null, "its definitions are shown");
  const at = (line: number) => detail!.definitions.findIndex((definition) => definition.file === HEADER && definition.line === line);
  // Another test's file can declare the name too, in a pass of its own.
  assert.deepEqual(detail!.definitions.filter(({ inPass }) => inPass).map(({ file, line }) => [file, line]), [[HEADER, 10], [HEADER, 15]]);
  assert.match(html, /In the shader you edit<\/h3><p>Features\.shader › [^<]* declares it\./);
  await press("open", String(at(15)));
  await editorAt("Features.hlsl", 15);
  await vscode.commands.executeCommand("unityShader.openSymbols");
  await press("graph", String(at(10)));
  const graph = await waitFor(async () => (await vscode.commands.executeCommand<ReturnType<Dashboard["shown"]>>("unityShader.dashboard")).graph,
    ({ state, files }) => state.pinned?.file === HEADER && files.length > 0, "the graph shows the way there");
  assert.equal(graph.state.scope, "pass");
});

test("a search in a tab of its own is not the dashboard's, and a name that is gone is told", async () => {
  const added = projectFile("Assets", "Shaders", "AddedSymbol.hlsl");
  await writeText(added, "float OnlyHere(float x) { return x; }\n");
  try {
    await vscode.commands.executeCommand("unityShader.openSymbols");
    await set("query", "OnlyHere");
    await waitForSymbols((now) => names(now).join() === "OnlyHere", "the new file is indexed");
    await press("select", "function|OnlyHere");
    await press("detach");
    await waitFor(tabs, ([first]) => first?.detail?.definitions.length === 1, "the tab has the symbol");
    await vscode.commands.executeCommand("workbench.action.moveEditorToNextGroup");
    await vscode.commands.executeCommand("unityShader.openSymbols");
    await set("query", "Colors");
    await waitForSymbols(({ state }) => state.query === "Colors", "the dashboard searches for another");
    assert.equal((await tabs())[0].state.query, "OnlyHere");
  } finally {
    await vscode.workspace.fs.delete(added);
  }
  const [gone] = await waitFor(tabs, ([first]) => first?.html.includes("does not declare this name any more") === true, "the tab tells that it is gone");
  assert.deepEqual([gone.state.selected, gone.found?.total], [{ name: "OnlyHere", kind: "function" }, 0]);
  await closeAll();
});

test("the quick search lists each definition and leaves the editor alone until one is chosen", async () => {
  await open(featuresShader(), 3);
  await vscode.commands.executeCommand("unityShader.findSymbol");
  await finder("scale");
  const rows = await waitFor(() => finder(), (now) => (now?.length ?? 0) > 1 && now![0].label.endsWith(" Scale"), "the definitions are listed");
  assert.deepEqual(rows!.flatMap(({ label, description }) => label.endsWith(" Scale") && description!.includes("Features.hlsl") ? [description] : []), ["Function · Assets · Features.hlsl:11", "Function · Assets · Features.hlsl:16"]);
  await vscode.commands.executeCommand("workbench.action.closeQuickOpen");
  await waitFor(() => finder(), (now) => now === null, "the list is closed");
  assert.deepEqual([vscode.window.activeTextEditor?.document.uri.path.endsWith("Features.shader"), vscode.window.activeTextEditor?.selection.active.line], [true, 3]);
  await vscode.commands.executeCommand("unityShader.findSymbolAgain");
  const [first] = (await waitFor(() => finder(), (now) => now?.[0]?.label.endsWith(" Scale") === true, "the last search is back"))!;
  await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
  const [, file, line] = / · (\S+):(\d+)$/.exec(first.description!)!;
  await editorAt(file, Number(line) - 1);
});

test("a hover leads to the name in the explorer, whatever was filtered there", async () => {
  await vscode.commands.executeCommand("unityShader.openSymbols");
  await set("addKind", "struct");
  await open(featuresHeader());
  const hovers = await waitFor(() => vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", featuresHeader(), new vscode.Position(10, 14)),
    (found) => found.some(({ contents }) => contents.some((content) => (content as vscode.MarkdownString).value?.includes("unityShader.showSymbol"))), "the hover has the link");
  const text = hovers.flatMap(({ contents }) => contents.map((content) => (content as vscode.MarkdownString).value)).join("\n");
  const [target] = JSON.parse(decodeURIComponent(/\[Details\]\(command:unityShader\.showSymbol\?([^)]*)\)/.exec(text)![1])) as [{ projectRoot: string }];
  assert.equal(target.projectRoot, workspaceFolder().uri.fsPath);
  await vscode.commands.executeCommand("unityShader.showSymbol", target);
  const { state } = await waitForSymbols((now) => now.detail?.name === "Scale", "the explorer shows it");
  assert.deepEqual([state.query, state.kinds, state.selected], ["Scale", [], { name: "Scale", kind: "function" }]);
  await closeAll();
});
