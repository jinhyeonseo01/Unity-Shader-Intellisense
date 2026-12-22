// A saved shader is checked under other keywords: an error only a material
// compiles is in the Problems panel with its keywords, the sidebar says how
// many combinations were checked, and a fix takes the error away.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { nodeOf, waitForSidebar } from "./sidebar";
import type { VariantReport } from "@clerin/shader-language-server/protocol";

const GUID = "7a".repeat(16);
const file = (name: string) => projectFile("Assets", "Variants", name);
const SHADER = `Shader "Test/Variants"
{
    SubShader
    {
        Pass
        {
            Name "Main"
            HLSLPROGRAM
            #pragma fragment frag
            #pragma shader_feature_local _A
            #pragma shader_feature_local _B
            #if defined(_A) && defined(_B)
            float both() { return MissingInBoth(1); }
            #endif
            ENDHLSL
        }
    }
}
`;
const MATERIAL = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!21 &2100000
Material:
  m_Name: Both
  m_Shader: {fileID: 4800000, guid: ${GUID}, type: 3}
  m_Parent: {fileID: 0}
  m_ValidKeywords:
  - _A
  - _B
  m_InvalidKeywords: []
`;

type ReportTab = { title: string; active: boolean; html: string; report: VariantReport | null; old: boolean; combination: string | null };

test("a save finds an error of a material's keywords, its report leads there and back, and the fix takes it away", async () => {
  await activateExtension();
  await writeText(file("Variants.shader.meta"), `fileFormatVersion: 2\nguid: ${GUID}\n`);
  await writeText(file("Both.mat.meta"), `fileFormatVersion: 2\nguid: ${"8b".repeat(16)}\n`);
  await writeText(file("Both.mat"), MATERIAL);
  await writeText(file("Variants.shader"), SHADER);
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file("Variants.shader")));
  const { document } = editor;
  const messages = async () => vscode.languages.getDiagnostics(document.uri).map(({ source, message }) => `${source}: ${message}`);
  const node = (id: string, label: string) => waitForSidebar(({ context }) => nodeOf(context, id)?.label.startsWith(label) === true, label);
  try {
    const before = await node("shader:variants", "Keyword combinations not checked");
    assert.equal(nodeOf(before.context, "shader:variants")?.description, "checked when the file is saved");
    await node("shader:problems", "No problems found");
    assert.deepEqual(await messages(), []);

    await editor.edit((edit) => edit.insert(new vscode.Position(0, 0), "\n"));
    assert.ok(await document.save());
    // The material is known once the index has read the new files.
    await waitFor(messages, (found) => found.length > 0, "the error of the material is found");
    assert.deepEqual(await messages(), ["unity-shader variant: 'MissingInBoth' is not declared in this unit. Seen with _A, _B, as in Assets/Variants/Both.mat."]);
    const shown = await node("shader:variants", "Further problems: 1");
    assert.match(nodeOf(shown.context, "shader:variants")!.tooltip!, /4 of 4 checked\nPasses: 1 of 1\nPlatform: .+\nMaterials: 1\n/);
    assert.equal(nodeOf(shown.context, "shader:variants")!.description, "in 4 keyword combinations");
    // It is not a problem of the keywords shown.
    assert.equal(nodeOf(shown.context, "shader:problems")?.label, "No problems found");

    // The summary opens the report, and does not check anything again.
    const summary = nodeOf(shown.context, "shader:variants")!;
    await vscode.commands.executeCommand(summary.command!, ...summary.arguments ?? []);
    const reports = () => vscode.commands.executeCommand<ReportTab[]>("unityShader.variantReports");
    const report = async (wanted: (tab: ReportTab) => boolean, text: string) =>
      (await waitFor(reports, (tabs) => tabs.length === 1 && wanted(tabs[0]), text))[0];
    const first = await report(({ report: found }) => found?.done === true, "the report shows the check");
    assert.deepEqual([first.title, first.active, first.old, first.combination], ["Variants: Variants.shader", true, false, null]);
    const [pass] = first.report!.passes;
    // Two keywords of their own allow four variants; a build has the one of the material and the one without.
    assert.deepEqual([pass.stages, pass.observed, pass.combinations.length], [[{ stage: "fragment", declared: "4", estimate: "2" }], 1, 4]);
    // The problem leads back to its combination in the same tab.
    await vscode.window.showTextDocument(document);
    const [diagnostic] = vscode.languages.getDiagnostics(document.uri);
    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>("vscode.executeCodeActionProvider", document.uri, diagnostic.range);
    const back = actions.find(({ title }) => title === "Show these keywords in the variant report")?.command;
    assert.ok(back);
    await vscode.commands.executeCommand(back.command, ...back.arguments ?? []);
    const again = await report(({ active, combination }) => active && combination === "_A _B", "the combination of the problem is chosen");
    assert.equal(again.report!.id, first.report!.id);
    assert.match(again.html, /aria-current="true"[^>]*><code>\+_A \+_B<[^]*Assets\/Variants\/Both\.mat[^]*MissingInBoth/);
    // The tab took the place of the editor.
    const source = await vscode.window.showTextDocument(document);

    const call = document.positionAt(document.getText().indexOf("MissingInBoth"));
    await source.edit((edit) => edit.replace(new vscode.Range(call, call.translate(0, "MissingInBoth".length)), "abs"));
    await waitFor(messages, (found) => found.length === 0, "the edit takes the result away");
    const old = await report((tab) => tab.old, "the report says that it is an earlier one");
    assert.equal(old.report!.id, first.report!.id);
    assert.ok(await document.save());
    await node("shader:variants", "No further problems found");
    assert.deepEqual(await messages(), []);
    // The tab keeps what it showed until it is opened for the file again.
    assert.equal((await reports())[0].report!.id, first.report!.id);
    const lenses = await vscode.commands.executeCommand<vscode.CodeLens[]>("vscode.executeCodeLensProvider", document.uri);
    const lens = lenses.map(({ command }) => command).find((command) => command?.title === "Variant report");
    assert.ok(lens);
    await vscode.commands.executeCommand(lens.command, ...lens.arguments ?? []);
    const latest = await report((tab) => !tab.old, "the pass opens the last result");
    assert.notEqual(latest.report!.id, first.report!.id);
    assert.ok(latest.report!.passes[0].combinations.every(({ problems }) => !problems.length));
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.workspace.fs.delete(projectFile("Assets", "Variants"), { recursive: true });
  }
});
