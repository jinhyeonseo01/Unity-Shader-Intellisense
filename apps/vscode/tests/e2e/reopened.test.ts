// Two windows after each other on one project (run.mjs): the first leaves a
// preview, and the second has it back. In between the project gets URP and
// loses the material the first one chose.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, workspaceFolder } from "./extension";
import { test } from "./harness";
import { changePreview, groupOf, nodeOf, openShader, ROCK, SHADER_ID, sidebarFile, valuesOf, waitForSidebar } from "./sidebar";

if (process.env.UNITY_SHADER_E2E_WINDOW === "first") {
  test("a preview is left for the window that opens next", async () => {
    await openShader();
    const projectRoot = workspaceFolder().uri.fsPath;
    assert.ok(await changePreview({ kind: "keywords", projectRoot, shader: SHADER_ID, selections: [{ options: ["_DETAIL_A", "_DETAIL_B"], value: "_DETAIL_A" }], follow: [] }));
    assert.ok(await changePreview({ kind: "environment", projectRoot, shader: SHADER_ID, set: { platform: "vulkan-android" } }));
    assert.ok(await changePreview({ kind: "material", projectRoot, shader: SHADER_ID, material: ROCK }));
    const shown = await waitForSidebar(({ context }) => nodeOf(context, "shader:preview")?.label === "Preview 2", "both are previewed");
    assert.equal(nodeOf(shown.context, "shader:platform")?.children?.length, 1);
  });
} else if (process.env.UNITY_SHADER_E2E_WINDOW === "second") {
  test("a new window previews what the last one did, without what the project has lost", async () => {
    await activateExtension();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(sidebarFile("Sidebar.shader")),
      { selection: new vscode.Range(15, 0, 15, 0) });
    const shown = await waitForSidebar(({ context }) => nodeOf(context, "shader:preview")?.label === "Preview 2"
      && nodeOf(context, "shader:material")?.label === "New material", "the preview is back and the lost material is not");
    assert.deepEqual([groupOf(shown, "_DETAIL_A")?.label, ...valuesOf(groupOf(shown, "_DETAIL_A"))], ["_DETAIL_A", "Preview, one of 2", "Default: Off"]);
    assert.equal(nodeOf(shown.context, "shader:platform")?.label, "vulkan-android");
  });

  test("the environment form previews a setting of the project's URP asset", async () => {
    const projectRoot = workspaceFolder().uri.fsPath;
    await vscode.commands.executeCommand("unityShader.environment.focus");
    const occlusion = /<input type="checkbox" id="value-settings.ssao" data-key="settings.ssao"( checked)?>/;
    let { environment } = await waitForSidebar((shown) => occlusion.test(shown.environment.html), "the form has the settings");
    assert.equal(occlusion.exec(environment.html)?.[1], " checked");
    assert.ok(environment.html.includes("<h3>Scene assumptions</h3>") && environment.html.includes("Fog"));
    await changePreview({ kind: "environment", projectRoot, shader: SHADER_ID, set: { settings: { ssao: false } } });
    ({ environment } = await waitForSidebar((shown) => shown.environment.html.includes('data-action="revert" data-key="settings.ssao"'), "the form shows the previewed setting"));
    assert.ok(environment.html.includes("Previewed, instead of On") && !occlusion.exec(environment.html)?.[1]);
    assert.equal(environment.description, "Preview 2");
    await changePreview({ kind: "resetAll" });
    await waitForSidebar(({ context }) => !nodeOf(context, "shader:preview"), "everything is back");
  });
}
