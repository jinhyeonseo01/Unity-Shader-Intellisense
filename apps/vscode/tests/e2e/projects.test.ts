import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { UnityProject } from "@clerin/shader-language-server/protocol";
import { activateExtension, workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";

const projects = () => vscode.commands.executeCommand<UnityProject[]>("unityShader.projects");

const writeText = (uri: vscode.Uri, text: string) => vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(text));

test("the server finds the open Unity project, its version and its packages", async () => {
  await activateExtension();
  const folder = workspaceFolder();
  const [project, ...others] = await projects();
  assert.equal(others.length, 0);
  assert.equal(project.root, folder.uri.fsPath);
  assert.equal(project.editorVersion, "6000.7.0f1");

  const embedded = project.packages?.find((unityPackage) => unityPackage.name === "com.example.shaders");
  assert.deepEqual(embedded, {
    name: "com.example.shaders",
    version: "file:com.example.shaders",
    source: "embedded",
    path: vscode.Uri.joinPath(folder.uri, "Packages", "com.example.shaders").fsPath,
    readOnly: false,
  });
  // Where a built-in package is depends on the editors this machine has.
  const builtIn = project.packages?.find((unityPackage) => unityPackage.name === "com.unity.modules.imgui");
  assert.equal(builtIn?.readOnly, true);
});

test("the server reads the project again when Unity rewrites its lock", async () => {
  await activateExtension();
  const packages = vscode.Uri.joinPath(workspaceFolder().uri, "Packages");
  await writeText(
    vscode.Uri.joinPath(packages, "com.example.extra", "package.json"),
    JSON.stringify({ name: "com.example.extra", version: "1.0.0" }),
  );
  const lockUri = vscode.Uri.joinPath(packages, "packages-lock.json");
  const lock = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(lockUri)));
  lock.dependencies["com.example.extra"] = { version: "file:com.example.extra", depth: 0, source: "embedded", dependencies: {} };
  await writeText(lockUri, JSON.stringify(lock, null, 2));

  await waitFor(
    projects,
    ([project]) => project?.packages?.some((unityPackage) => unityPackage.name === "com.example.extra") === true,
    "the server lists the package added to the lock",
  );
});

test("the server uses the editor folder set in unityShader.editorPath", async () => {
  await activateExtension();
  // The server takes a folder as an editor when it holds the editor's Resources folder.
  const editor = vscode.Uri.joinPath(workspaceFolder().uri, "..", "Unity 6000.7.0f1");
  const resources = process.platform === "darwin" ? ["Unity.app", "Contents", "Resources"] : ["Editor", "Data", "Resources"];
  await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(editor, ...resources));
  await vscode.workspace.getConfiguration("unityShader").update("editorPath", editor.fsPath, vscode.ConfigurationTarget.Workspace);

  await waitFor(projects, ([project]) => project?.editorPath === editor.fsPath, "the server uses the editor from the setting");
});
