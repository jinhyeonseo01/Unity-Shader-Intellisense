import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";

// This check needs a complete project. Other tests deliberately leave missing includes.
test("the installed extension finds and renames the matching overload across an open header and a closed shader", async () => {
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
    const references = async () => (await vscode.commands.executeCommand<vscode.Location[]>("vscode.executeReferenceProvider", header, position))
      .filter(({ uri }) => uri.fsPath === closed.fsPath).map(({ range }) => range.start.line);
    assert.deepEqual(await waitFor(references, (lines) => lines.length > 0, "the closed variant call is a reference"), [6]);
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

test("a material property is renamed with its variable, unless a script names it, and its quick fix applies", async () => {
  await activateExtension();
  const uri = projectFile("Assets", "Shaders", "PropertyLink.shader");
  const script = projectFile("Assets", "PropertyLink.cs");
  const text = [
    'Shader "Test/PropertyLink" {', "Properties {", '_LinkTint ("Tint", Color) = (1,1,1,1)', '[Toggle(_LINK_GLOW)] _LinkGlow ("Glow", Float) = 0', "}", "SubShader { Pass {",
    "HLSLPROGRAM", "#pragma vertex vert", "#pragma fragment frag", "float4 _LinkTint;", "float4 vert() : SV_POSITION { return 0; }",
    "float4 frag() : SV_Target { return _LinkTint; }", "ENDHLSL", "} } }",
  ].join("\n");
  try {
    await writeText(uri, text);
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    const undeclared = async () => vscode.languages.getDiagnostics(uri).find(({ code }) => code === "SL_TOGGLE_KEYWORD");
    const found = await waitFor(undeclared, (d) => d !== undefined, "a toggle no pass declares is said");
    // None is given while the index takes the new file in.
    const fix = await waitFor(async () => (await vscode.commands.executeCommand<vscode.CodeAction[]>("vscode.executeCodeActionProvider", uri, found!.range, vscode.CodeActionKind.QuickFix.value))
      .find(({ edit, title }) => edit && title.includes("_LINK_GLOW")), (action) => action !== undefined, "a fix declares it");
    assert.ok(await vscode.workspace.applyEdit(fix!.edit!));
    await waitFor(undeclared, (d) => d === undefined, "the fix clears it");
    assert.match(document.getText(), /#pragma shader_feature_local _LINK_GLOW\n/);
    await document.save();

    const outcome = () => vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>("vscode.executeDocumentRenameProvider",
      uri, document.positionAt(document.getText().indexOf("_LinkTint") + 1), "_LinkColor")
      .then((edit) => edit?.get(uri).length ?? 0, (error: unknown) => String(error));
    await waitFor(outcome, (result) => result === 3, "the property, the variable and its use change together");
    await writeText(script, 'class PropertyLink { void F(UnityEngine.Material m) { m.SetColor("_LinkTint", default); } }');
    await waitFor(outcome, (result) => typeof result === "string" && result.includes("Assets/PropertyLink.cs"), "a script that names the property holds the rename");
  } finally {
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    await Promise.allSettled([uri, script].map((file) => vscode.workspace.fs.delete(file)));
  }
});
