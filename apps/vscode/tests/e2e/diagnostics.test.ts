// Diagnostics and dimmed inactive code on the fixture's Features.shader and
// the header it includes, after edits of either, a change on disk of a
// package file the shader reads, and changes of their settings.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { DrawnInactiveCode } from "../../src/inactive-code";
import { activateExtension, colorsHeader, featuresHeader, featuresShader, writeText } from "./extension";
import { test, waitFor } from "./harness";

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
  await waitFor(drawnOver(featuresHeader()), (drawn) => JSON.stringify(drawn?.ranges) === JSON.stringify([branch]), "the FEATURE_HALF branch is dimmed");
  assert.deepEqual((await drawnOver(featuresHeader())())?.style, { opacity: "0.5" });

  const settings = () => vscode.workspace.getConfiguration("unityShader.inactiveCode");
  try {
    await settings().update("opacity", 0.25, vscode.ConfigurationTarget.Global);
    await waitFor(drawnOver(featuresHeader()), (drawn) => drawn?.style.opacity === "0.25", "the branch takes the opacity setting");
    await settings().update("background", true, vscode.ConfigurationTarget.Global);
    const drawn = await waitFor(drawnOver(featuresHeader()), (shown) => shown?.style.backgroundColor !== undefined, "the branch takes the background");
    assert.deepEqual(drawn, { ranges: [branch], style: { backgroundColor: "unityShader.inactiveCodeBackground" } });
  } finally {
    await settings().update("opacity", undefined, vscode.ConfigurationTarget.Global);
    await settings().update("background", undefined, vscode.ConfigurationTarget.Global);
  }
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});

test("diagnostics follow edits of a header and of the shader that hosts it", async () => {
  await activateExtension();
  const shader = await vscode.workspace.openTextDocument(featuresShader());
  const header = await vscode.workspace.openTextDocument(featuresHeader());

  // An unknown type before the header's last `#endif` (line 21).
  await edit(featuresHeader(), (change, uri) => change.insert(uri, new vscode.Position(20, 0), "Unknown broken;\n"));
  await waitFor(problems(featuresHeader()), (list) => list.includes("HLSL_UNKNOWN_TYPE 21"), "the header reports the unknown type");
  const [unknown] = vscode.languages.getDiagnostics(featuresHeader()).filter((diagnostic) => diagnostic.code === "HLSL_UNKNOWN_TYPE");
  assert.equal(unknown.severity, vscode.DiagnosticSeverity.Error);
  assert.equal(unknown.source, "unity-shader");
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
  await edit(featuresShader(), (change, uri) => change.insert(uri, define.start, defineText));
  await waitFor(problems(featuresHeader()), (list) => list.length === 0, "the header has FEATURE_SCALE again");

  for (const document of [shader, header]) {
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  }
});

test("a name with no declaration is reported as unityShader.diagnostics.unresolved says", async () => {
  await activateExtension();
  const shader = await vscode.workspace.openTextDocument(featuresShader());
  const header = await vscode.workspace.openTextDocument(featuresHeader());
  // Without FEATURE_SCALE in its host pass, the header has two names with no declaration.
  await edit(featuresShader(), (change, uri) => change.delete(uri, shader.lineAt(29).range));
  const severities = async () =>
    vscode.languages.getDiagnostics(featuresHeader()).filter((diagnostic) => diagnostic.code === "HLSL_UNRESOLVED").map((diagnostic) => diagnostic.severity);
  const twice = (severity: vscode.DiagnosticSeverity) => (list: vscode.DiagnosticSeverity[]) => JSON.stringify(list) === JSON.stringify([severity, severity]);
  await waitFor(severities, twice(vscode.DiagnosticSeverity.Warning), "warnings by default");

  const settings = () => vscode.workspace.getConfiguration("unityShader.diagnostics");
  try {
    await settings().update("unresolved", "error", vscode.ConfigurationTarget.Global);
    await waitFor(severities, twice(vscode.DiagnosticSeverity.Error), "errors");
    await settings().update("unresolved", "off", vscode.ConfigurationTarget.Global);
    await waitFor(severities, (list) => list.length === 0, "not reported");
  } finally {
    await settings().update("unresolved", undefined, vscode.ConfigurationTarget.Global);
  }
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
  await waitFor(problems(featuresShader()), (list) => list.length === 0, "the shader finds Grayscale again");
});
