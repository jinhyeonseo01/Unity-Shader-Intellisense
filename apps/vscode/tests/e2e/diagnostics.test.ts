// Diagnostics and dimmed inactive code on the fixture's Features.shader and
// the header it includes, after edits of either, a change on disk of a
// package file the shader reads, and changes of their settings and of the
// project's URP settings.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { DrawnInactiveCode } from "../../src/inactive-code";
import { activateExtension, colorsHeader, featuresHeader, featuresShader, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { openSidebar, setValue, waitForSidebar } from "./sidebar";

const drawnOver = (uri: vscode.Uri) => () => vscode.commands.executeCommand<DrawnInactiveCode | null>("unityShader.inactiveCode", uri.toString());

/** The document's diagnostics as `code line`, 1-based. */
const problems = (uri: vscode.Uri) => async () =>
  vscode.languages.getDiagnostics(uri).map((diagnostic) => `${String(diagnostic.code)} ${diagnostic.range.start.line + 1}`);

async function edit(uri: vscode.Uri, change: (edit: vscode.WorkspaceEdit, uri: vscode.Uri) => void): Promise<void> {
  const workspaceEdit = new vscode.WorkspaceEdit();
  change(workspaceEdit, uri);
  assert.ok(await vscode.workspace.applyEdit(workspaceEdit), `${uri.path} takes the edit`);
}

test("inactive branches are dimmed as the unityShader.inactiveCode settings say", async () => {
  await activateExtension();
  await vscode.workspace.openTextDocument(featuresShader());
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresHeader()));
  // Line 5, `#define FEATURE_REAL half`: the pass does not define FEATURE_HALF.
  const branch: [number, number, number, number] = [4, 0, 4, "#define FEATURE_REAL half".length];
  // The names tested where they are not defined too: the include guard's, and one that is defined nowhere.
  const guard: [number, number, number, number] = [0, "#ifndef ".length, 0, "#ifndef FEATURES_INCLUDED".length];
  const tested: [number, number, number, number] = [3, "#if defined(".length, 3, "#if defined(FEATURE_HALF".length];
  const dimmed = [branch, guard, tested];
  await waitFor(drawnOver(featuresHeader()), (drawn) => JSON.stringify(drawn?.ranges) === JSON.stringify(dimmed), "the FEATURE_HALF branch is dimmed");
  assert.deepEqual((await drawnOver(featuresHeader())())?.style, { opacity: "0.5" });

  const settings = () => vscode.workspace.getConfiguration("unityShader.inactiveCode");
  try {
    await settings().update("opacity", 0.25, vscode.ConfigurationTarget.Global);
    await waitFor(drawnOver(featuresHeader()), (drawn) => drawn?.style.opacity === "0.25", "the branch takes the opacity setting");
    await settings().update("background", true, vscode.ConfigurationTarget.Global);
    const drawn = await waitFor(drawnOver(featuresHeader()), (shown) => shown?.style.backgroundColor !== undefined, "the branch takes the background");
    assert.deepEqual(drawn, { ranges: dimmed, style: { backgroundColor: "unityShader.inactiveCodeBackground" } });

    // The switch of the sidebar and the command change one setting.
    await openSidebar();
    const switched = (on: boolean) => waitForSidebar(({ shader: { html } }) => new RegExp(`data-key="dims"[^>]* checked`).test(html) === on, `the switch is ${on ? "on" : "off"}`);
    await switched(true);
    await setValue("dims", false);
    await waitFor(drawnOver(featuresHeader()), (shown) => shown === null, "nothing is dimmed");
    await switched(false);
    assert.equal(settings().get("enabled"), false);
    await vscode.commands.executeCommand("unityShader.toggleInactiveCode");
    await waitFor(drawnOver(featuresHeader()), (shown) => JSON.stringify(shown?.ranges) === JSON.stringify(dimmed), "it is dimmed again");
    await switched(true);
  } finally {
    await settings().update("enabled", undefined, vscode.ConfigurationTarget.Global);
    await settings().update("opacity", undefined, vscode.ConfigurationTarget.Global);
    await settings().update("background", undefined, vscode.ConfigurationTarget.Global);
  }
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});

test("shaders are analyzed under the project's URP settings, read again when they change", async () => {
  await activateExtension();
  const file = projectFile("Assets", "Shaders", "Layers.shader");
  const lines = ["            #if defined(_LIGHT_LAYERS)", "            float layers;", "            #endif"];
  const shader = ['Shader "Examples/Layers"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM"];
  shader.push("            #pragma multi_compile _ _LIGHT_LAYERS", ...lines, "            ENDHLSL", "        }", "    }", "}");
  // One quality level whose URP Asset turns Rendering Layers on or off.
  const guid = "4e5b7a9c1d3f5b7e9a1c3e5d7b9f1a3c";
  const settings = projectFile("Assets", "Settings");
  const quality = projectFile("ProjectSettings", "QualitySettings.asset");
  const asset = projectFile("Assets", "Settings", "Test_RPAsset.asset");
  const urpAsset = (layers: number) => ["%YAML 1.1", "--- !u!114 &11400000", "MonoBehaviour:",
    "  m_Script: {fileID: 11500000, guid: bf2edee5c58d82540a51f03df9d42094, type: 3}", `  m_SupportsLightLayers: ${layers}`, ""].join("\n");
  await writeText(file, shader.join("\n"));
  try {
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
    // No quality settings: the Built-in Render Pipeline, where `_LIGHT_LAYERS` stays off.
    const off = [[9, 0, 9, lines[1].length], [8, 24, 8, 37]];
    const dimmed = (expected: number[][]) => (drawn: DrawnInactiveCode | null) => JSON.stringify(drawn?.ranges) === JSON.stringify(expected);
    await waitFor(drawnOver(file), dimmed(off), "the branch is dimmed");
    await writeText(projectFile("Assets", "Settings", "Test_RPAsset.asset.meta"), `fileFormatVersion: 2\nguid: ${guid}\n`);
    await writeText(asset, urpAsset(1));
    await writeText(quality, ["%YAML 1.1", "--- !u!47 &1", "QualitySettings:", "  m_CurrentQuality: 0", "  m_QualitySettings:",
      "  - serializedVersion: 5", "    name: Test", `    customRenderPipeline: {fileID: 11400000, guid: ${guid}, type: 2}`, ""].join("\n"));
    await waitFor(drawnOver(file), dimmed([]), "the branch is active under the project's URP Asset");
    await writeText(asset, urpAsset(0));
    await waitFor(drawnOver(file), dimmed(off), "the branch is dimmed once the asset turns Rendering Layers off");
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
  } finally {
    await vscode.workspace.fs.delete(file);
    await vscode.workspace.fs.delete(settings, { recursive: true });
    await vscode.workspace.fs.delete(quality);
  }
});

test("diagnostics follow edits of a header and of the shader that hosts it, and their setting", async () => {
  await activateExtension();
  const shader = await vscode.workspace.openTextDocument(featuresShader());
  const header = await vscode.workspace.openTextDocument(featuresHeader());

  // An unknown type before the header's last `#endif` (line 21).
  await edit(featuresHeader(), (change, uri) => change.insert(uri, new vscode.Position(20, 0), "Unknown broken;\n"));
  await waitFor(problems(featuresHeader()), (list) => list.includes("HLSL_UNKNOWN_TYPE 21"), "the header reports the unknown type");
  const [unknown] = vscode.languages.getDiagnostics(featuresHeader()).filter((diagnostic) => diagnostic.code === "HLSL_UNKNOWN_TYPE");
  assert.equal(unknown.severity, vscode.DiagnosticSeverity.Error);
  assert.equal(unknown.source, "unity-shader");

  // The switch hides them in this window, and the setting for good.
  const listed = (count: number, what: string) => waitFor(async () => (await problems(featuresHeader())()).length, (now) => now === count, what);
  const setting = (value: boolean | undefined) => vscode.workspace.getConfiguration("unityShader.diagnostics").update("enabled", value, vscode.ConfigurationTarget.Global);
  await vscode.window.showTextDocument(header);
  await openSidebar();
  await setValue("problems", false);
  await listed(0, "the switch hides the problem");
  await waitForSidebar(({ shader: { html } }) => html.includes("Errors and warnings are hidden"), "the sidebar says so");
  await vscode.commands.executeCommand("unityShader.toggleProblems");
  await listed(1, "the command shows it again");
  try {
    await setting(false);
    await listed(0, "the setting hides it");
  } finally {
    await setting(undefined);
  }
  await listed(1, "it is back with the setting");
  await edit(featuresHeader(), (change, uri) => change.delete(uri, new vscode.Range(20, 0, 21, 0)));
  await waitFor(problems(featuresHeader()), (list) => list.length === 0, "the fixed header reports nothing");

  // The header reads FEATURE_SCALE from its host pass: taking it out of the shader reaches the header.
  const define = shader.lineAt(29).range;
  assert.equal(shader.getText(define).trim(), "#define FEATURE_SCALE 2.0");
  const defineText = shader.getText(define);
  await edit(featuresShader(), (change, uri) => change.delete(uri, define));
  await waitFor(
    problems(featuresHeader()),
    (list) => JSON.stringify(list) === JSON.stringify(["HLSL_UNRESOLVED 13", "HLSL_UNRESOLVED 18"]),
    "the header misses FEATURE_SCALE",
  );
  const severities = async () => vscode.languages.getDiagnostics(featuresHeader()).map(({ severity }) => severity);
  assert.deepEqual(await severities(), Array(2).fill(vscode.DiagnosticSeverity.Warning));
  const settings = () => vscode.workspace.getConfiguration("unityShader.diagnostics");
  try {
    await settings().update("unresolved", "error", vscode.ConfigurationTarget.Global);
    await waitFor(severities, (list) => list.length === 2 && list.every((severity) => severity === vscode.DiagnosticSeverity.Error), "the setting makes them errors");
  } finally {
    await settings().update("unresolved", undefined, vscode.ConfigurationTarget.Global);
  }
  await edit(featuresShader(), (change, uri) => change.insert(uri, define.start, defineText));
  await waitFor(problems(featuresHeader()), (list) => list.length === 0, "the header has FEATURE_SCALE again");

  for (const document of [shader, header]) {
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  }
});

test("a change on disk to a file a shader reads reaches its diagnostics", async () => {
  await activateExtension();
  await vscode.workspace.openTextDocument(featuresShader());
  const colors = new TextDecoder().decode(await vscode.workspace.fs.readFile(colorsHeader()));
  try {
    await writeText(colorsHeader(), colors.replace("Grayscale", "Desaturate"));
    // Line 48: `surface.albedo = Grayscale(...)`.
    await waitFor(problems(featuresShader()), (list) => list.includes("HLSL_UNRESOLVED 48"), "the shader misses Grayscale");
  } finally {
    await writeText(colorsHeader(), colors);
  }
  // Line 11 stays: the ShadowCaster pass includes Features.hlsl without the FEATURE_SCALE that it needs.
  await waitFor(problems(featuresShader()), (list) => list.join() === "HLSL_HEADER_NEEDS 11", "the shader finds Grayscale again");
});
