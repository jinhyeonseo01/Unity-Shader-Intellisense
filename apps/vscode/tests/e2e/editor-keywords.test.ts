// Keywords inside the editor, on the shader of the sidebar's tests: every way
// to change one gives the same preview, and what is shown follows it.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, openShader, rowOf, SHADER_ID, sidebar, sidebarFile, waitForSidebar } from "./sidebar";

const RIM_PRAGMA = 11;
const DETAIL_PRAGMA = 12;
const all = new vscode.Range(0, 0, 1_000, 0);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Shown = { line: number; text: string; command?: vscode.Command };

async function hints(uri: vscode.Uri): Promise<Shown[]> {
  const found = await vscode.commands.executeCommand<vscode.InlayHint[]>("vscode.executeInlayHintProvider", uri, all);
  return found.map(({ position, label }) => {
    const parts = label as vscode.InlayHintLabelPart[];
    return { line: position.line, text: parts.map(({ value }) => value).join(""), command: parts[0].command };
  });
}
const waitForHints = (uri: vscode.Uri, expected: [number, string][]) =>
  waitFor(() => hints(uri), (found) => JSON.stringify(found.map(({ line, text }) => [line, text])) === JSON.stringify(expected), `the hints are ${JSON.stringify(expected)}`);

const actions = async (uri: vscode.Uri, line: number, character: number) =>
  (await vscode.commands.executeCommand<vscode.CodeAction[]>("vscode.executeCodeActionProvider", uri, new vscode.Range(line, character, line, character)))
    .filter(({ title }) => title.startsWith("Preview:"));
const hover = async (uri: vscode.Uri, line: number, character: number) =>
  (await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, new vscode.Position(line, character)))
    .flatMap(({ contents }) => contents.map((content) => (content as vscode.MarkdownString).value)).join("\n");
/** Follows a link of a hover as a click on it does: VS Code parses it as a URI and decodes its query once more. */
const follow = (markdown: string, title: string) => {
  const { path: command, query } = vscode.Uri.parse(markdown.split(`[${title}](`)[1].split(")")[0]);
  return vscode.commands.executeCommand(command, ...JSON.parse(decodeURIComponent(query)));
};
const run = ({ command, arguments: args = [] }: vscode.Command) => vscode.commands.executeCommand(command, ...args);

const reset = () => changePreview({ kind: "keywords", projectRoot: workspaceFolder().uri.fsPath, shader: SHADER_ID, selections: [], follow: ["_RIM", "_DETAIL_A", "_DETAIL_B"] });

test("keyword groups say their value at their #pragma, and a hint, an action and a hover change it as the sidebar does", async () => {
  const { document: { uri } } = await openShader();
  await reset();
  await waitForHints(uri, [[RIM_PRAGMA, "◂ On"], [DETAIL_PRAGMA, "◂ Off"]]);
  const lenses = await vscode.commands.executeCommand<vscode.CodeLens[]>("vscode.executeCodeLensProvider", uri);
  assert.deepEqual(lenses.map(({ range, command }) => [range.start.line, command?.title]), [[5, "ForwardLit"], [5, "Variant report (up to 12 variants)"]]);

  const pragma = "            #pragma shader_feature_local _ ";
  const choices = await actions(uri, DETAIL_PRAGMA, pragma.length + 1);
  assert.deepEqual(choices.map(({ title, edit }) => [title, edit]), [["Preview: turn on _DETAIL_A", undefined], ["Preview: turn on _DETAIL_B", undefined]]);
  await run(choices[1].command!);
  await waitForHints(uri, [[RIM_PRAGMA, "◂ On"], [DETAIL_PRAGMA, "◂ _DETAIL_B · Preview"]]);
  await waitForSidebar((now) => rowOf(now, "_DETAIL_B")?.value === "B" && rowOf(now, "_DETAIL_B")!.changed, "the sidebar shows it");
  assert.deepEqual((await actions(uri, DETAIL_PRAGMA, pragma.length + "_DETAIL_A ".length + 1)).map(({ title }) => title),
    ["Preview: turn on _DETAIL_A", "Preview: go back to Default: Off"]);

  assert.match(await hover(uri, DETAIL_PRAGMA, pragma.length + 1), /^`_DETAIL_A` · off\n[^]*`#pragma shader_feature_local _ _DETAIL_A _DETAIL_B`/);
  const text = await hover(uri, RIM_PRAGMA, "            #pragma shader_feature_local _".length);
  assert.match(text, /`_RIM` · on\n/);
  assert.match(text, /#pragma shader_feature_local _RIM[^]*\[Sidebar\.shader:12\]/);
  assert.equal(await follow(text, "Turn off in the preview"), true);
  await waitForHints(uri, [[RIM_PRAGMA, "◂ Off · Preview"], [DETAIL_PRAGMA, "◂ _DETAIL_B · Preview"]]);
  await follow(await hover(uri, RIM_PRAGMA, "            #pragma shader_feature_local _".length), "Turn on in the preview");
  await waitForHints(uri, [[RIM_PRAGMA, "◂ On"], [DETAIL_PRAGMA, "◂ _DETAIL_B · Preview"]]);

  // The hint opens the group's list; what is chosen there leaves the cursor where it was.
  const editor = vscode.window.activeTextEditor!;
  const before = editor.selection;
  const picking = run((await hints(uri))[1].command!);
  await pause(400);
  await vscode.commands.executeCommand("workbench.action.quickOpenSelectPrevious");
  await vscode.commands.executeCommand("workbench.action.quickOpenSelectPrevious");
  await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
  await picking;
  await waitForHints(uri, [[RIM_PRAGMA, "◂ On"], [DETAIL_PRAGMA, "◂ Off"]]);
  assert.ok(vscode.window.activeTextEditor === editor && editor.selection.isEqual(before) && !editor.document.isDirty);
});

test("a skipped branch is turned on from its hint, its action and its hover, and says so when no keyword does", async () => {
  await openShader();
  await reset();
  const { uri } = await vscode.workspace.openTextDocument(sidebarFile("Sidebar.hlsl"));
  await vscode.window.showTextDocument(uri);
  // While _RIM is on, no keyword more turns on what follows its #elif.
  await waitFor(() => hover(uri, 5, 6), (text) => /No keywords this pass declares were found/.test(text), "the hover says why the branch stays off");
  assert.deepEqual(await hints(uri), []);
  assert.deepEqual(await actions(uri, 5, 6), []);

  await run((await waitFor(() => actions(uri, 2, 14), ({ length }) => length === 1, "the condition's keyword has an action"))[0].command!);
  let shown = await waitForHints(uri, [[2, "◂ +_RIM"], [4, "◂ +_DETAIL_B"]]);
  assert.match(await hover(uri, 5, 6), /\[Turn on in the preview\]\(command:unityShader\.changePreview\?[^)]*\) \(`\+_DETAIL_B`\)/);
  // The directive that starts a branch has the link too, but not beside a keyword's own. Only the view of the change has it.
  await waitFor(() => hover(uri, 2, 1), (text) => /^\[Turn on this section in the preview\]\(command:unityShader\.changePreview\?[^)]*\) \(`\+_RIM`\)/.test(text), "the directive has the link");
  // Between two skipped branches it is skipped with them.
  assert.match(await hover(uri, 4, 1), /^This line is skipped\.[^]*\[Turn on in the preview\]\(command:unityShader\.changePreview\?[^)]*\) \(`\+_DETAIL_B`\)/);
  assert.deepEqual((await actions(uri, 5, 6)).map(({ title }) => title), ["Preview: turn on this section (+_DETAIL_B)"]);
  await run(shown[1].command!);
  await waitForHints(uri, [[2, "◂ +_RIM"]]);

  // The branch hints follow their setting.
  const settings = vscode.workspace.getConfiguration("unityShader.inlayHints");
  await settings.update("inactiveBranches", "off", vscode.ConfigurationTarget.Global);
  await waitForHints(uri, []);
  await settings.update("inactiveBranches", undefined, vscode.ConfigurationTarget.Global);
  shown = await waitForHints(uri, [[2, "◂ +_RIM"]]);
  // _RIM is on without the preview, so this takes its change back.
  await run(shown[0].command!);
  await waitForHints(uri, []);
  assert.equal(rowOf(await sidebar(), "_RIM")!.value, "On");
  await reset();
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});
