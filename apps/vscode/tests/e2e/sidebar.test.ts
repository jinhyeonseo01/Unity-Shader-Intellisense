// The sidebar on a shader with a keyword of its own and a group of two: what it
// shows, what its commands change, and what it leaves alone.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import {
  changePreview, fileOf, lockedOf, openShader, passOf, press, projectOf, ROCK, rowOf, setValue, SHADER_ID, sidebar, sidebarFile, statusItems, statusOf, tabOf, waitForSidebar,
} from "./sidebar";

const root = () => workspaceFolder().uri.fsPath;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chooses the nth entry of the open list, counted from the one it starts at. */
async function choose(downFromCurrent: number): Promise<void> {
  await pause(400);
  for (let step = 0; step < downFromCurrent; step++) await vscode.commands.executeCommand("workbench.action.quickOpenSelectNext");
  await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
}

test("the sidebar shows a keyword's value, its declaration and what a preview makes of it", async () => {
  await openShader();
  let shown = await sidebar();
  assert.deepEqual(rowOf(shown, "_RIM"), { label: "_RIM", value: "On", about: "", changed: false, locked: false });
  assert.deepEqual(rowOf(shown, "_DETAIL_A"), { label: "_DETAIL", value: "Off", about: "", changed: false, locked: false });
  assert.match(shown.shader.html, /<option value="_DETAIL_B">B<\/option>/);
  assert.match(shown.shader.html, /title="#pragma shader_feature_local _ _RIM\nAssets\/Sidebar\/Sidebar\.shader:12\nNew material: On"/);
  assert.deepEqual([passOf(shown), tabOf(shown, "keywords"), tabOf(shown, "material")], ["ForwardLit", "1 on", "New material"]);
  await waitForSidebar((now) => statusOf(now, "problems")?.kind === "ok", "the pass is checked");

  await setValue("group:_ _RIM", false);
  shown = await waitForSidebar((now) => rowOf(now, "_RIM")?.value === "Off", "the switch follows the preview");
  assert.deepEqual(rowOf(shown, "_RIM"), { label: "_RIM", value: "Off", about: "Originally On Revert", changed: true, locked: false });
  await waitFor(statusItems, (status) => status.context?.text === "ForwardLit · Preview 1", "the status bar counts it");
  await setValue("group:_ _DETAIL_A _DETAIL_B", "_DETAIL_B");
  await waitForSidebar((now) => rowOf(now, "_DETAIL_A")?.value === "B" && now.shader.html.includes("Undo changes (2)"), "the group has the keyword");

  // One line goes back alone, then all of them.
  await press("revertKeywords", "_RIM");
  await waitForSidebar((now) => rowOf(now, "_RIM")?.changed === false && rowOf(now, "_DETAIL_A")!.changed, "the first is back");
  await press("resetKeywords");
  await waitForSidebar((now) => !rowOf(now, "_DETAIL_A")!.changed, "nothing is previewed");
});

test("the advanced list has every keyword, and those of one group as one choice", async () => {
  await openShader();
  await setValue("advanced", true);
  let shown = await waitForSidebar((now) => rowOf(now, "_SHADOWS_SOFT") !== undefined, "Unity's keywords are listed");
  const details = "one:_DETAIL_A _DETAIL_B";
  const shadows = "one:_SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH";
  assert.deepEqual([rowOf(shown, "_DETAIL_B"), rowOf(shown, "_RIM")!.value, rowOf(shown, "_SHADOWS_SOFT_HIGH")!.about],
    [{ label: "_DETAIL", value: "Auto", about: "one at a time", changed: false, locked: false }, "Auto", "not declared"]);
  // One radio button of a choice is on at a time: they share a name.
  assert.equal(shown.shader.html.split(`name="${details}"`).length - 1, 4);
  await setValue(details, "_DETAIL_B");
  await waitForSidebar((now) => rowOf(now, "_DETAIL_A")!.value === "_DETAIL_B", "one is on");
  await setValue(details, "_DETAIL_A");
  await waitForSidebar((now) => rowOf(now, "_DETAIL_A")!.value === "_DETAIL_A", "the other one takes its place");
  await setValue(details, "@off");
  await waitForSidebar((now) => rowOf(now, "_DETAIL_A")!.value === "Off" && rowOf(now, "_DETAIL_A")!.changed, "neither is on");
  await setValue(details, "@auto");
  await waitForSidebar((now) => rowOf(now, "_DETAIL_A")!.value === "Auto" && !rowOf(now, "_DETAIL_A")!.changed, "the material decides again");
  await setValue("one:_RIM", "@off");
  await setValue(shadows, "_SHADOWS_SOFT_HIGH");
  shown = await waitForSidebar((now) => rowOf(now, "_SHADOWS_SOFT")!.value === "_SHADOWS_SOFT_HIGH", "a keyword of other passes is kept");
  assert.equal(rowOf(shown, "_RIM")!.value, "Off");
  await setValue("advanced", false);
  shown = await waitForSidebar((now) => rowOf(now, "_RIM")!.label === "_RIM" && rowOf(now, "_DETAIL_A")!.value === "Off", "the groups of the pass are listed again");
  assert.ok(rowOf(shown, "_SHADOWS_SOFT_HIGH")!.changed);
  await press("resetKeywords");
  await waitForSidebar((now) => !rowOf(now, "_SHADOWS_SOFT_HIGH") && rowOf(now, "_RIM")!.value === "On", "all are back");
});

test("a keyword group and a preview are chosen and taken back with the keyboard, and a dismissed list changes nothing", async () => {
  const editor = await openShader();
  const before = editor.selection;
  // The list of keywords, then from "Off" to the group's second keyword.
  const picking = vscode.commands.executeCommand("unityShader.pickKeyword");
  await choose(1);
  await choose(2);
  await picking;
  const shown = await waitForSidebar((now) => rowOf(now, "_DETAIL_A")?.value === "B", "the group has the keyword");
  assert.equal(rowOf(shown, "_DETAIL_A")!.about, "Originally Off Revert");

  const dismissed = vscode.commands.executeCommand("unityShader.resetPreview");
  await pause(400);
  await vscode.commands.executeCommand("workbench.action.closeQuickOpen");
  await dismissed;
  assert.equal(rowOf(await sidebar(), "_DETAIL_A")?.value, "B");
  assert.ok(vscode.window.activeTextEditor === editor && editor.selection.isEqual(before));

  const resetting = vscode.commands.executeCommand("unityShader.resetPreview");
  await choose(0);
  await resetting;
  await waitForSidebar((now) => rowOf(now, "_DETAIL_A")?.value === "Off", "the shader is back to the project's values");
  assert.equal((await statusItems()).context?.text, "ForwardLit");
});

test("a material of the project and saved keywords are the base a preview changes", async () => {
  await openShader();
  await waitForSidebar(({ shader }) => shader.html.includes("Assets/Sidebar/Rock.mat"), "the index lists the shader's materials");
  const projectRoot = root();
  await setValue("material", `project:${ROCK.kind === "project" && ROCK.guid}:2100000`);
  let shown = await waitForSidebar((now) => tabOf(now, "material") === "Rock.mat", "the material is the shader's");
  assert.deepEqual([rowOf(shown, "_RIM")!.value, rowOf(shown, "_DETAIL_A")!.value], ["Off", "B"]);

  await changePreview({ kind: "keywords", projectRoot, shader: SHADER_ID, selections: [{ options: ["_RIM"], value: "_RIM" }], follow: [] });
  await waitForSidebar((now) => rowOf(now, "_RIM")?.value === "On", "the rim is previewed over the material");
  await vscode.commands.executeCommand("unityShader.savePreset", "Rock with rim");
  shown = await waitForSidebar((now) => tabOf(now, "material") === "Rock with rim" && rowOf(now, "_RIM")?.changed === false,
    "the saved keywords are the base, with nothing previewed");
  assert.deepEqual([rowOf(shown, "_RIM")!.value, rowOf(shown, "_DETAIL_A")!.value], ["On", "B"]);
  await changePreview({ kind: "material", projectRoot, shader: SHADER_ID, material: { kind: "new" } });
  await waitForSidebar((now) => tabOf(now, "material") === "New material", "the material is a new one again");
});

test("saved keywords go to another shader through a file", async () => {
  await openShader();
  const file = sidebarFile("shared.json").fsPath;
  const preset = { id: "of-another-project", name: "Shared", shader: "Assets/Elsewhere.shader", keywords: ["_RIM"], selections: [{ options: ["_DETAIL_A", "_DETAIL_B"], value: "_DETAIL_B" }] };
  const saved = async () => (await sidebar()).shader.html.match(/value="saved:[^"]*"/g)?.length ?? 0;
  const before = await saved();
  // Damaged: a value that is none of its options.
  const damaged = { ...preset, selections: [{ options: ["_DETAIL_A"], value: "_DETAIL_B" }] };
  await writeText(sidebarFile("shared.json"), JSON.stringify({ format: "unity-shader-presets", version: 1, presets: [preset, damaged] }));
  await vscode.commands.executeCommand("unityShader.importPresets", file);
  assert.equal(await saved(), before);

  await writeText(sidebarFile("shared.json"), JSON.stringify({ format: "unity-shader-presets", version: 1, presets: [preset] }));
  const importing = vscode.commands.executeCommand("unityShader.importPresets", file);
  // The project has no such shader: the one in use is offered first. Then the list of presets.
  await pause(1_000);
  await choose(0);
  await pause(1_000);
  await choose(0);
  await importing;
  await setValue("material", "saved:of-another-project");
  const shown = await waitForSidebar((now) => tabOf(now, "material") === "Shared", "the imported keywords are the base");
  assert.deepEqual([rowOf(shown, "_RIM")!.value, rowOf(shown, "_DETAIL_A")!.value], ["On", "B"]);

  const exporting = vscode.commands.executeCommand("unityShader.exportPresets", file);
  await choose(0);
  await exporting;
  const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(sidebarFile("shared.json")));
  assert.deepEqual(JSON.parse(text).presets.find(({ name }: { name: string }) => name === "Shared"), { ...preset, shader: SHADER_ID });
  assert.ok(!text.includes(JSON.stringify(root()).slice(1, -1)));
  await press("deletePreset", "of-another-project");
  await waitForSidebar((now) => tabOf(now, "material") === "New material", "the material is a new one again");
});

test("the shader panel is in the secondary side bar while its tab there is shown, unless the setting is off", async () => {
  await openShader();
  const run = (command: string) => vscode.commands.executeCommand(command);
  const setting = (value: boolean | undefined) => vscode.workspace.getConfiguration("unityShader").update("shaderPanel.secondarySideBar", value, vscode.ConfigurationTarget.Global);
  const at = (view: string, when: string) => waitForSidebar(({ shader }) => shader.place === `unityShader.${view}`, `the panel is seen ${when}`);
  await run("unityShader.shader.focus");
  await at("shader", "on the left");
  try {
    await run("unityShader.shaderSide.focus");
    assert.equal(fileOf(await at("shaderSide", "on the right")), "Sidebar.shader");
    // The status bar's item shows the one that is there.
    await run("workbench.action.focusActiveEditorGroup");
    await run("unityShader.showShaderPanel");
    await pause(200);
    await at("shaderSide", "on the right still");
    await run("workbench.action.closeAuxiliaryBar");
    await at("shader", "on the left again");
    await run("unityShader.shaderSide.focus");
    await at("shaderSide", "on the right again");
    await setting(false);
    await at("shader", "on the left without the setting");
  } finally {
    await setting(undefined);
    await run("workbench.action.closeAuxiliaryBar");
  }
});

test("while a script is edited the sidebar keeps the last shader, locked", async () => {
  await openShader();
  const script = sidebarFile("Script.cs");
  await writeText(script, "class Script {}\n");
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(script));
  const shown = await waitForSidebar(lockedOf, "the shader is locked");
  assert.equal(fileOf(shown), "Sidebar.shader");
  assert.match(shown.shader.html, /data-action="pickPass"[^>]* disabled>/);
  assert.ok(rowOf(shown, "_RIM")?.locked && !shown.shader.html.includes('data-action="savePreset"'));
  // What a control sends then changes nothing.
  await setValue("group:_ _RIM", false);
  await pause(200);
  assert.equal(rowOf(await sidebar(), "_RIM")?.value, "On");
  // Opening the output changes nothing, so it still works: at the line the shader was left at.
  await press("preprocessed");
  // VS Code shows the editor a moment before it moves the cursor to that line.
  const output = async () => vscode.window.visibleTextEditors.find(({ document }) => document.uri.scheme === "unity-shader-preprocessed");
  await waitFor(output, (editor) => editor !== undefined && /half4 frag\(\)/.test(editor.document.lineAt(editor.selection.active.line).text),
    "the preprocessed output is shown at the line");
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
  // The project and its index stay in reach.
  assert.match(shown.shader.html, /data-action="resources"/);
  await waitForSidebar((now) => /Shader index ready/.test(projectOf(now, root())), "the project's index is shown");
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});
