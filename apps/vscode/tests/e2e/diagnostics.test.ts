// Diagnostics and dimmed inactive code on the fixture's Features.shader and
// the header it includes, after edits of either and a change on disk of a
// package file the shader reads.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";

const shaderUri = () => vscode.Uri.joinPath(workspaceFolder().uri, "Assets", "Shaders", "Features.shader");
const headerUri = () => vscode.Uri.joinPath(workspaceFolder().uri, "Assets", "Shaders", "Features.hlsl");
const colorsUri = () => vscode.Uri.joinPath(workspaceFolder().uri, "Packages", "com.example.shaders", "ShaderLibrary", "Colors.hlsl");

type Drawn = { ranges: [number, number, number, number][]; style: { opacity?: string; backgroundColor?: string } } | null;
const drawnOver = (uri: vscode.Uri) => () => vscode.commands.executeCommand<Drawn>("unityShader.inactiveCode", uri.toString());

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
  await vscode.workspace.openTextDocument(shaderUri());
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(headerUri()));
  // Line 5, `#define FEATURE_REAL half`: the pass does not define FEATURE_HALF.
  const branch: [number, number, number, number] = [4, 0, 4, "#define FEATURE_REAL half".length];
  await waitFor(drawnOver(headerUri()), (drawn) => JSON.stringify(drawn?.ranges) === JSON.stringify([branch]), "the FEATURE_HALF branch is dimmed");
  assert.deepEqual((await drawnOver(headerUri())())?.style, { opacity: "0.5" });

  const settings = () => vscode.workspace.getConfiguration("unityShader.inactiveCode");
  try {
    await settings().update("opacity", 0.25, vscode.ConfigurationTarget.Global);
    await waitFor(drawnOver(headerUri()), (drawn) => drawn?.style.opacity === "0.25", "the branch takes the opacity setting");
    await settings().update("background", true, vscode.ConfigurationTarget.Global);
    const drawn = await waitFor(drawnOver(headerUri()), (shown) => shown?.style.backgroundColor !== undefined, "the branch takes the background");
    assert.deepEqual(drawn, { ranges: [branch], style: { backgroundColor: "unityShader.inactiveCodeBackground" } });
  } finally {
    await settings().update("opacity", undefined, vscode.ConfigurationTarget.Global);
    await settings().update("background", undefined, vscode.ConfigurationTarget.Global);
  }
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});

test("diagnostics follow edits of a header and of the shader that hosts it", async () => {
  await activateExtension();
  const shader = await vscode.workspace.openTextDocument(shaderUri());
  const header = await vscode.workspace.openTextDocument(headerUri());

  // An unknown type before the header's last `#endif` (line 21).
  await edit(headerUri(), (change, uri) => change.insert(uri, new vscode.Position(20, 0), "Unknown broken;\n"));
  await waitFor(problems(headerUri()), (list) => list.includes("HLSL_UNKNOWN_TYPE 21"), "the header reports the unknown type");
  const [unknown] = vscode.languages.getDiagnostics(headerUri()).filter((diagnostic) => diagnostic.code === "HLSL_UNKNOWN_TYPE");
  assert.equal(unknown.severity, vscode.DiagnosticSeverity.Error);
  assert.equal(unknown.source, "unity-shader");
  await edit(headerUri(), (change, uri) => change.delete(uri, new vscode.Range(20, 0, 21, 0)));
  await waitFor(problems(headerUri()), (list) => list.length === 0, "the fixed header reports nothing");

  // The header reads FEATURE_SCALE from its host pass: taking it out of the shader reaches the header.
  const define = shader.lineAt(29).range;
  assert.equal(shader.getText(define).trim(), "#define FEATURE_SCALE 2.0");
  const defineText = shader.getText(define);
  await edit(shaderUri(), (change, uri) => change.delete(uri, define));
  await waitFor(
    problems(headerUri()),
    (list) => JSON.stringify(list) === JSON.stringify(["HLSL_UNRESOLVED 13", "HLSL_UNRESOLVED 18"]),
    "the header misses FEATURE_SCALE",
  );
  await edit(shaderUri(), (change, uri) => change.insert(uri, define.start, defineText));
  await waitFor(problems(headerUri()), (list) => list.length === 0, "the header has FEATURE_SCALE again");

  for (const document of [shader, header]) {
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  }
});

test("a change on disk to a file a shader reads reaches its diagnostics", async () => {
  await activateExtension();
  await vscode.workspace.openTextDocument(shaderUri());
  const colors = new TextDecoder().decode(await vscode.workspace.fs.readFile(colorsUri()));
  try {
    await vscode.workspace.fs.writeFile(colorsUri(), new TextEncoder().encode(colors.replace("Grayscale", "Desaturate")));
    // Line 48: `surface.albedo = Grayscale(...)`.
    await waitFor(problems(shaderUri()), (list) => list.includes("HLSL_UNRESOLVED 48"), "the shader misses Grayscale");
  } finally {
    await vscode.workspace.fs.writeFile(colorsUri(), new TextEncoder().encode(colors));
  }
  await waitFor(problems(shaderUri()), (list) => list.length === 0, "the shader finds Grayscale again");
});
