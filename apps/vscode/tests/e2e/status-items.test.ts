// The two status items on the fixture's Features.shader and the header its
// passes include: the context item follows the active editor and, in the
// shader, the pass at the cursor; the project item gives the Unity version and
// warns when the project's settings cannot be read.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { ShownStatus } from "../../src/status-items";
import { activateExtension, featuresHeader, featuresShader, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

const shown = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");

test("the status items follow the active file and the pass at the cursor, and warn of settings they cannot read", async () => {
  await activateExtension();
  const shader = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresShader()));
  const lineOf = (text: string) => shader.document.getText().split("\n").findIndex((line) => line.includes(text));
  const cursorAt = (line: number) => (shader.selection = new vscode.Selection(line, 0, line, 0));

  cursorAt(lineOf("return 0;"));
  let status = await waitFor(shown, (s) => s.context?.text === "Features.shader › ShadowCaster · d3d11", "the context names the pass at the cursor");
  assert.equal(status.project.text, "Unity 6000.7.0f1");
  cursorAt(lineOf("struct Surface"));
  status = await waitFor(shown, (s) => s.context?.text === "Features.shader › ForwardLit · d3d11", "the context follows the cursor into another pass");
  assert.deepEqual(status.context?.tooltip.split("\n"), [
    "Shader: Assets/Shaders/Features.shader",
    "Pass: ForwardLit (at the cursor)",
    "Platform: d3d11 (the default: the build target is not read from the project)",
    "Settings: none, the project does not use URP",
  ]);

  // The header is analyzed in the pass the index's rule picks in the open shader.
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresHeader()));
  status = await waitFor(shown, (s) => s.context?.tooltip.startsWith("Shader: Assets/Shaders/Features.shader (the open shader") === true, "the context follows the active editor");
  assert.equal(status.context?.text, "Features.shader › ForwardLit · d3d11");

  const quality = projectFile("ProjectSettings", "QualitySettings.asset");
  const notText = "ProjectSettings/QualitySettings.asset is not text: set Asset Serialization to Force Text";
  await writeText(quality, "\u0000binary");
  try {
    status = await waitFor(shown, (s) => s.project.detail.includes(notText), "the project item tells why the settings were not read");
    assert.equal(status.project.severity, "warning");
  } finally {
    await vscode.workspace.fs.delete(quality);
  }
  await waitFor(shown, (s) => !s.project.detail.includes(notText), "the warning goes once the file is gone");
});
