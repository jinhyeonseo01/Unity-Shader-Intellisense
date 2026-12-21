import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

test("the installed extension follows Shader.Find and UsePass and renames closed references", async () => {
  await activateExtension();
  const base = projectFile("Assets", "Shaders", "Stage3iBase.shader");
  const caller = projectFile("Assets", "Shaders", "Stage3iCaller.shader");
  const script = projectFile("Assets", "Stage3iFind.cs");
  const name = "Stage3i/Nested/Base";
  const missing = "Stage3i/Fallback";
  try {
    await writeText(base, 'Shader "' + name + '" { SubShader { Pass { Name "Forward" } } }');
    await writeText(caller, 'Shader "Stage3i/Caller" {\n  SubShader { UsePass "' + name + '/FORWARD" }\n  Fallback "' + missing + '"\n}');
    await writeText(script, [
      "using UnityEngine;",
      "class Stage3iFind {",
      '  Shader Get() => Shader.Find("' + name + '");',
      '  Shader Partial() => Shader.Find("Stage3i/Nest");',
      "}",
    ].join("\n"));
    const source = await vscode.workspace.openTextDocument(caller);
    await vscode.window.showTextDocument(source);
    const position = source.positionAt(source.getText().indexOf("/FORWARD") + 2);
    const definitions = (uri: vscode.Uri, point: vscode.Position) => vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
      "vscode.executeDefinitionProvider", uri, point);
    const hasBase = (rows: (vscode.Location | vscode.LocationLink)[]) => rows.some((row) =>
      ("uri" in row ? row.uri : row.targetUri).toString() === base.toString());
    await waitFor(() => definitions(caller, position), hasBase, "UsePass resolves to the closed Pass");
    await waitFor(async () => vscode.languages.getDiagnostics(caller),
      (rows) => rows.some((row) => row.code === "SL_FALLBACK_NOT_FOUND"), "the missing fallback is reported");
    const code = await vscode.workspace.openTextDocument(script);
    await vscode.window.showTextDocument(code);
    assert.equal(code.languageId, "csharp");
    const shaderPosition = code.positionAt(code.getText().indexOf(name) + 1);
    await waitFor(() => definitions(script, shaderPosition), hasBase, "Shader.Find resolves to the shader");
    const partial = code.positionAt(code.getText().lastIndexOf("Stage3i/Nest") + "Stage3i/Nest".length);
    const complete = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", script, partial);
    assert.ok(complete.items.some((item) => item.label === name));
    const rename = () => vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>(
      "vscode.executeDocumentRenameProvider", caller, source.positionAt(source.getText().indexOf(name) + 1), "Stage3i/Renamed")
      .then((result) => result, (error: unknown) => {
        if (error instanceof Error && error.message === "The element can't be renamed.") return undefined;
        throw error;
      });
    const edit = await waitFor(rename, (result) => result?.has(script) === true, "the rename includes the C# reference");
    assert.ok(edit);
    assert.ok(edit.has(base));
    assert.deepEqual(edit.get(caller).map(({ range, newText }) => [source.getText(range), newText]), [[name, "Stage3i/Renamed"]]);
    assert.deepEqual(edit.get(script).map(({ range, newText }) => [code.getText(range), newText]), [[name, "Stage3i/Renamed"]]);
    await writeText(base, 'Shader "' + missing + '" { SubShader { Pass { Name "Forward" } } }');
    await waitFor(async () => vscode.languages.getDiagnostics(caller),
      (rows) => rows.some((row) => row.code === "SL_USEPASS_NOT_FOUND") &&
        !rows.some((row) => row.code === "SL_FALLBACK_NOT_FOUND"), "diagnostics follow the changed closed shader");
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await Promise.allSettled([base, caller, script].map((uri) => vscode.workspace.fs.delete(uri)));
  }
});
