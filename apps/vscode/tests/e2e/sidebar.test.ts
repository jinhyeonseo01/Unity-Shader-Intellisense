// The sidebar on a shader with a keyword of its own and a group of two: what it
// shows, what its commands change, and what it leaves alone.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, groupOf, nodeOf, openShader, ROCK, SHADER_ID, sidebar, sidebarFile, statusItems, valuesOf, waitForSidebar } from "./sidebar";

const root = () => workspaceFolder().uri.fsPath;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chooses the nth entry of the open list, counted from the one it starts at. */
async function choose(downFromCurrent: number): Promise<void> {
  await pause(400);
  for (let step = 0; step < downFromCurrent; step++) await vscode.commands.executeCommand("workbench.action.quickOpenSelectNext");
  await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
}

test("the sidebar shows a keyword's value, its source and what a preview makes of it", async () => {
  await openShader();
  let shown = await sidebar();
  const rim = groupOf(shown, "_RIM")!;
  assert.deepEqual([rim.label, rim.checked, rim.description], ["_RIM", true, "New material: On"]);
  const detail = groupOf(shown, "_DETAIL_A")!;
  assert.deepEqual([detail.label, detail.checked, detail.command], ["Off: _DETAIL_A / _DETAIL_B", undefined, "unityShader.pickKeyword"]);
  assert.equal(nodeOf(shown.context, "shader:pass")?.label, "ForwardLit");
  assert.equal(nodeOf(shown.context, "shader:material")?.description, "Material, from the drawers in Properties");
  assert.equal(nodeOf(shown.context, "shader:preview"), undefined);
  shown = await waitForSidebar(({ context }) => nodeOf(context, "shader:problems")?.icon === "pass", "the pass is checked");

  assert.ok(await changePreview({ kind: "keywords", projectRoot: root(), shader: SHADER_ID, selections: [{ options: ["_RIM"], value: null }], follow: [] }));
  shown = await waitForSidebar((now) => groupOf(now, "_RIM")?.checked === false, "the check box follows the preview");
  assert.deepEqual(valuesOf(groupOf(shown, "_RIM")), ["Preview: Off", "New material: On"]);
  assert.deepEqual([shown.keywords.description, nodeOf(shown.context, "shader:preview")?.label], ["Preview 1", "Preview 1"]);
  await waitFor(statusItems, (status) => status.context?.text === "ForwardLit · Preview 1", "the status bar counts it");

  // The filter keeps what is previewed, and one line goes back alone.
  await vscode.commands.executeCommand("unityShader.showChangedKeywords");
  shown = await sidebar();
  assert.ok(groupOf(shown, "_RIM") && !groupOf(shown, "_DETAIL_A"));
  await vscode.commands.executeCommand("unityShader.revertValue", groupOf(shown, "_RIM"));
  shown = await waitForSidebar(({ keywords }) => keywords.nodes.length === 0, "nothing is previewed");
  assert.equal(shown.keywords.message, "No keyword is previewed.");
  await vscode.commands.executeCommand("unityShader.showAllKeywords");
  assert.ok(groupOf(await sidebar(), "_RIM")?.checked);
});

test("a keyword group and a preview are chosen and taken back with the keyboard, and a dismissed list changes nothing", async () => {
  const editor = await openShader();
  const before = editor.selection;
  // From "Off" to the group's second keyword.
  const picking = vscode.commands.executeCommand("unityShader.pickKeyword", groupOf(await sidebar(), "_DETAIL_A"));
  await choose(2);
  await picking;
  let shown = await waitForSidebar((now) => groupOf(now, "_DETAIL_A")?.label === "_DETAIL_B", "the group has the keyword");
  assert.deepEqual(valuesOf(groupOf(shown, "_DETAIL_A")), ["Preview, one of 2", "Default: Off"]);

  const dismissed = vscode.commands.executeCommand("unityShader.resetPreview");
  await pause(400);
  await vscode.commands.executeCommand("workbench.action.closeQuickOpen");
  await dismissed;
  assert.equal(groupOf(await sidebar(), "_DETAIL_A")?.label, "_DETAIL_B");
  assert.ok(vscode.window.activeTextEditor === editor && editor.selection.isEqual(before));

  const resetting = vscode.commands.executeCommand("unityShader.resetPreview");
  await choose(0);
  await resetting;
  shown = await waitForSidebar((now) => groupOf(now, "_DETAIL_A")?.label === "Off: _DETAIL_A / _DETAIL_B", "the shader is back to the project's values");
  assert.equal(nodeOf(shown.context, "shader:preview"), undefined);
});

test("a material of the project and saved keywords are the base a preview changes", async () => {
  await openShader();
  await waitForSidebar(({ context }) => nodeOf(context, "shader:materials")?.label === "1 materials use this shader", "the index counts the shader's materials");
  const projectRoot = root();
  assert.ok(await changePreview({ kind: "material", projectRoot, shader: SHADER_ID, material: ROCK }));
  let shown = await waitForSidebar(({ context }) => nodeOf(context, "shader:material")?.label === "Rock.mat", "the material is the shader's");
  assert.equal(groupOf(shown, "_RIM")!.description, "Default: Off");
  assert.equal(groupOf(shown, "_DETAIL_A")!.label, "_DETAIL_B");

  await changePreview({ kind: "keywords", projectRoot, shader: SHADER_ID, selections: [{ options: ["_RIM"], value: "_RIM" }], follow: [] });
  await waitForSidebar((now) => groupOf(now, "_RIM")?.checked === true, "the rim is previewed over the material");
  await vscode.commands.executeCommand("unityShader.savePreset", { value: { name: "Rock with rim" } });
  shown = await waitForSidebar((now) => nodeOf(now.context, "shader:material")?.label === "Rock with rim" && !nodeOf(now.context, "shader:preview"),
    "the saved keywords are the base, with nothing previewed");
  assert.equal(groupOf(shown, "_RIM")!.description, "Rock with rim: On");
  assert.equal(groupOf(shown, "_DETAIL_A")!.label, "_DETAIL_B");
  await changePreview({ kind: "material", projectRoot, shader: SHADER_ID, material: { kind: "new" } });
  await waitForSidebar(({ context }) => nodeOf(context, "shader:material")?.label === "New material", "the material is a new one again");
});

test("while a script is edited the sidebar keeps the last shader, locked", async () => {
  await openShader();
  const script = sidebarFile("Script.cs");
  await writeText(script, "class Script {}\n");
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(script));
  const shown = await waitForSidebar(({ context }) => nodeOf(context, "shader")?.icon === "lock", "the shader is locked");
  const shader = nodeOf(shown.context, "shader")!;
  assert.ok(shader.label === "Sidebar.shader" && shader.children!.filter(({ id }) => id !== "shader:problems" && id !== "shader:variants").every(({ command }) => command === undefined));
  assert.ok(groupOf(shown, "_RIM") && groupOf(shown, "_RIM")!.checked === undefined);
  // The project and its index stay in reach.
  assert.equal(nodeOf(shown.context, `project:${root()}:index`)?.command, "unityShader.resources.focus");
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});

test("the forms are drawn while they are open, and usage is asked for only then", async () => {
  await openShader();
  await vscode.commands.executeCommand("unityShader.environment.focus");
  await waitForSidebar(({ environment }) => environment.visible && environment.html.includes('data-key="platform"'), "the environment form shows the platform");
  await vscode.commands.executeCommand("unityShader.resources.focus");
  const { resources } = await waitForSidebar((shown) => shown.resources.visible && shown.resources.html.includes("Shader sources") && shown.resources.requests > 1,
    "the usage is read again while it is shown");
  assert.match(resources.html, /role="meter" aria-label="Analysis cache \(estimated\)"/);
  await vscode.commands.executeCommand("workbench.view.explorer");
  await waitForSidebar((shown) => !shown.resources.visible, "the sidebar is closed");
  const { requests } = (await sidebar()).resources;
  await pause(2_600);
  assert.equal((await sidebar()).resources.requests, requests);
});
