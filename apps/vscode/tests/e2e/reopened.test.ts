// Two windows after each other on one project (run.mjs): the first leaves a
// preview, and the second has it back. In between the project gets URP and
// loses the material the first one chose.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, workspaceFolder } from "./extension";
import { test } from "./harness";
import { changePreview, fieldOf, openShader, openSidebar, ROCK, rowOf, setValue, SHADER_ID, sidebarFile, tabOf, waitForSidebar } from "./sidebar";

if (process.env.UNITY_SHADER_E2E_WINDOW === "first") {
  test("a preview is left for the window that opens next", async () => {
    await openShader();
    const projectRoot = workspaceFolder().uri.fsPath;
    assert.ok(await changePreview({ kind: "keywords", projectRoot, shader: SHADER_ID, selections: [{ options: ["_DETAIL_A", "_DETAIL_B"], value: "_DETAIL_A" }], follow: [] }));
    assert.ok(await changePreview({ kind: "environment", projectRoot, shader: SHADER_ID, set: { platform: "vulkan-android" } }));
    assert.ok(await changePreview({ kind: "material", projectRoot, shader: SHADER_ID, material: ROCK }));
    await waitForSidebar((shown) => rowOf(shown, "_DETAIL_A")?.changed === true && !!fieldOf(shown, "platform")?.change, "both are previewed");
  });
} else if (process.env.UNITY_SHADER_E2E_WINDOW === "second") {
  test("a new window previews what the last one did, without what the project has lost", async () => {
    await activateExtension();
    await openSidebar();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(sidebarFile("Sidebar.shader")),
      { selection: new vscode.Range(15, 0, 15, 0) });
    const shown = await waitForSidebar((now) => fieldOf(now, "platform")?.value === "vulkan-android"
      && tabOf(now, "material") === "New material", "the preview is back and the lost material is not");
    assert.deepEqual([rowOf(shown, "_DETAIL_A")?.value, rowOf(shown, "_DETAIL_A")?.about], ["A", "Originally Off Revert"]);
  });

  test("the environment previews a setting of the project's URP asset, in the line of its quality level", async () => {
    let shown = await waitForSidebar((now) => fieldOf(now, "settings.ssao") !== undefined, "the form has the settings");
    assert.equal(fieldOf(shown, "settings.ssao")!.value, "On");
    assert.ok(shown.shader.html.includes("<summary>Scene assumptions</summary>") && shown.shader.html.includes("Fog"));
    const level = () => /<label class="option"><input type="radio" name="quality"[^>]* checked>[^]*?<\/label>/.exec(shown.shader.html)![0];
    assert.match(level(), /<small>the project&#39;s<\/small><small class="line">[^<]* · SSAO on<\/small>/);
    assert.ok(!level().includes("changed"));
    await setValue("settings.ssao", false);
    shown = await waitForSidebar((now) => fieldOf(now, "settings.ssao")!.change === "Originally On", "the form shows the previewed setting");
    assert.ok(fieldOf(shown, "settings.ssao")!.value === "Off" && level().includes("changed"));
    // Its own value again is no preview.
    await setValue("settings.ssao", true);
    await waitForSidebar((now) => fieldOf(now, "settings.ssao")!.change === "", "the setting is back");
    await changePreview({ kind: "resetAll" });
    await waitForSidebar((now) => !rowOf(now, "_DETAIL_A")!.changed && !fieldOf(now, "platform")!.change, "everything is back");
  });
}
