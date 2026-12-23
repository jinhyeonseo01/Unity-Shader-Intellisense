// What the Unity package's files make the server know, and for how long.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { BRIDGE_PACKAGE, UnityBridge, type BridgeFile } from "../src/project/unity-bridge";
import type { UnityConnection, UnityPackage } from "../src/protocol";
import { testProject, writeFile } from "./fixture-tree";

const PACKAGE: UnityPackage = { name: BRIDGE_PACKAGE, version: "0.0.1", source: "git", path: null, readOnly: true };
const EDITOR = { format: 1, session: "one", bridge: "0.0.1", unity: "6000.7.1f1", process: 42, graphicsApi: 18, quality: 0, assets: [] };

function bridged(t: TestContext, packages = [PACKAGE]) {
  const project = testProject(t, {}, packages);
  const running = new Set([42]);
  const changes: BridgeFile[][] = [];
  const states: UnityConnection["state"][] = [];
  const opened: UnityConnection["opened"][] = [];
  const bridge = new UnityBridge(process.platform, { changed: (_root, files) => changes.push([...files]), connected: (told) => { states.push(told.state); opened.push(told.opened); } },
    { isRunning: (id) => running.has(id), startedAt: () => 0 });
  t.after(() => bridge.dispose());
  let written = 0;
  const file = (name: string) => path.join(project.root, "Library", "ShaderIntelliSense", `${name}.json`);
  const write = (name: string, content: unknown) => {
    writeFile(file(name), typeof content === "string" ? content : JSON.stringify(content));
    // Two writes of a test can come within what a file time tells apart.
    fs.utimesSync(file(name), 1000, 1000 + ++written);
  };
  return { project, bridge, running, changes, states, opened, write, remove: (name: string) => fs.rmSync(file(name)) };
}

test("a project without the package is not followed", async (t) => {
  const { project, bridge, states, write } = bridged(t, []);
  write("editor", EDITOR);
  await bridge.follow([project]);
  assert.equal(bridge.state(project.root), "absent");
  assert.deepEqual(states, ["absent"]);
});

test("the editor is connected while its process runs", async (t) => {
  const { project, bridge, running, changes, states, write, remove } = bridged(t);
  await bridge.follow([project]);
  assert.deepEqual(states, ["closed"]);

  write("editor", EDITOR);
  await bridge.update();
  assert.equal(bridge.state(project.root), "connected");
  assert.equal(bridge.editor(project.root)?.unity, "6000.7.1f1");
  await bridge.update();
  assert.equal(changes.length, 1);

  // A crash leaves the files.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 5000 });
  running.clear();
  await bridge.update();
  assert.equal(bridge.state(project.root), "closed");
  assert.equal(bridge.editor(project.root), null);

  running.add(43);
  write("editor", { ...EDITOR, session: "two", process: 43 });
  await bridge.update();
  assert.equal(bridge.state(project.root), "connected");
  // The editor deletes them when it quits.
  remove("editor");
  await bridge.update();
  await bridge.update();
  assert.deepEqual(states, ["closed", "connected", "closed", "connected", "closed"]);
});

test("a file that is being replaced leaves what it said", async (t) => {
  const { project, bridge, changes, write, remove } = bridged(t);
  // Only this test looks, and never twice while the file is gone.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  write("editor", EDITOR);
  await bridge.follow([project]);
  assert.equal(bridge.state(project.root), "connected");
  write("editor", JSON.stringify(EDITOR).slice(0, 40));
  await bridge.update();
  assert.equal(bridge.state(project.root), "connected");
  remove("editor");
  await bridge.update();
  write("editor", { ...EDITOR, unity: "6000.7.2f1" });
  await bridge.update();
  assert.equal(bridge.editor(project.root)?.unity, "6000.7.2f1");
  assert.deepEqual(changes, [["editor"]]);
});

test("the shader that was opened from Unity is told with the connection, while the editor runs", async (t) => {
  const { project, bridge, opened, write } = bridged(t);
  write("editor", EDITOR);
  write("opened", { format: 1, session: "earlier", asset: "Assets/Old.shader" });
  await bridge.follow([project]);
  write("opened", { format: 1, session: "one", asset: "" });
  await bridge.update();
  write("opened", { format: 1, session: "one", asset: "Assets/New.shader" });
  await bridge.update();
  await bridge.follow([project]);
  assert.deepEqual(opened, [null, null, "Assets/New.shader", "Assets/New.shader"]);
});

test("the names of shaders without a source file hold while the editor runs", async (t) => {
  const { project, bridge, changes, write, remove } = bridged(t);
  write("editor", EDITOR);
  await bridge.follow([project]);
  assert.equal(bridge.shaderNames(project.root), null);
  write("shaders", { format: 1, session: "one", names: ["Standard", "Shader Graphs/Water"] });
  await bridge.update();
  assert.deepEqual(bridge.shaderNames(project.root), ["Standard", "Shader Graphs/Water"]);
  assert.deepEqual(changes, [["shaders"]]);
  write("shaders", { format: 1, session: "one", names: [1] });
  await bridge.update();
  assert.equal(bridge.shaderNames(project.root), null);
  write("shaders", { format: 1, session: "one", names: ["Standard"] });
  remove("editor");
  await bridge.update();
  await bridge.update();
  assert.equal(bridge.shaderNames(project.root), null);
});

test("files of another format, or from before the computer started, are not used", async (t) => {
  const { project, bridge, write } = bridged(t);
  write("editor", { ...EDITOR, format: 2 });
  await bridge.follow([project]);
  assert.equal(bridge.state(project.root), "update");
  const late = new UnityBridge(process.platform, { changed: () => undefined, connected: () => undefined }, { isRunning: () => true, startedAt: () => Date.now() });
  t.after(() => late.dispose());
  write("editor", EDITOR);
  await late.follow([project]);
  assert.equal(late.state(project.root), "closed");
});

test("two projects do not mix", async (t) => {
  const one = bridged(t);
  const other = testProject(t, {}, [PACKAGE]);
  one.write("editor", EDITOR);
  await one.bridge.follow([one.project, other]);
  assert.equal(one.bridge.state(one.project.root), "connected");
  assert.equal(one.bridge.state(other.root), "closed");
  // Reading the projects again keeps what is known.
  await one.bridge.follow([other, one.project]);
  assert.equal(one.bridge.state(one.project.root), "connected");
  assert.equal(one.changes.length, 0);
});
