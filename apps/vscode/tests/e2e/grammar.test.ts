// The extension's TextMate grammars, made from the engine's language catalog,
// in place of VS Code's own; and the typing help VS Code's language
// configuration gives ShaderLab.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

// Which scopes the grammars give is checked in Node (scripts/check-grammars.mjs);
// here, that VS Code uses them: in place of its own grammars, with the HLSL
// grammar inside a program block.
const SHADER = [
  'Shader "Examples/Grammar"',
  "{",
  "    Properties",
  "    {",
  '        [HDR] _Color ("Color", Color) = (1, 1, 1, 1)',
  "    }",
  "    SubShader",
  "    {",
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

test("VS Code colors ShaderLab and the HLSL of its program blocks with the extension's grammars", async () => {
  await activateExtension();
  const file = projectFile("Assets", "Shaders", "Grammar.shader");
  await writeText(file, SHADER);
  try {
    const tokens = await vscode.commands.executeCommand<Token[]>("_workbench.captureSyntaxTokens", file);
    const scopes = (text: string) => scopesAt(tokens, text);
    // Scopes VS Code's own grammars do not give.
    const expected: [string, string][] = [
      ["HDR", "entity.other.attribute-name.shaderlab"],
      ["vertex", "keyword.control.directive.pragma.hlsl"],
      ["float4", "meta.embedded.block.hlsl"],
    ];
    for (const [text, scope] of expected) assert.ok(scopes(text).includes(scope), `${text} has ${scope}: ${scopes(text).join(" ")}`);
  } finally {
    await vscode.workspace.fs.delete(file);
  }
});

test("shader files keep VS Code's languages when another extension claims them", async () => {
  await activateExtension();
  assert.ok((await vscode.languages.getLanguages()).includes("UnityShader"), "the other extension is there");
  for (const [name, language] of [
    ["Claimed.shader", "shaderlab"], ["Claimed.hlsl", "hlsl"], ["Claimed.hlsli", "hlsl"], ["Claimed.cginc", "hlsl"],
    ["Claimed.compute", "hlsl"], ["Claimed.raytrace", "hlsl"], ["Claimed.urtshader", "hlsl"],
  ]) {
    const file = projectFile("Assets", "Shaders", name);
    // The index keeps a deleted file as long as VS Code keeps its document, so it is one it can read.
    await writeText(file, language === "shaderlab" ? 'Shader "Examples/Claimed" { SubShader { Pass { } } }' : "");
    try {
      assert.equal((await vscode.workspace.openTextDocument(file)).languageId, language, name);
    } finally {
      await vscode.workspace.fs.delete(file);
    }
  }
});

test("ray tracing shaders open as HLSL and take its colors", async () => {
  await activateExtension();
  for (const name of ["Trace.raytrace", "Unified.urtshader"]) {
    const file = projectFile("Assets", "Shaders", name);
    await writeText(file, "float3 origin;");
    try {
      assert.equal((await vscode.workspace.openTextDocument(file)).languageId, "hlsl", name);
      const [type] = await vscode.commands.executeCommand<Token[]>("_workbench.captureSyntaxTokens", file);
      assert.ok(type.t.split(" ").includes("support.type.hlsl"), `${name}: float3 has ${type.t}`);
    } finally {
      await vscode.workspace.fs.delete(file);
    }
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
