// What the files of the Unity package make the editor show. The tests write
// them as Unity would, with this process as the running editor.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { projectFile, workspaceFolder, writeText } from "./extension";
import { test } from "./harness";
import { openShader, projectOf, waitForSidebar } from "./sidebar";

const root = () => workspaceFolder().uri.fsPath;
const stateFile = (name: string) => projectFile("Library", "ShaderIntelliSense", `${name}.json`);
const SESSION = { format: 1, session: "e2e" };
const EDITOR = { ...SESSION, bridge: "0.0.1", unity: "6000.7.1f1", process: process.pid };
const tell = (name: string, content: object) => writeText(stateFile(name), JSON.stringify(content));

async function setInstalled(installed: boolean): Promise<void> {
  const lockUri = projectFile("Packages", "packages-lock.json");
  const lock = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(lockUri)));
  if (installed) lock.dependencies["com.clerin.shader-intellisense"] = { version: "https://example.com/bridge.git", depth: 0, source: "git", dependencies: {}, hash: "0" };
  else delete lock.dependencies["com.clerin.shader-intellisense"];
  await writeText(lockUri, JSON.stringify(lock, null, 2));
}

/** Runs the test with the package installed and the editor running, and quits the editor after it. */
async function withUnity(run: () => Promise<void>): Promise<void> {
  await openShader();
  await setInstalled(true);
  try {
    await tell("editor", EDITOR);
    await waitForSidebar((shown) => /Connected to Unity/.test(projectOf(shown, root())), "the project is connected to Unity");
    await run();
  } finally {
    await vscode.workspace.fs.delete(projectFile("Library", "ShaderIntelliSense"), { recursive: true });
    await setInstalled(false);
  }
}

test("the project tells whether Unity is connected", async () => {
  await openShader();
  await waitForSidebar((shown) => /Connect Unity…/.test(projectOf(shown, root())), "the project offers to connect Unity");
  await withUnity(async () => {
    await tell("editor", { ...EDITOR, format: 2 });
    await waitForSidebar((shown) => /has another version/.test(projectOf(shown, root())), "the sidebar asks for the other version");
    await vscode.workspace.fs.delete(stateFile("editor"));
    await waitForSidebar((shown) => /Not connected to Unity/.test(projectOf(shown, root())), "the sidebar tells that Unity is closed");
  });
  assert.ok((await vscode.commands.getCommands()).includes("unityShader.connectUnity"));
});
