// The sidebar's tree of the project's shader files.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as vscode from "vscode";
import type { ProjectIndexSummary } from "@clerin/shader-language-server/protocol";
import type { ShownNode } from "../../src/files-view";
import type { FileFinder } from "../../src/find-file";
import { activateExtension, colorsHeader, featuresHeader, projectFile, workspaceFolder, writeText } from "./extension";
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
    assert.deepEqual(childrenOf(shown, "PackageCache"), [{ label: "com.example.listed", menu: "folder workspace", description: "2.0.0", children: [{ label: "Listed.hlsl", menu: "file workspace", icon: "file-hlsl.svg" }] }]);
    assert.deepEqual(shown.files.nodes.find(({ label }) => label === "PackageCache")?.description, "read-only");
    assert.deepEqual(names(shown, "Packages"), ["com.example.shaders"]);
    // A shader can be added where Unity imports one and leaves it.
    assert.deepEqual(shown.files.nodes.filter(({ label }) => label !== "CGIncludes").map(({ label, menu }) => [label, menu]),
      [["Assets", "folder workspace add"], ["Packages", "folder workspace"], ["PackageCache", "folder workspace"]]);
    assert.equal(childrenOf(shown, "Packages")?.[0].menu, "folder workspace add");
    const index = await vscode.commands.executeCommand<ProjectIndexSummary>("unityShader.projectIndex", workspaceFolder().uri.fsPath);
    const listed = shown.files.nodes.filter(({ label }) => label !== "CGIncludes").flatMap((group) => fileIds([group], group.label, "")
      .map((id) => id.replace(/^Packages\/(?:Packages|PackageCache)\//, "Packages/")));
    // The index also has what other tests deleted and VS Code still holds open.
    const onDisk = (id: string) => existsSync(projectFile(...id.replace("Packages/com.example.listed", "Library/PackageCache/com.example.listed@5e6f").split("/")).fsPath);
    const indexed = index.fileIds.filter((id) => /\.(?:shader|hlsl|raytrace|urtshader)$/.test(id) && onDisk(id));
    assert.deepEqual(listed.sort(), indexed.sort());
  } finally {
    await writeText(lock, before);
  }
  await waitForSidebar((now) => !childrenOf(now, "PackageCache"), "the package is gone with its last file");
});

test("files and folders made, renamed and deleted on disk change the tree, where each kind of file has its icon", async () => {
  await activateExtension();
  await openFiles();
  const kinds = { "A.shader": "shader", "B.hlsl": "hlsl", "C.HLSLI": "hlsl", "D.compute": "compute", "E.cginc": "cginc", "F.raytrace": "raytrace", "G.urtshader": "raytrace", "H.shadergraph": "shadergraph" };
  await Promise.all(Object.keys(kinds).map((name) => writeText(projectFile("Assets", "Tree", "Deep", name), "")));
  const shown = await waitForSidebar((now) => names(now, "Assets", "Tree", "Deep")?.length === 8, "the files are listed with their folders");
  assert.deepEqual(childrenOf(shown, "Assets", "Tree", "Deep")?.map(({ label, icon }) => [label, icon]), Object.entries(kinds).map(([name, kind]) => [name, `file-${kind}.svg`]));
  await writeText(projectFile("Assets", "Tree", "Notes.txt"), "");
  await vscode.workspace.fs.rename(projectFile("Assets", "Tree", "Deep"), projectFile("Assets", "Tree", "Moved"));
  await waitForSidebar((now) => names(now, "Assets", "Tree")?.join() === "Moved", "the folder has its new name");
  await vscode.workspace.fs.delete(projectFile("Assets", "Tree"), { recursive: true });
  await waitForSidebar((now) => names(now, "Assets")?.includes("Tree") === false, "the folder is gone");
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

test("the search finds a file by its name and by the path of an include, and opens it", async () => {
  await activateExtension();
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  // Away from the tree, which then does not follow the disk.
  await vscode.commands.executeCommand("workbench.view.explorer");
  const finder = (query?: string) => vscode.commands.executeCommand<ReturnType<FileFinder["shown"]>>("unityShader.fileFinder", query);
  const added = projectFile("Assets", "Shaders", "JustAdded.hlsl");
  await writeText(added, "");
  try {
    await vscode.commands.executeCommand("unityShader.findFile");
    const listed = await waitFor(() => finder(), (now) => now?.rows.some(({ label }) => label === "JustAdded.hlsl") === true, "the new file is listed");
    assert.deepEqual(listed!.rows.find(({ label }) => label === "Colors.hlsl"), { label: "Colors.hlsl", description: "Packages/com.example.shaders/ShaderLibrary/Colors.hlsl" });
    await finder("justadd");
    await waitFor(() => finder(), (now) => now?.active?.label === "JustAdded.hlsl", "a part of the name finds it");
    await finder("com.example.shaders/ShaderLibrary/Colors.hlsl");
    await waitFor(() => finder(), (now) => now?.active?.label === "Colors.hlsl", "a path finds it");
    await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
    await waitFor(async () => vscode.window.activeTextEditor?.document.uri.fsPath, (opened) => opened === colorsHeader().fsPath, "the chosen file opens");
    assert.equal(await finder(), null);
  } finally {
    await vscode.workspace.fs.delete(added);
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await openFiles();
  }
});

test("the menu of the tree copies paths, compares files, and finds a node in the Explorer and in the search", async () => {
  await activateExtension();
  const run = (command: string, uri: vscode.Uri) => vscode.commands.executeCommand(`unityShader.files.${command}`, { uri });
  const copied = async () => (await vscode.env.clipboard.readText()).replaceAll("\\", "/");
  const shader = projectFile("Assets", "Shaders", "Example.shader");
  // Where git ignores it, in the workspace, and outside of it as a local package can be.
  const ignore = projectFile(".gitignore");
  const places = [projectFile("Library", "PackageCache", "com.example.found@1a2b"), projectFile("Assets", "Found [1]"), projectFile("..", "FoundOutside")];
  const before = await vscode.env.clipboard.readText();
  try {
    await run("copyPath", shader);
    assert.equal(await copied(), shader.fsPath.replaceAll("\\", "/"));
    await run("copyRelativePath", shader);
    assert.equal(await copied(), "Assets/Shaders/Example.shader");

    await run("selectForCompare", featuresHeader());
    await run("compareWithSelected", shader);
    const compared = await waitFor(async () => vscode.window.tabGroups.activeTabGroup.activeTab?.input, (input) => input instanceof vscode.TabInputTextDiff, "the two are compared") as vscode.TabInputTextDiff;
    assert.deepEqual([compared.original.fsPath, compared.modified.fsPath], [featuresHeader().fsPath, shader.fsPath]);
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");

    await run("revealInExplorer", shader);
    // It opens what is selected there, also while another program's window is in front.
    await waitFor(async () => {
      await vscode.commands.executeCommand("filesExplorer.openFilePreserveFocus");
      return vscode.window.activeTextEditor?.document.uri.fsPath;
    }, (opened) => opened === shader.fsPath, "the Explorer has it selected");
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");

    await writeText(ignore, "/Library/");
    for (const place of places) await writeText(vscode.Uri.joinPath(place, "Found.hlsl"), "float onlyFoundHere;");
    for (const place of places) {
      await run("findInFolder", place);
      await vscode.commands.executeCommand("workbench.action.findInFiles", { query: "onlyFoundHere", triggerSearch: true });
      const found = await waitFor(async () => {
        await vscode.commands.executeCommand("search.action.copyAll");
        return copied();
      }, (text) => text.includes("onlyFoundHere") && text.includes(place.path.split("/").pop()!), "the search finds what is in the folder");
      assert.equal(found.match(/onlyFoundHere/g)?.length, 1, found);
    }
  } finally {
    await vscode.env.clipboard.writeText(before);
    await Promise.allSettled([ignore, ...places].map((place) => vscode.workspace.fs.delete(place, { recursive: true })));
    await openFiles();
  }
});
