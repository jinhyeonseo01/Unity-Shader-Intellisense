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
      '  Shader Get() => global::UnityEngine.Shader.Find("' + name + '");',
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
    const editor = await vscode.window.showTextDocument(code);
    assert.equal(code.languageId, "csharp");
    const shaderPosition = code.positionAt(code.getText().indexOf(name) + 1);
    await waitFor(() => definitions(script, shaderPosition), hasBase, "Shader.Find resolves to the shader");
    const partialStart = code.positionAt(code.getText().lastIndexOf("Stage3i/Nest"));
    const partialEnd = partialStart.translate(0, "Stage3i/Nest".length);
    const freshPrefix = "Stage3i/Nested/";
    assert.ok(await editor.edit((edit) => edit.replace(new vscode.Range(partialStart, partialEnd), freshPrefix)));
    const partial = partialStart.translate(0, freshPrefix.length);
    const complete = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", script, partial);
    const suggestion = complete.items.find((item) => item.label === name);
    assert.deepEqual(suggestion?.range, new vscode.Range(partialStart, partial));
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
    if (vscode.window.activeTextEditor?.document.uri.toString() === script.toString()) {
      await vscode.commands.executeCommand("workbench.action.files.revert");
    }
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await Promise.allSettled([base, caller, script].map((uri) => vscode.workspace.fs.delete(uri)));
  }
});

test("the installed extension follows, completes and checks keywords and properties in C# strings", async () => {
  await activateExtension();
  const shader = projectFile("Assets", "Shaders", "ScriptNames.shader");
  const script = projectFile("Assets", "ScriptNames.cs");
  const settings = vscode.workspace.getConfiguration("unityShader", script);
  const reported = async () => vscode.languages.getDiagnostics(script).map(({ code }) => code).sort();
  const missing = ["CS_KEYWORD_NOT_FOUND", "CS_PROPERTY_NOT_FOUND"];
  try {
    await writeText(shader, [
      'Shader "Test/ScriptNames" {', '  Properties { _ScriptGlow ("Glow", Float) = 0 }', "  SubShader { Pass {", "    HLSLPROGRAM",
      "    #pragma multi_compile_local _ _SCRIPT_RIM", "    ENDHLSL", "  } }", "}",
    ].join("\n"));
    await writeText(script, [
      "using UnityEngine;", "class ScriptNames {", "  void Set(Material given) {", '    var made = new Material(Shader.Find("Test/ScriptNames"));',
      '    made.SetFloat("_ScriptGlow", 1); made.SetFloat("_ScriptGlwo", 1);', '    made.EnableKeyword("_SCRIPT_RIM"); made.EnableKeyword("_SCRIPT_RMI");',
      '    given.SetFloat("_ScriptGlwo", 1);', "  }", "}",
    ].join("\n"));
    const code = await vscode.workspace.openTextDocument(script);
    await vscode.window.showTextDocument(code);
    await waitFor(reported, (codes) => codes.join() === missing.join(), "the two missing names are reported");
    const labels = async (text: string) => {
      const list = await vscode.commands.executeCommand<vscode.CompletionList>("vscode.executeCompletionItemProvider", script,
        code.positionAt(code.getText().lastIndexOf(text) + "_Script".length));
      // The editor offers the words of the file too.
      return list.items.flatMap(({ label }) => (typeof label !== "string" && label.description === "Test/ScriptNames" ? [label.label] : []));
    };
    assert.deepEqual(await labels("_ScriptGlwo"), ["_ScriptGlow"]);
    assert.deepEqual(await labels("_SCRIPT_RMI"), ["_SCRIPT_RIM"]);
    const inScript = (text: string) => code.positionAt(code.getText().indexOf(text) + 2);
    const definitions = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>("vscode.executeDefinitionProvider", script, inScript("_SCRIPT_RIM"));
    assert.deepEqual(definitions.map((row) => ("uri" in row ? row.uri : row.targetUri).toString()), [shader.toString()]);
    const hovers = async (text: string) => (await vscode.commands.executeCommand<vscode.Hover[]>("vscode.executeHoverProvider", script, inScript(text)))
      .flatMap(({ contents }) => contents.map((content) => (typeof content === "string" ? content : content.value))).join("\n");
    assert.match(await hovers("_ScriptGlow"), /_ScriptGlow \("Glow", Float\) = 0/);
    assert.equal(await hovers("SetFloat"), "");
    const source = await vscode.workspace.openTextDocument(shader);
    const renamed = await vscode.commands.executeCommand<vscode.WorkspaceEdit>("vscode.executeDocumentRenameProvider", shader,
      source.positionAt(source.getText().indexOf("_SCRIPT_RIM") + 2), "_SCRIPT_EDGE");
    assert.deepEqual(renamed.entries().map(([uri, edits]) => [uri.toString(), edits.map(({ newText }) => newText)]).sort(),
      [[script.toString(), ["_SCRIPT_EDGE"]], [shader.toString(), ["_SCRIPT_EDGE"]]].sort());
    await settings.update("csharp.enabled", false, vscode.ConfigurationTarget.Global);
    await waitFor(reported, (codes) => !codes.length, "the setting turns the checks off");
    assert.deepEqual(await labels("_ScriptGlwo"), []);
  } finally {
    await settings.update("csharp.enabled", undefined, vscode.ConfigurationTarget.Global);
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await Promise.allSettled([shader, script].map((uri) => vscode.workspace.fs.delete(uri)));
  }
});
