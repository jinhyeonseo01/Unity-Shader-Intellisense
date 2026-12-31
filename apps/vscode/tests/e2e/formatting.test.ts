// Formatting with the editor's own command, for shader files alone, and the
// preprocessed output, which opens formatted.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, featuresHeader, featuresShader } from "./extension";
import { test, waitFor } from "./harness";

const settings = () => vscode.workspace.getConfiguration("unityShader");
const editsOf = (uri: vscode.Uri) =>
  vscode.commands.executeCommand<vscode.TextEdit[] | undefined>("vscode.executeFormatDocumentProvider", uri, { tabSize: 4, insertSpaces: true });

test("Format Document formats a shader file, no C# file, and nothing while its setting is off", async () => {
  await activateExtension();
  const document = await vscode.workspace.openTextDocument(featuresHeader());
  const editor = await vscode.window.showTextDocument(document);
  await editor.edit((change) => change.insert(new vscode.Position(document.lineCount, 0), "\nfloat Untidy(float a,float b)\n{\nreturn a+b;   \n}"));
  // Without a formatter, or without anything to change, there are no edits.
  await waitFor(() => editsOf(document.uri), (edits) => edits !== undefined, "formatting is offered");
  try {
    await settings().update("format.enabled", false, vscode.ConfigurationTarget.Global);
    await waitFor(() => editsOf(document.uri), (edits) => edits === undefined, "formatting is no longer offered");
  } finally {
    await settings().update("format.enabled", undefined, vscode.ConfigurationTarget.Global);
  }
  await waitFor(() => editsOf(document.uri), (edits) => edits !== undefined, "formatting is offered again");

  await vscode.commands.executeCommand("editor.action.formatDocument");
  const formatted = await waitFor(async () => document.getText().replace(/\r\n/g, "\n"), (text) => text.includes("a + b"), "the document is formatted");
  assert.match(formatted, /\nfloat Untidy\(float a, float b\)\n\{\n {4}return a \+ b;\n\}\n$/);
  await vscode.commands.executeCommand("workbench.action.files.revert");

  const emptyLines = async (text: string) => {
    await editor.edit((change) => change.insert(new vscode.Position(document.lineCount, 0), text));
    await vscode.commands.executeCommand("editor.action.formatDocument");
    const kept = /float Before;\n(\n*)float After;/.exec(document.getText().replace(/\r\n/g, "\n"))![1].length;
    await vscode.commands.executeCommand("workbench.action.files.revert");
    return kept;
  };
  const spread = "\nfloat Before;\n\n\n\nfloat After;\n";
  await waitFor(() => emptyLines(spread), (kept) => kept === 1, "one empty line is kept");
  try {
    await settings().update("format.maxEmptyLines", 2, vscode.ConfigurationTarget.Global);
    await waitFor(() => emptyLines(spread), (kept) => kept === 2, "two empty lines are kept");
  } finally {
    await settings().update("format.maxEmptyLines", undefined, vscode.ConfigurationTarget.Global);
  }

  const code = await vscode.workspace.openTextDocument({ language: "csharp", content: "class A{int a=1;}" });
  assert.equal(await editsOf(code.uri), undefined);
});

test("the preprocessed output opens formatted, or as its sources have it", async () => {
  await activateExtension();
  const source = await vscode.workspace.openTextDocument(featuresShader());
  const line = source.positionAt(source.getText().indexOf("surface.alpha = Scale(0.5)")).line;
  const indentation = async () => {
    await vscode.commands.executeCommand("unityShader.openPreprocessed", source.uri.toString(), line);
    const { document } = await waitFor(async () => vscode.window.activeTextEditor!, (editor) => editor?.document.uri.scheme === "unity-shader-preprocessed", "the output is shown");
    const text = document.getText();
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    return /^ *(?=surface\.alpha = Scale)/m.exec(text)![0].length;
  };
  assert.equal(await indentation(), 4);
  try {
    await settings().update("format.generatedCode", false, vscode.ConfigurationTarget.Global);
    await waitFor(indentation, (columns) => columns === source.lineAt(line).firstNonWhitespaceCharacterIndex, "the line stands as in its source");
  } finally {
    await settings().update("format.generatedCode", undefined, vscode.ConfigurationTarget.Global);
  }
});
