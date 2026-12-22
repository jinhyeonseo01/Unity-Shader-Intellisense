// The two status items on the fixture's Features.shader and the header its
// passes include: the context item follows the active editor and, in the
// shader, the pass at the cursor and the platform; the project item gives the
// Unity version and warns when the project's settings cannot be read.
import assert from "node:assert/strict";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import * as vscode from "vscode";
import type { ShownStatus } from "../../src/status-items";
import type { ServerStatus } from "@clerin/shader-language-server/protocol";
import { activateExtension, EXTENSION_ID, featuresHeader, featuresShader, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

const shown = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");
// The fixture has no Player settings: the platform is the one the editor of
// its version (6000.7) picks itself on this OS.
const editorPlatform = ({ darwin: "metal-macos", linux: "glcore-linux" } as Record<string, string>)[process.platform] ?? "d3d12";

test("the status items follow the active file and the pass at the cursor, and warn of settings they cannot read", async () => {
  await activateExtension();
  const shader = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresShader()));
  const lineOf = (text: string) => shader.document.getText().split("\n").findIndex((line) => line.includes(text));
  const cursorAt = (line: number) => (shader.selection = new vscode.Selection(line, 0, line, 0));

  cursorAt(lineOf("return 0;"));
  let status = await waitFor(shown, (s) => s.context?.text === "ShadowCaster", "the context names the pass at the cursor");
  assert.equal(status.project.text, "Unity 6000.7.0f1");
  cursorAt(lineOf("struct Surface"));
  status = await waitFor(shown, (s) => s.context?.text === "ForwardLit", "the context follows the cursor into another pass");
  assert.deepEqual(status.context?.tooltip.split("\n"), [
    "Shader: Assets/Shaders/Features.shader",
    "Pass: ForwardLit (at the cursor)",
    `Platform: ${editorPlatform}, the graphics API the editor picks itself (Auto Graphics API)`,
    "Quality level: None, the project does not use URP",
    "Material: New material, from the drawers in Properties",
  ]);

  // The header is analyzed in the pass the index's rule picks in the open shader.
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresHeader()));
  status = await waitFor(shown, (s) => s.context?.tooltip.startsWith("Shader: Assets/Shaders/Features.shader (the shader that includes this file)") === true, "the context follows the active editor");
  assert.equal(status.context?.text, "ForwardLit");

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

test("a header follows ranked closed shader hosts and refreshes diagnostics after disk changes", async () => {
  await activateExtension();
  const header = projectFile("Assets", "Shaders", "ClosedHostHeader.hlsl");
  const preferred = projectFile("Assets", "Shaders", "ClosedPreferred.shader");
  const backup = projectFile("Assets", "Shaders", "ClosedBackup.shader");
  const moved = projectFile("Assets", "Shaders", "ClosedMoved.shader");
  const include = '#include "ClosedHostHeader.hlsl"';
  const shader = (pass: string, body: string) =>
    [`Shader "Test/${pass}" { SubShader { Pass { Name "${pass}"`, "HLSLPROGRAM", body, "ENDHLSL", "} } }"].join("\n");
  const original = shader("ForwardHost", `#define HOST_SCALE 1\n${include}`);
  const headerStatus = async () => ({
    context: (await shown()).context,
    unresolved: vscode.languages.getDiagnostics(header).some((diagnostic) => diagnostic.code === "HLSL_UNRESOLVED"),
  });
  const verify = (text: string, unresolved: boolean) => waitFor(headerStatus,
    ({ context, unresolved: found }) => found === unresolved && context !== null
      && [context.tooltip.split("\n")[0].replace(/^Shader: .*\/| \(.*$/g, ""), context.text].join(" › ").endsWith(text),
    `the header names ${text} and its diagnostics follow that pass`);
  try {
    await writeText(header, "float HostValue() { return HOST_SCALE; }\n");
    await writeText(preferred, original);
    await writeText(backup, shader("ShadowCaster", include));
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(header));
    await verify("ClosedPreferred.shader › ForwardHost", false);
    const { documents } = await vscode.commands.executeCommand<ServerStatus>("unityShader.serverStatus");
    assert.ok(documents.every(({ uri }) => ![preferred, backup].some((closed) => closed.toString() === uri)));

    await writeText(preferred, shader("ForwardHost", `#if 0\n${include}\n#endif`));
    await verify("ClosedBackup.shader › ShadowCaster", true);
    await writeText(preferred, original);
    await verify("ClosedPreferred.shader › ForwardHost", false);
    await vscode.workspace.fs.rename(preferred, moved);
    await verify("ClosedMoved.shader › ForwardHost", false);
    await vscode.workspace.fs.delete(moved);
    await verify("ClosedBackup.shader › ShadowCaster", true);
    await vscode.workspace.fs.delete(backup);
    await verify("No host shader", true);
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    await Promise.allSettled([header, preferred, backup, moved].map((uri) => vscode.workspace.fs.delete(uri)));
  }
});

test("the platform is the one unityShader.platform names, any the engine measured", async () => {
  await activateExtension();
  const setting = vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON.contributes.configuration.properties["unityShader.platform"];
  assert.deepEqual(setting.enum, ["auto", ...UNITY_PLATFORM_IDS]);
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresShader()));
  const settings = () => vscode.workspace.getConfiguration("unityShader");
  try {
    await settings().update("platform", "vulkan-android", vscode.ConfigurationTarget.Workspace);
    const status = await waitFor(shown, (s) => s.context?.tooltip.includes("Platform: vulkan-android") === true, "the context takes the platform of the setting");
    assert.ok(status.context?.tooltip.split("\n").includes("Platform: vulkan-android, set in unityShader.platform"));
  } finally {
    await settings().update("platform", undefined, vscode.ConfigurationTarget.Workspace);
  }
  await waitFor(shown, (s) => s.context?.tooltip.includes(`Platform: ${editorPlatform}`) === true, "the context goes back to the editor's platform");
});
