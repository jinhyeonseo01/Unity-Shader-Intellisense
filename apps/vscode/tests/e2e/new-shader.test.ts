// The first steps of a new user: a shader from a template, the home's list of
// first steps and the walkthrough.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { Dashboard } from "../../src/dashboard";
import type { PageMessage } from "../../src/page";
import { activateExtension, EXTENSION_ID, featuresShader, projectFile, workspaceFolder, writeText } from "./extension";
import { test, waitFor } from "./harness";

const folder = () => projectFile("Assets", "Made");
const made = (name: string) => vscode.Uri.joinPath(folder(), name);
const read = async (uri: vscode.Uri) => new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
const names = async () => (await vscode.workspace.fs.readDirectory(folder())).map(([name]) => name).sort();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const accept = () => vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
const leave = () => vscode.commands.executeCommand("workbench.action.closeQuickOpen");
const create = (...args: unknown[]) => vscode.commands.executeCommand("unityShader.newShader", ...args);
/** Accept the box that is open, as often as it takes: it opens a moment after the command. */
async function acceptUntil(done: Promise<unknown>) {
  let over = false;
  void Promise.resolve(done).finally(() => (over = true));
  for (let tries = 0; !over && tries < 40; tries++) {
    await pause(150);
    if (!over) await accept();
  }
  assert.ok(over, "the box is accepted");
}

test("a new shader starts from a template, is analyzed without a problem and replaces nothing", async () => {
  await activateExtension();
  await vscode.workspace.fs.createDirectory(folder());
  try {
    await acceptUntil(Promise.resolve(create(folder(), "shader-urp-unlit-split")));
    assert.deepEqual(await names(), ["NewUnlit.shader", "NewUnlitForwardPass.hlsl", "NewUnlitGBufferPass.hlsl", "NewUnlitInput.hlsl"]);
    const { document } = vscode.window.activeTextEditor!;
    assert.equal(document.uri.toString(), made("NewUnlit.shader").toString());
    assert.match(document.getText(), /^Shader "[^"]*NewUnlit"/);
    const problems = () => vscode.languages.getDiagnostics(document.uri).filter(({ source, code }) => source === "Unity Shader" && code !== "PP_INCLUDE_NOT_FOUND");
    await pause(1_000);
    assert.deepEqual(problems().filter(({ severity }) => severity === vscode.DiagnosticSeverity.Error).map(({ message }) => message), []);

    // The next one has a name of its own.
    const first = await read(made("NewUnlit.shader"));
    await acceptUntil(Promise.resolve(create(folder(), "shader-urp-unlit")));
    assert.ok((await names()).includes("NewUnlit1.shader"));
    assert.equal(await read(made("NewUnlit.shader")), first);

    // A file that comes to be there while the name is typed stays.
    const before = await names();
    const late = Promise.resolve(create(folder(), "shader-urp-lit-split"));
    await pause(800);
    await writeText(made("NewLitInput.hlsl"), "// mine");
    await accept();
    await pause(500);
    await leave();
    await Promise.race([late, pause(3_000)]);
    assert.equal(await read(made("NewLitInput.hlsl")), "// mine");
    assert.deepEqual(await names(), [...before, "NewLitInput.hlsl"].sort());

    // Left at the kind and at the name.
    for (const template of [undefined, "shader-urp-lit"]) {
      const left = Promise.resolve(create(folder(), template));
      await pause(500);
      await leave();
      await left;
    }
    assert.deepEqual(await names(), [...before, "NewLitInput.hlsl"].sort());
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(folder(), { recursive: true });
  }
});

test("each kind of file has its own extension, and a name with another one is not taken", async () => {
  await vscode.workspace.fs.createDirectory(folder());
  try {
    for (const template of ["shader-builtin-diffuse", "raytrace-camera-rays", "shader-ray-hit", "urtshader-ray-query", "compute-rwtexture-kernel", "cginc-legacy-include"]) {
      await acceptUntil(Promise.resolve(create(folder(), template)));
    }
    assert.deepEqual(await names(), ["NewCGInclude.cginc", "NewCompute.compute", "NewDiffuse.shader", "NewRayHit.shader", "NewRayTracing.raytrace", "NewUnifiedRayTracing.urtshader"]);
    assert.match(await read(made("NewRayTracing.raytrace")), /\[shader\("raygeneration"\)\]/);
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(folder(), { recursive: true });
  }
});

test("a new shader goes beside the file being edited, and to Assets from a file Unity does not import", async () => {
  const placed: vscode.Uri[] = [];
  try {
    for (const [file, where] of [[featuresShader(), "Assets/Shaders"], [projectFile("ProjectSettings", "ProjectVersion.txt"), "Assets"]] as const) {
      await vscode.window.showTextDocument(file);
      await acceptUntil(Promise.resolve(create(undefined, "shader-urp-simplelit")));
      const { uri } = vscode.window.activeTextEditor!.document;
      placed.push(uri);
      assert.equal(vscode.workspace.asRelativePath(uri, false), `${where}/NewSimpleLit.shader`);
    }
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    for (const uri of placed) if (uri.path.startsWith(workspaceFolder().uri.path) && uri.path.endsWith("/NewSimpleLit.shader")) await vscode.workspace.fs.delete(uri);
  }
});

test("the home lists the first steps until they are closed, and the walkthrough's commands are there", async () => {
  type Shown = ReturnType<Dashboard["shown"]>;
  const dashboard = (message?: PageMessage) => vscode.commands.executeCommand<Shown>("unityShader.dashboard", message);
  const toggle = () => dashboard({ type: "action", action: "start", key: "" });
  await vscode.commands.executeCommand("unityShader.openDashboard", "home");
  const open = await waitFor(() => dashboard(), ({ html }) => html.includes('data-action="newShader"'), "the first steps are shown");
  assert.match(open.html, /data-action="start" aria-expanded="true"/);
  await toggle();
  const closed = await waitFor(() => dashboard(), ({ html }) => html.includes('data-action="start" aria-expanded="false"'), "they are closed");
  assert.ok(!closed.html.includes('data-action="newShader"'));
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await vscode.commands.executeCommand("unityShader.openDashboard", "home");
  await waitFor(() => dashboard(), ({ visible, html }) => visible && html.includes('aria-expanded="false"'), "they stay closed in the next tab");
  await toggle();

  const { walkthroughs: [{ steps }] } = vscode.extensions.getExtension(EXTENSION_ID)!.packageJSON.contributes as { walkthroughs: { steps: { description: string }[] }[] };
  const known = await vscode.commands.getCommands();
  const used = steps.flatMap(({ description }) => [...description.matchAll(/\(command:([\w.]+)\)/g)].map(([, command]) => command));
  assert.ok(steps.length === 4 && used.length >= 6);
  assert.deepEqual(used.filter((command) => !known.includes(command)), []);
  await dashboard({ type: "action", action: "walkthrough", key: "" });
  await waitFor(async () => vscode.window.tabGroups.activeTabGroup.activeTab, (tab) => tab !== undefined && !(tab.input instanceof vscode.TabInputWebview && tab.input.viewType.includes("unityShader")), "the walkthrough is in front");
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
});
