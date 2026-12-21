import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

// This check needs a complete project. Other tests deliberately leave missing includes.
test("the installed extension renames the matching overload across an open header and a closed shader", async () => {
  await activateExtension();
  const header = projectFile("Assets", "Shaders", "RenameAcross.hlsl");
  const closed = projectFile("Assets", "Shaders", "RenameAcross.shader");
  try {
    await writeText(header, "float ExactAcross(float x) { return x; }\nfloat3 ExactAcross(float3 x) { return x; }\n");
    await writeText(closed, [
      'Shader "Test/RenameAcross" { SubShader { Pass {',
      "HLSLPROGRAM", '#include "RenameAcross.hlsl"',
      "#pragma shader_feature_local _ A", "#pragma shader_feature_local _ B",
      "#if defined(A) && defined(B)",
      "float BothOn() { return ExactAcross(1.0); }",
      "#endif",
      "float3 DifferentOverload() { return ExactAcross(float3(1,2,3)); }",
      "ENDHLSL", "} } }",
    ].join("\n"));
    const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(header));
    const document = editor.document;
    const symbols = () => vscode.commands.executeCommand<vscode.SymbolInformation[]>("vscode.executeWorkspaceSymbolProvider", "ExactAcross");
    await waitFor(symbols, (rows) => rows.filter(({ location }) => location.uri.toString() === header.toString()).length === 2,
      "the fixture's declaration and overload are in the current index");
    const position = document.positionAt(document.getText().indexOf("ExactAcross"));
    const rename = () => vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>(
      "vscode.executeDocumentRenameProvider", header, position, "RenamedAcross").then((edit) => edit, (error: unknown) => {
      if (error instanceof Error && error.message === "The element can't be renamed.") return undefined;
      throw error;
    });
    const edit = await waitFor(rename, (result) => result?.has(closed) === true, "a current snapshot proves the closed variant call");
    assert.ok(edit);
    assert.deepEqual(edit.get(header).map(({ range, newText }) => [range.start.line, newText]), [[0, "RenamedAcross"]]);
    assert.deepEqual(edit.get(closed).map(({ range, newText }) => [range.start.line, newText]), [[6, "RenamedAcross"]]);
    assert.ok(await vscode.workspace.applyEdit(edit));
    assert.match(document.getText(), /float RenamedAcross\(float x\)/);
    assert.match(document.getText(), /float3 ExactAcross\(float3 x\)/);
    const consumer = await vscode.workspace.openTextDocument(closed);
    assert.match(consumer.getText(), /return RenamedAcross\(1.0\)/);
    assert.match(consumer.getText(), /return ExactAcross\(float3\(1,2,3\)\)/);
    await Promise.all([document.save(), consumer.save()]);
  } finally {
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    await Promise.allSettled([header, closed].map((uri) => vscode.workspace.fs.delete(uri)));
  }
});
