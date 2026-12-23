// The names a header tests that are no keywords: the sidebar, the hints and
// the hovers give them a value, which only that header is shown with.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { DrawnInactiveCode } from "../../src/inactive-code";
import { activateExtension, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { changePreview, openSidebar, passOf, press, rowOf, setValue, waitForSidebar } from "./sidebar";

const file = (name: string) => projectFile("Assets", "Conditions", name);
const pass = (name: string, own: string) => `Pass { Name "${name}" HLSLPROGRAM
#pragma vertex vert
#pragma fragment frag
${own}
#include "Options.hlsl"
float4 vert(float4 positionOS : POSITION) : SV_POSITION { return positionOS; }
half4 frag() : SV_Target { return Shade(); }
ENDHLSL }`;
const SHADER = `Shader "Test/Conditions" { SubShader {\n${pass("DepthOnly", "")}\n${pass("DepthNormals", "#define NORMALS\n#define SIZE 4")}\n} }\n`;
const HEADER = `#ifndef SAMPLES
#define SAMPLES 16
#endif
half4 Shade()
{
#if defined(NORMALS)
    return 1;
#elif QUALITY > 1
    return SAMPLES;
#endif
    return 0;
}
`;

const inactive = (uri: vscode.Uri) => vscode.commands.executeCommand<DrawnInactiveCode>("unityShader.inactiveCode", uri.toString());
const hintsOf = async (uri: vscode.Uri) => (await vscode.commands.executeCommand<vscode.InlayHint[]>("vscode.executeInlayHintProvider", uri, new vscode.Range(0, 0, 1_000, 0)))
  .map(({ position, label }) => ({ line: position.line, part: (label as vscode.InlayHintLabelPart[])[0] }));
const hover = async (uri: vscode.Uri, line: number, character: number) =>
  (await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, new vscode.Position(line, character)))
    .flatMap(({ contents }) => contents.map((content) => (content as vscode.MarkdownString).value)).join("\n");

test("a name a header tests gets a value from the sidebar, a hint and a hover, or the pass that defines it", async () => {
  await activateExtension();
  await writeText(file("Options.hlsl"), HEADER);
  await writeText(file("Options.shader"), SHADER);
  await openSidebar();
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file("Options.shader")));
  const { document: { uri } } = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file("Options.hlsl")), { preview: false });
  const start = await waitForSidebar((now) => rowOf(now, "QUALITY") !== undefined && passOf(now).endsWith("DepthOnly"), "the names are listed");
  assert.deepEqual(["SAMPLES", "NORMALS", "QUALITY"].map((name) => [rowOf(start, name)?.value, rowOf(start, name)?.about, rowOf(start, name)?.locked]),
    [["Default (16)", "", false], ["Off", "Defined in Options.shader › DepthNormals", false], ["Not defined", "", false]]);

  // The hint has the value that compiles the branch.
  const hint = (await waitFor(() => hintsOf(uri), ({ length }) => length === 2, "both branches have a hint"))[1];
  assert.deepEqual([hint.line, hint.part.value], [7, "◂ QUALITY = 2"]);
  await vscode.commands.executeCommand(hint.part.command!.command, ...hint.part.command!.arguments!);
  await waitForSidebar((now) => rowOf(now, "QUALITY")?.value === "2" && rowOf(now, "QUALITY")!.changed, "the sidebar has the hint's value");
  await waitFor(() => inactive(uri), ({ ranges }) => ranges.some(([line]) => line === 6) && !ranges.some(([line]) => line === 8), "only the first branch is off");
  const text = await waitFor(() => hover(uri, 7, 7), (shown) => shown.includes("`2` in the preview of this file"), "the hover says the value");
  assert.match(text, /\[Not defined\]\(command:[^]*\[QUALITY = 1\]\(command:[^]*\[Choose…\]\(command:/);

  // The list of the sidebar, also with a value that is typed: the box starts with the default.
  await setValue("define:QUALITY", "=1");
  await waitForSidebar((now) => rowOf(now, "QUALITY")?.value === "1", "the list's value is taken");
  await setValue("define:SAMPLES", "@enter");
  await new Promise((resolve) => setTimeout(resolve, 400));
  await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
  await waitForSidebar((now) => rowOf(now, "SAMPLES")?.value === "16" && rowOf(now, "SAMPLES")!.changed, "the typed value is taken");
  await press("resetConditions");
  await waitForSidebar((now) => ["SAMPLES", "QUALITY"].every((name) => !rowOf(now, name)!.changed), "every value is taken back");

  // The pass that defines a name is what Unity compiles, so its own #define has no control.
  assert.match(await hover(uri, 5, 13), /\[Show the file in Options\\\.shader › DepthNormals\]\(command:/);
  await press("definingPass", "0 NORMALS");
  const shown = await waitForSidebar((now) => passOf(now).endsWith("DepthNormals"), "the header is shown in that pass");
  assert.match(shown.shader.html, /Defined by the code \(1\)[^]*data-key="define:NORMALS"/);
  await changePreview({ kind: "host", projectRoot: workspaceFolder().uri.fsPath, file: "Assets/Conditions/Options.hlsl", host: null });
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});
