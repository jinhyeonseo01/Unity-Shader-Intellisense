// The preprocessed output as a document: from a source line to its line there,
// and back with go to definition.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, featuresHeader, featuresShader } from "./extension";
import { test, waitFor } from "./harness";

test("a line goes to its preprocessed output, F12 there goes back, and the same output is the same document", async () => {
  await activateExtension();
  const source = await vscode.workspace.openTextDocument(featuresShader());
  const lineOf = (document: vscode.TextDocument, text: string) => document.positionAt(document.getText().indexOf(text)).line;
  const from = lineOf(source, "surface.alpha = Scale(0.5)");
  const go = async (command: string, line: number, ...link: unknown[]) => {
    await vscode.window.showTextDocument(source, { viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(line, 0, line, 0) });
    await vscode.commands.executeCommand(command, ...link);
    return waitFor(async () => vscode.window.activeTextEditor!, ({ document }) => document.uri.scheme === "unity-shader-preprocessed", "the output is shown");
  };
  const { document, selection } = await go("unityShader.goToPreprocessedLine", from);
  assert.equal(document.languageId, "hlsl");
  assert.equal(document.lineAt(selection.active.line).text.trim(), "surface.alpha = Scale(0.5);");
  assert.match(document.uri.path, /Features\.shader · ForwardLit/);
  assert.ok(document.getText().includes("return value * 2.0;"));

  const back = async (line: number) => {
    const [found] = await vscode.commands.executeCommand<vscode.Location[]>("vscode.executeDefinitionProvider", document.uri, new vscode.Position(line, 4));
    return [found.uri.fsPath, found.range.start.line];
  };
  assert.deepEqual(await back(selection.active.line), [source.uri.fsPath, from]);
  assert.deepEqual(await back(lineOf(document, "float Scale(float value)")), [featuresHeader().fsPath, 10]);

  // As a hover's link does. A window without the focus keeps the output as the active editor when the source is shown.
  const open = (line: number) => go("unityShader.openPreprocessed", line, source.uri.toString(), line);
  assert.equal((await open(from)).document.uri.toString(), document.uri.toString());
  // Another pass is another program.
  const other = (await open(lineOf(source, "return 0;"))).document;
  assert.notEqual(other.uri.toString(), document.uri.toString());
  assert.ok(document.getText().includes("return value * 2.0;"));
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
});
