// The extension's TextMate grammars, made from the engine's language catalog,
// in place of VS Code's own; and the typing help VS Code's language
// configuration gives ShaderLab.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";

const SHADER = [
  'Shader "Examples/Grammar"',
  "{",
  "    Properties",
  "    {",
  '        [HDR] _Color ("Color", Color) = (1, 1, 1, 1)',
  "    }",
  "    SubShader",
  "    {",
  "        /* Render state */",
  "        ZWrite [_ZWrite]",
  "        Stencil { Ref 1 Pass Replace }",
  "        Pass",
  "        {",
  "            HLSLPROGRAM",
  "            #pragma vertex vert",
  "            float4 vert() : SV_POSITION { return 0; }",
  "            ENDHLSL",
  "        }",
  "    }",
  "}",
].join("\n");

// A token as VS Code's colorizer tests capture it: its text and its scopes.
// Tokens hold no line breaks, so together they spell the text without them.
type Token = { c: string; t: string };

/** The scopes at the start of the first occurrence of `text`. */
function scopesAt(tokens: Token[], text: string): string[] {
  let offset = SHADER.replaceAll("\n", "").indexOf(text);
  assert.ok(offset >= 0, text);
  for (const token of tokens) {
    if (offset < token.c.length) return token.t.split(" ");
    offset -= token.c.length;
  }
  return [];
}

test("the grammars color ShaderLab and the HLSL of its program blocks", async () => {
  await activateExtension();
  const file = vscode.Uri.joinPath(workspaceFolder().uri, "Assets", "Shaders", "Grammar.shader");
  await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(SHADER));
  try {
    const tokens = await vscode.commands.executeCommand<Token[]>("_workbench.captureSyntaxTokens", file);
    const scopes = (text: string) => scopesAt(tokens, text);
    const expected: [string, string][] = [
      ["HDR", "entity.other.attribute-name.shaderlab"],
      ["_Color", "variable.other.property.shaderlab"],
      ["Color)", "support.type.shaderlab"],
      ["/* Render state */", "comment.block.shaderlab"],
      ["ZWrite", "keyword.other.shaderlab"],
      ["_ZWrite", "variable.other.property.shaderlab"],
      ["Replace", "constant.language.shaderlab"],
      ["HLSLPROGRAM", "keyword.other.shaderlab"],
      // The scope names of VS Code's own grammars, so a theme colors them as before.
      ["#pragma", "keyword.control.directive.hlsl"],
      // Only the extension's grammar knows Unity's pragmas.
      ["vertex", "keyword.control.directive.pragma.hlsl"],
      ["float4", "support.type.hlsl"],
      ["SV_POSITION", "support.variable.semantic.hlsl"],
    ];
    for (const [text, scope] of expected) assert.ok(scopes(text).includes(scope), `${text} has ${scope}: ${scopes(text).join(" ")}`);
    assert.ok(scopes("float4").includes("meta.embedded.block.hlsl"), "HLSL is embedded in the program block");
  } finally {
    await vscode.workspace.fs.delete(file);
  }
});

test("in ShaderLab a brace closes itself, and Enter between the two indents", async () => {
  await activateExtension();
  const document = await vscode.workspace.openTextDocument({ language: "shaderlab", content: 'Shader "Examples/Typing"\n' });
  const editor = await vscode.window.showTextDocument(document);
  // VS Code closes a bracket only on a line it has tokenized, which it does
  // in the background after the editor opens.
  await waitFor(
    async () => {
      await editor.edit((edit) => edit.delete(document.lineAt(1).range));
      editor.selection = new vscode.Selection(1, 0, 1, 0);
      await vscode.commands.executeCommand("type", { text: "{" });
      return document.lineAt(1).text;
    },
    (text) => text === "{}",
    "a typed brace closes itself",
  );
  await vscode.commands.executeCommand("type", { text: "\n" });
  const indent = editor.options.insertSpaces ? " ".repeat(Number(editor.options.tabSize)) : "\t";
  assert.equal(document.getText(), `Shader "Examples/Typing"\n{\n${indent}\n}`);
  await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
});
