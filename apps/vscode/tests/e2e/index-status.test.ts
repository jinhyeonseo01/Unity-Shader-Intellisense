import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { IndexStatus } from "@clerin/shader-language-server/protocol";
import { indexDisplay } from "../../src/index-status";
import type { ShownStatus } from "../../src/status-items";
import { EXTENSION_ID, workspaceFolder } from "./extension";
import { test, waitFor } from "./harness";

// Run first so another test cannot mask a missing workspace activation event.
test("opening a Unity workspace shows the index before opening a shader", async () => {
  assert.equal(vscode.window.activeTextEditor, undefined);
  await waitFor(async () => vscode.extensions.getExtension(EXTENSION_ID)?.isActive, Boolean, "the Unity workspace activates the extension");
  const shown = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");
  const status = await waitFor(shown, ({ index }) => index?.state === "ready", "the workspace index finishes");
  assert.ok(status.index?.total && status.index.total === status.index.done);
  assert.ok(status.indexBar);
  assert.ok(status.indexBar.tooltip.includes(workspaceFolder().uri.fsPath));
  assert.ok(status.indexBar.text.includes("$(check)"));
  assert.equal(status.context, null);
});

test("the index bar scopes recovery counts, failures and disabled projects", async () => {
  const a: IndexStatus = { projectRoot: "/A", state: "recovering", done: 0, total: null };
  const b: IndexStatus = { projectRoot: "/B", state: "failed", done: 3, total: 8 };
  const c: IndexStatus = { projectRoot: "/C", state: "off", done: 0, total: null };
  assert.equal(indexDisplay([a, b, c], "/C"), null);
  assert.equal(indexDisplay([c]), null);
  assert.ok(indexDisplay([a])?.text.startsWith("$(sync~spin)"));
  assert.ok(!indexDisplay([a])?.text.includes("/"));
  a.done = 12;
  a.total = 34;
  const workspace = indexDisplay([a, b, c]);
  assert.ok(workspace);
  assert.ok(workspace.text.includes("1/2") && workspace.text.includes("$(warning)"));
  assert.match(workspace.tooltip, /\/A .*12\/34\n\/B .*3\/8$/);
  assert.ok(indexDisplay([a, b], "/A")?.text.includes("12/34"));
  a.state = "ready";
  assert.ok(indexDisplay([a, b])?.text.startsWith("$(warning)"));
  b.state = "ready";
  assert.ok(indexDisplay([a, b])?.text.startsWith("$(check)"));
});
