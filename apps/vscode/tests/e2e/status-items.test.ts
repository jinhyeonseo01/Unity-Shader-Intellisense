// The two status items on the fixture's Features.shader and the header its
// passes include: the context item follows the active editor and, in the
// shader, the pass at the cursor and the platform; the project item gives the
// Unity version and warns when the project's settings cannot be read.
import assert from "node:assert/strict";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import * as vscode from "vscode";
import type { ShownStatus } from "../../src/status-items";
import type { ServerStatus } from "@clerin/shader-language-server/protocol";
import { activateExtension, EXTENSION_ID, featuresHeader, featuresShader, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, fileOf, openSidebar, passOf, waitForSidebar } from "./sidebar";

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
  assert.equal(status.context?.text, "Features.shader › ForwardLit");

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

test("a header is shown in the shader and pass it was entered from, and so is a header entered from it", async () => {
  await activateExtension();
  const file = (name: string) => projectFile("Assets", "Entered", name);
  const passes = ["ForwardLit", "ShadowCaster"].map((name) => `Pass { Name "${name}"\nHLSLPROGRAM\n#include "Shared.hlsl"\nENDHLSL\n}`);
  const enter = async (name: string, line = 0) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file(name)),
    { selection: new vscode.Range(line, 0, line, 0) });
  const entered = (pass: string) => waitForSidebar((now) => passOf(now) === pass && now.shader.html.includes("Pass, of the shader you came from"), `the button names ${pass}`);
  try {
    await writeText(file("Deep.hlsl"), "float deep;\n");
    await writeText(file("Shared.hlsl"), '#include "Deep.hlsl"\nfloat shared;\n');
    for (const name of ["First", "Second"]) await writeText(file(`${name}.shader`), `Shader "Test/${name}" { SubShader { ${passes.join("\n")} } }`);
    await openSidebar();
    // The ShadowCaster pass, which the ranking puts last.
    await enter("Second.shader", 7);
    await waitForSidebar((now) => fileOf(now) === "Second.shader" && passOf(now) === "ShadowCaster", "a shader's own pass needs no file name");
    await enter("Shared.hlsl");
    await entered("Second.shader › ShadowCaster");
    await enter("Deep.hlsl");
    await entered("Second.shader › ShadowCaster");
    await enter("First.shader", 2);
    await waitForSidebar((now) => fileOf(now) === "First.shader", "the other shader is shown");
    await enter("Shared.hlsl");
    await entered("First.shader › ForwardLit");
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(projectFile("Assets", "Entered"), { recursive: true });
  }
});

test("a header no pass includes is shown as if the pass picked for it did", async () => {
  await activateExtension();
  const file = (name: string) => projectFile("Assets", "Assumed", name);
  const passes = ["ForwardLit", "ShadowCaster"].map((name) => `Pass { Name "${name}"\nHLSLPROGRAM\n#include "Used.hlsl"\nENDHLSL\n}`);
  const press = (command: string) => vscode.commands.executeCommand(`workbench.action.${command}`);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 400));
  try {
    await writeText(file("Used.hlsl"), "#define USED 1\n");
    await writeText(file("New.hlsl"), "float Read() { return USED; }\n");
    await writeText(file("Host.shader"), `Shader "Test/Assumed" { SubShader { ${passes.join("\n")} } }`);
    await openSidebar();
    const { document: { uri } } = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file("New.hlsl")));
    const problems = async () => vscode.languages.getDiagnostics(uri).length;
    await waitFor(shown, (status) => status.context?.text === "No host shader", "the header is alone");
    await waitFor(problems, (count) => count > 0, "a name of the pass is unknown");
    assert.deepEqual(vscode.languages.getDiagnostics(uri).map(({ severity }) => severity), [vscode.DiagnosticSeverity.Warning], "which is no error without the shader");
    await waitForSidebar(({ shader }) => shader.html.includes("No shader is known to include this file"), "the sidebar says why");
    const host = { shader: "Assets/Assumed/Host.shader", subShader: 0, pass: 0, name: "ForwardLit", assumed: true as const };
    assert.ok(await changePreview({ kind: "host", projectRoot: workspaceFolder().uri.fsPath, file: "Assets/Assumed/New.hlsl", host }));
    const status = await waitFor(shown, ({ context }) => context?.text === "Host.shader › ForwardLit (assumed)", "the status bar says what is assumed");
    assert.match(status.context!.tooltip, /Shader: Assets\/Assumed\/Host\.shader \(assumed to include this file\)/);
    await waitForSidebar((now) => passOf(now) === "Host.shader › ForwardLit (assumed)" && now.shader.html.includes("Pass, assumed to include this file"), "so does the sidebar");
    await waitFor(problems, (count) => count === 0, "the pass's names are known");

    // The lists: what is in use is selected in the first and comes first in the second.
    const picking = vscode.commands.executeCommand("unityShader.pickPass");
    await settle();
    await press("acceptSelectedQuickOpenItem");
    await settle();
    await press("acceptSelectedQuickOpenItem");
    await settle();
    await press("quickOpenSelectNext");
    await press("acceptSelectedQuickOpenItem");
    await picking;
    await waitForSidebar((now) => passOf(now) === "Host.shader › ShadowCaster (assumed)", "the other pass is picked");
    await changePreview({ kind: "host", projectRoot: workspaceFolder().uri.fsPath, file: "Assets/Assumed/New.hlsl", host: null });
    await waitFor(shown, ({ context }) => context?.text === "No host shader", "the header is alone again");
  } finally {
    await press("closeAllEditors");
    await vscode.workspace.fs.delete(projectFile("Assets", "Assumed"), { recursive: true });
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
