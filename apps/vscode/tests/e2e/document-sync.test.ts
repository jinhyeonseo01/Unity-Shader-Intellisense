import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { ServerStatus } from "@clerin/shader-language-server/protocol";
import { activateExtension, workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";

const fixtureFile = (relativePath: string) => vscode.Uri.joinPath(workspaceFolder().uri, relativePath);

const serverStatus = () => vscode.commands.executeCommand<ServerStatus>("unityShader.serverStatus");

function versionHeld(status: ServerStatus, document: vscode.TextDocument): number | undefined {
  return status.documents.find((held) => held.uri === document.uri.toString())?.version;
}

test("the server receives the shader files the editor opens, and their edits", async () => {
  const hlsl = await vscode.workspace.openTextDocument(fixtureFile("Assets/Shaders/Example.hlsl"));
  const shader = await vscode.workspace.openTextDocument(fixtureFile("Assets/Shaders/Example.shader"));
  assert.equal(hlsl.languageId, "hlsl");
  assert.equal(shader.languageId, "shaderlab");

  // Opening the files activates the extension; this resolves once its server runs.
  await activateExtension();

  await waitFor(
    serverStatus,
    (status) => versionHeld(status, hlsl) === hlsl.version && versionHeld(status, shader) === shader.version,
    "the server holds both files",
  );

  const editor = await vscode.window.showTextDocument(hlsl);
  assert.ok(await editor.edit((edit) => edit.insert(new vscode.Position(0, 0), "// edited\n")));
  await waitFor(serverStatus, (status) => versionHeld(status, hlsl) === hlsl.version, "the server has the edit");
});
