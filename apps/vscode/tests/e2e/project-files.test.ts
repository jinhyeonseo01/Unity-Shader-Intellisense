import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { DocumentAnalysis, ProjectIndexSummary, ServerStatus } from "@clerin/shader-language-server/protocol";
import { activateExtension, colorsHeader, fakeUnityEditor, featuresShader, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";

const COLORS = "Packages/com.example.shaders/ShaderLibrary/Colors.hlsl";

const analysisOf = (document: vscode.TextDocument) => () =>
  vscode.commands.executeCommand<DocumentAnalysis>("unityShader.documentAnalysis", document.uri.toString());

const shaderIncluding = (literal: string) =>
  ['Shader "Examples/Include"', "{", "    SubShader", "    {", "        Pass", "        {", "            HLSLPROGRAM",
    `            #include "${literal}"`, "            ENDHLSL", "        }", "    }", "}", ""].join("\n");

test("the bundled server indexes closed Assets and package files on request", async () => {
  await activateExtension();
  const status = await vscode.commands.executeCommand<ServerStatus>("unityShader.serverStatus");
  assert.ok(!status.documents.some(({ uri }) => uri === featuresShader().toString() || uri === colorsHeader().toString()));
  const root = workspaceFolder().uri.fsPath;
  const index = await vscode.commands.executeCommand<ProjectIndexSummary | null>("unityShader.projectIndex", root);
  assert.ok(index);
  assert.equal(index.projectRoot, root);
  assert.ok(index.fileIds.includes("Assets/Shaders/Features.shader"));
  assert.ok(index.fileIds.includes(COLORS));
  assert.ok(index.unitCount >= 3);
  assert.deepEqual(index.unreadableFiles, []);
});

/** Whether an edit changes the file's text in the editor; the editor is reverted and closed after. */
async function editable(uri: vscode.Uri): Promise<boolean> {
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
  const before = editor.document.getText();
  try {
    await editor.edit((edit) => edit.insert(new vscode.Position(0, 0), "// edited\n"));
  } catch {
    // A read-only editor may refuse the edit by throwing.
  }
  const changed = editor.document.getText() !== before;
  await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  return changed;
}

test("an unsaved change to a header reaches the analysis of the shader that includes it", async () => {
  await activateExtension();
  const shader = await vscode.workspace.openTextDocument(projectFile("Assets", "Shaders", "Example.shader"));
  const header = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(projectFile("Assets", "Shaders", "Example.hlsl")));
  await waitFor(analysisOf(shader), ({ files }) => files.includes("Assets/Shaders/Example.hlsl"), "the shader reads its header");

  await header.edit((edit) => edit.insert(new vscode.Position(0, 0), `#include "${COLORS}"\n`));
  await waitFor(analysisOf(shader), ({ files }) => files.includes(COLORS), "the shader reads what the unsaved header includes");

  // Closing without saving leaves the header as it is on disk, for the tests after this one too.
  await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  await waitFor(analysisOf(shader), ({ files }) => !files.includes(COLORS), "the shader reads the header on disk again");
});

test("a header created, changed, renamed and deleted on disk reaches the shader that includes it", async () => {
  await activateExtension();
  const shaderUri = projectFile("Assets", "Shaders", "Later.shader");
  await writeText(shaderUri, shaderIncluding("Later.hlsl"));
  const shader = await vscode.workspace.openTextDocument(shaderUri);
  await waitFor(analysisOf(shader), ({ unresolved }) => unresolved.includes("Later.hlsl"), "the shader finds no header yet");

  const header = projectFile("Assets", "Shaders", "Later.hlsl");
  await writeText(header, "float Later;\n");
  await waitFor(analysisOf(shader), ({ files, unresolved }) => files.includes("Assets/Shaders/Later.hlsl") && unresolved.length === 0, "the shader reads the created header");

  await writeText(header, `#include "${COLORS}"\n`);
  await waitFor(analysisOf(shader), ({ files }) => files.includes(COLORS), "the shader reads the changed header");

  const moved = projectFile("Assets", "Shaders", "Moved.hlsl");
  await vscode.workspace.fs.rename(header, moved);
  await waitFor(analysisOf(shader), ({ unresolved }) => unresolved.includes("Later.hlsl"), "the shader loses the renamed header");
  await vscode.workspace.fs.rename(moved, header);
  await waitFor(analysisOf(shader), ({ unresolved }) => unresolved.length === 0, "the shader finds the header renamed back");

  await vscode.workspace.fs.delete(header);
  await waitFor(analysisOf(shader), ({ unresolved }) => unresolved.includes("Later.hlsl"), "the shader loses the deleted header");
});

test("a folder renamed and deleted on disk reaches the shader that includes from it, and the index", async () => {
  await activateExtension();
  const header = "Assets/Moving/Deep/Part.hlsl";
  const moved = "Assets/Moved/Deep/Part.hlsl";
  await writeText(projectFile(...header.split("/")), "float Part;\n");
  const shaderUri = projectFile("Assets", "Shaders", "Mover.shader");
  await writeText(shaderUri, shaderIncluding("../Moving/Deep/Part.hlsl"));
  const shader = await vscode.workspace.openTextDocument(shaderUri);
  const reaches = (found: string | null, what: string) => Promise.all([
    waitFor(analysisOf(shader), ({ files, unresolved }) => files.includes(header) === (found === header) && unresolved.length === (found === header ? 0 : 1), `the shader ${what}`),
    waitFor(() => vscode.commands.executeCommand<ProjectIndexSummary | null>("unityShader.projectIndex", workspaceFolder().uri.fsPath),
      (index) => index !== null && [header, moved].every((id) => index.fileIds.includes(id) === (id === found)), `the index ${what}`),
  ]);
  // VS Code drops a change that is undone before it told of it.
  const told = () => new Promise((resolve) => setTimeout(resolve, 1000));
  await reaches(header, "has the header");
  await told();
  await vscode.workspace.fs.rename(projectFile("Assets", "Moving"), projectFile("Assets", "Moved"));
  await reaches(moved, "follows the renamed folder");
  await told();
  await vscode.workspace.fs.rename(projectFile("Assets", "Moved"), projectFile("Assets", "Moving"));
  await reaches(header, "finds the folder renamed back");
  await told();
  await vscode.workspace.fs.delete(projectFile("Assets", "Moving"), { recursive: true });
  await reaches(null, "loses the deleted folder");
});

test("includes by name find the built-in CGIncludes of the project's editor", async () => {
  await activateExtension();
  const editor = await fakeUnityEditor();
  await writeText(vscode.Uri.joinPath(editor.resources, "CGIncludes", "UnityCG.cginc"), "float UnityCG;\n");
  await vscode.workspace.getConfiguration("unityShader").update("editorPath", editor.folder.fsPath, vscode.ConfigurationTarget.Workspace);

  const shaderUri = projectFile("Assets", "Shaders", "BuiltIn.shader");
  await writeText(shaderUri, shaderIncluding("UnityCG.cginc"));
  const shader = await vscode.workspace.openTextDocument(shaderUri);
  await waitFor(analysisOf(shader), ({ files }) => files.includes("<BUILTIN>/UnityCG.cginc"), "the shader reads the editor's UnityCG.cginc");
});

test("files Unity keeps, in Library/PackageCache and the editor folder, open read-only", async () => {
  await activateExtension();
  const cached = projectFile("Library", "PackageCache", "com.example.cached@1a2b3c4d", "ShaderLibrary", "Cached.hlsl");
  await writeText(cached, "float Cached;\n");
  const editor = await fakeUnityEditor();
  const builtIn = vscode.Uri.joinPath(editor.resources, "CGIncludes", "Lighting.cginc");
  await writeText(builtIn, "float Lighting;\n");

  assert.equal(await editable(projectFile("Assets", "Shaders", "Example.hlsl")), true, "a project file is editable");
  assert.equal(await editable(cached), false, "a PackageCache file is read-only");
  assert.equal(await editable(builtIn), false, "a file of the editor outside the workspace is read-only");
});
