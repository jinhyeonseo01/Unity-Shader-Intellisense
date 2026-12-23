// What the server adds to the reading of macros and conditions: a macro's
// expansion with a link that runs a command, the #if of an #endif, and a name
// the conditions skip with the keywords that turn it on.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

const EXTRA = ["#if defined(_EXTRA)", ...Array.from({ length: 10 }, (_, i) => `float ExtraStep${i}(float x) { return x + ${i}; }`), "#endif"];
const SHADER = ['Shader "Test/Hints"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
  "            #pragma vertex vert", "            #pragma fragment frag", "            #pragma multi_compile _ _EXTRA",
  ...EXTRA,
  `            #define STEPS(x) ${Array.from({ length: 12 }, (_, i) => `x += ${i};`).join(" ")}`,
  "            float4 vert(float4 p : POSITION) : SV_POSITION { return p; }",
  "            float4 frag() : SV_Target {", "                float value = atan2(1.0, 2.0);", "                STEPS(value)", "                value = Extra;", "                return value;", "            }",
  "            ENDHLSL", "        }", "    }", "}"].join("\n");

test("a macro's expansion leads to the preprocessed output, an #endif says its condition and a skipped name its keywords", async () => {
  await activateExtension();
  const uri = projectFile("Assets/Shaders/Hints.shader");
  await writeText(uri, SHADER);
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    const at = (text: string, add = 0) => document.positionAt(document.getText().indexOf(text) + add);
    const contents = async (position: vscode.Position) => (await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", uri, position))
      .flatMap((hover) => hover.contents as vscode.MarkdownString[]);

    const intrinsic = (await waitFor(() => contents(at("atan2(")), (found) => found.length > 0, "the shader is analyzed")).map(({ value }) => value).join("\n");
    assert.match(intrinsic, /float atan2\(float y, float x\)[^]*The angle of the point[^]*learn\.microsoft\.com/);

    const [macro] = (await contents(at("STEPS(value)"))).filter(({ value }) => value.includes("command:"));
    assert.deepEqual(macro.isTrusted, { enabledCommands: ["unityShader.openPreprocessed", "unityShader.showSymbol"] });
    const [, command, args] = /\(command:(unityShader\.openPreprocessed)\?([^)]*)\)/.exec(macro.value)!;
    await vscode.commands.executeCommand(command, ...JSON.parse(decodeURIComponent(args)));
    const shown = (await waitFor(async () => vscode.window.activeTextEditor, (editor) => editor?.document.uri.scheme === "unity-shader-preprocessed", "the output is in front"))!;
    assert.match(shown.document.lineAt(shown.selection.active.line).text, /value \+= 0;/);

    const hints = await vscode.commands.executeCommand<vscode.InlayHint[]>("vscode.executeInlayHintProvider", uri, new vscode.Range(0, 0, 99, 0));
    const [closing] = hints.filter(({ label }) => label === "#if defined(_EXTRA)");
    assert.deepEqual([closing.position.line, closing.position.character], [at("#endif").line, "#endif".length]);

    const { items } = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", uri, at("Extra;", 5), undefined, 100);
    const skipped = items.find(({ label }) => typeof label === "object" && label.label === "ExtraStep3")!;
    assert.equal((skipped.label as vscode.CompletionItemLabel).description, "#if defined(_EXTRA)");
    assert.match((skipped.documentation as vscode.MarkdownString).value, /`\+_EXTRA`/);
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(uri);
  }
});
