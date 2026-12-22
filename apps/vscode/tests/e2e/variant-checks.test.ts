// A saved shader is checked under other keywords: an error only a material
// compiles is in the Problems panel with its keywords, the sidebar says how
// many combinations were checked, and a fix takes the error away.
import assert from "node:assert/strict";
import * as vscode from "vscode";
import { activateExtension, projectFile, writeText } from "./extension";
import { test, waitFor } from "./harness";
import { nodeOf, waitForSidebar } from "./sidebar";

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

test("a save finds an error of a material's keywords, and the fix takes it away", async () => {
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

    const call = document.positionAt(document.getText().indexOf("MissingInBoth"));
    await editor.edit((edit) => edit.replace(new vscode.Range(call, call.translate(0, "MissingInBoth".length)), "abs"));
    await waitFor(messages, (found) => found.length === 0, "the edit takes the result away");
    assert.ok(await document.save());
    await node("shader:variants", "No further problems found");
    assert.deepEqual(await messages(), []);
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    await vscode.workspace.fs.delete(projectFile("Assets", "Variants"), { recursive: true });
  }
});
