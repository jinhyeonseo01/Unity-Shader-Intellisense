// The extension under test and the project it runs with, as each test reaches
// them, so that a test does not rely on one before it.
import assert from "node:assert/strict";
import * as vscode from "vscode";

export const EXTENSION_ID = "clerin.shader-intellisense-for-unity";

/** Resolves once the extension runs, with its server and its commands. */
export async function activateExtension(): Promise<void> {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, `${EXTENSION_ID} is installed`);
  await extension.activate();
}

/** The copy of the fixture project that run.mjs opens. */
export function workspaceFolder(): vscode.WorkspaceFolder {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, "the fixture project is open");
  return folder;
}

/** A file of the fixture project. */
export const projectFile = (...segments: string[]) => vscode.Uri.joinPath(workspaceFolder().uri, ...segments);

/** Features.shader, whose two passes include Features.hlsl, and the package header Colors.hlsl they read. */
export const featuresShader = () => projectFile("Assets", "Shaders", "Features.shader");
export const featuresHeader = () => projectFile("Assets", "Shaders", "Features.hlsl");
export const colorsHeader = () => projectFile("Packages", "com.example.shaders", "ShaderLibrary", "Colors.hlsl");

/** Writes a file on disk, outside the editor, as Unity or a version control tool would. */
export const writeText = (uri: vscode.Uri, text: string) => vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(text));

/**
 * An editor install folder beside the project, outside the workspace, as the
 * server takes one: it holds the editor's Resources folder. Created if missing.
 */
export async function fakeUnityEditor(): Promise<{ folder: vscode.Uri; resources: vscode.Uri }> {
  const folder = vscode.Uri.joinPath(workspaceFolder().uri, "..", "Unity 6000.7.0f1");
  const resources = vscode.Uri.joinPath(folder, ...(process.platform === "darwin" ? ["Unity.app", "Contents", "Resources"] : ["Editor", "Data", "Resources"]));
  await vscode.workspace.fs.createDirectory(resources);
  return { folder, resources };
}
