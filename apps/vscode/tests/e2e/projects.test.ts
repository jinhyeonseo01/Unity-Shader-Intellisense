import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { UnityProject } from "@clerin/shader-language-server/protocol";
import { activateExtension, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";

const projects = () => vscode.commands.executeCommand<UnityProject[]>("unityShader.projects");

test("the server finds the open Unity project, and reads it again when Unity rewrites its lock", async () => {
  await activateExtension();
  const folder = workspaceFolder();
  const [project, ...others] = await projects();
  assert.equal(others.length, 0);
  assert.equal(project.root, folder.uri.fsPath);
  assert.equal(project.editorVersion, "6000.7.0f1");

  const embedded = project.packages?.find((unityPackage) => unityPackage.name === "com.example.shaders");
  assert.deepEqual(embedded, {
    name: "com.example.shaders",
    version: "1.0.0",
    source: "embedded",
    path: projectFile("Packages", "com.example.shaders").fsPath,
    readOnly: false,
  });
  // Where a built-in package is depends on the editors this machine has.
  const builtIn = project.packages?.find((unityPackage) => unityPackage.name === "com.unity.modules.imgui");
  assert.equal(builtIn?.readOnly, true);

  const packages = projectFile("Packages");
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
