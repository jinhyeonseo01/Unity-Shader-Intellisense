// The sidebar's tree of the project's shader files.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as vscode from "vscode";
import type { ProjectIndexSummary } from "@clerin/shader-language-server/protocol";
import type { ShownNode } from "../../src/files-view";
import { activateExtension, featuresHeader, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { childrenOf, openFiles, waitForSidebar, type Sidebar } from "./sidebar";

const names = (shown: Sidebar, ...at: string[]) => childrenOf(shown, ...at)?.map(({ label }) => label);

/** The file ids the tree stands for. */
function fileIds(nodes: ShownNode[], group: string, folder: string): string[] {
  return nodes.flatMap(({ label, children }) => {
    const id = folder ? `${folder}/${label}` : group === "Assets" ? label : `Packages/${label}`;
    return children ? fileIds(children, group, id) : [id];
  });
}

test("the tree lists the shader files the index reads, by the folder Unity takes them from", async () => {
  await activateExtension();
  const lock = projectFile("Packages", "packages-lock.json");
  const before = Buffer.from(await vscode.workspace.fs.readFile(lock)).toString();
  const added = JSON.parse(before);
  for (const name of ["com.example.listed", "com.example.scripts"]) {
    const folder = ["Library", "PackageCache", `${name}@5e6f`];
    added.dependencies[name] = { version: "2.0.0", depth: 0, source: "registry", dependencies: {} };
    await writeText(projectFile(...folder, "package.json"), JSON.stringify({ name, version: "2.0.0" }));
    await writeText(projectFile(...folder, name.endsWith("listed") ? "Listed.hlsl" : "Script.cs"), "");
  }
  try {
    await writeText(lock, JSON.stringify(added));
    await openFiles();
    const shown = await waitForSidebar((now) => names(now, "PackageCache")?.includes("com.example.listed") === true, "the new package is listed");
    assert.deepEqual(childrenOf(shown, "PackageCache"), [{ label: "com.example.listed", description: "2.0.0", children: [{ label: "Listed.hlsl", icon: "file-hlsl.svg" }] }]);
    assert.deepEqual(shown.files.nodes.find(({ label }) => label === "PackageCache")?.description, "read-only");
    assert.deepEqual(names(shown, "Packages"), ["com.example.shaders"]);
    const index = await vscode.commands.executeCommand<ProjectIndexSummary>("unityShader.projectIndex", workspaceFolder().uri.fsPath);
    const listed = shown.files.nodes.filter(({ label }) => label !== "CGIncludes").flatMap((group) => fileIds([group], group.label, "")
      .map((id) => id.replace(/^Packages\/(?:Packages|PackageCache)\//, "Packages/")));
    // The index also has what other tests deleted and VS Code still holds open.
    const onDisk = (id: string) => existsSync(projectFile(...id.replace("Packages/com.example.listed", "Library/PackageCache/com.example.listed@5e6f").split("/")).fsPath);
    const indexed = index.fileIds.filter((id) => /\.(?:shader|hlsl|raytrace)$/.test(id) && onDisk(id));
    assert.deepEqual(listed.sort(), indexed.sort());
  } finally {
    await writeText(lock, before);
  }
  await waitForSidebar((now) => !childrenOf(now, "PackageCache"), "the package is gone with its last file");
});

test("files and folders made, renamed and deleted on disk change the tree", async () => {
  await activateExtension();
  await openFiles();
  await writeText(projectFile("Assets", "Tree", "Deep", "New.hlsl"), "");
  await waitForSidebar((now) => names(now, "Assets", "Tree", "Deep")?.join() === "New.hlsl", "the file is listed with its folders");
  await writeText(projectFile("Assets", "Tree", "Notes.txt"), "");
  await vscode.workspace.fs.rename(projectFile("Assets", "Tree", "Deep"), projectFile("Assets", "Tree", "Moved"));
  await waitForSidebar((now) => names(now, "Assets", "Tree")?.join() === "Moved", "the folder has its new name");
  await vscode.workspace.fs.delete(projectFile("Assets", "Tree"), { recursive: true });
  await waitForSidebar((now) => names(now, "Assets")?.includes("Tree") === false, "the folder is gone");
});

test("each kind of file has its icon", async () => {
  await activateExtension();
  await openFiles();
  const kinds = { "A.shader": "shader", "B.hlsl": "hlsl", "C.HLSLI": "hlsl", "D.compute": "compute", "E.cginc": "cginc", "F.raytrace": "raytrace", "G.urtshader": "raytrace" };
  await Promise.all(Object.keys(kinds).map((name) => writeText(projectFile("Assets", "Kinds", name), "")));
  try {
    const shown = await waitForSidebar((now) => names(now, "Assets", "Kinds")?.length === 7, "all are listed");
    assert.deepEqual(childrenOf(shown, "Assets", "Kinds")?.map(({ label, icon }) => [label, icon]), Object.entries(kinds).map(([name, kind]) => [name, `file-${kind}.svg`]));
  } finally {
    await vscode.workspace.fs.delete(projectFile("Assets", "Kinds"), { recursive: true });
  }
});

test("the tree selects the file being edited and leaves the focus in the editor", async () => {
  await activateExtension();
  await openFiles();
  const selects = (name: string) => waitForSidebar(({ files }) => files.selected.length === 1 && files.selected[0].endsWith(`/Shaders/${name}`), `${name} is selected`);
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(featuresHeader()));
  await selects("Features.hlsl");
  await vscode.commands.executeCommand("type", { text: "x" });
  await waitFor(async () => editor.document.isDirty, (dirty) => dirty, "typing goes to the editor");
  await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");

  const explorer = vscode.workspace.getConfiguration("explorer");
  await explorer.update("autoReveal", false, vscode.ConfigurationTarget.Workspace);
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(projectFile("Assets", "Shaders", "Example.shader")));
  await new Promise((resolve) => setTimeout(resolve, 400));
  await selects("Features.hlsl");
  await explorer.update("autoReveal", undefined, vscode.ConfigurationTarget.Workspace);
  await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
});
