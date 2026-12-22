// The sidebar as the extension draws it, for the tests that use it.
import * as vscode from "vscode";
import type { MaterialSlot, PreviewChange } from "@clerin/shader-language-server/protocol";
import type { ContextTarget } from "../../src/context-view";
import type { KeywordTarget } from "../../src/keywords-view";
import type { Node } from "../../src/node-tree";
import type { ShownStatus } from "../../src/status-items";
import { activateExtension, projectFile, writeText } from "./extension";
import { waitFor } from "./harness";

type Form = { visible: boolean; html: string; description: string };
export type Sidebar = {
  context: Node<ContextTarget>[];
  keywords: { nodes: Node<KeywordTarget>[]; message: string; description: string };
  environment: Form;
  resources: Form & { requests: number };
};

export const sidebar = () => vscode.commands.executeCommand<Sidebar>("unityShader.sidebar");
export const statusItems = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");
export const changePreview = (change: PreviewChange) => vscode.commands.executeCommand<boolean>("unityShader.changePreview", change);

/** The node of that id, at any depth. */
export function nodeOf<T>(nodes: Node<T>[], id: string): Node<T> | undefined {
  return nodes.map((node) => (node.id === id ? node : nodeOf(node.children ?? [], id))).find(Boolean);
}

/** The keyword group with the option, as its line reads. */
export function groupOf({ keywords }: Sidebar, option: string): Node<KeywordTarget> | undefined {
  return keywords.nodes.flatMap(({ children }) => children ?? []).find(({ value }) => value?.options.includes(option));
}

/** What a group's line says of its value, and the line under it of the value without the preview. */
export const valuesOf = (group: Node<KeywordTarget> | undefined) => [group?.description, group?.children?.[0].label];

export const waitForSidebar = (accept: (shown: Sidebar) => boolean, what: string) => waitFor(sidebar, accept, what);

export const SHADER_ID = "Assets/Sidebar/Sidebar.shader";
export const sidebarFile = (name: string) => projectFile("Assets", "Sidebar", name);

const SHADER = `Shader "Test/Sidebar"
{
    Properties { [Toggle(_RIM)] _Rim("Rim", Float) = 1 }
    SubShader
    {
        Pass
        {
            Name "ForwardLit"
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma shader_feature_local _RIM
            #pragma shader_feature_local _ _DETAIL_A _DETAIL_B
            #include "Sidebar.hlsl"
            float4 vert(float4 positionOS : POSITION) : SV_POSITION { return positionOS; }
            half4 frag() : SV_Target { return Shade(); }
            ENDHLSL
        }
    }
}
`;
const HEADER = `half4 Shade()
{
#if defined(_RIM)
    return 1;
#elif defined(_DETAIL_B)
    return 0.5;
#else
    return 0;
#endif
}
`;
const MATERIAL_GUID = "6".repeat(32);
const SHADER_GUID = "5".repeat(32);
const MATERIAL = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!21 &2100000
Material:
  m_Name: Rock
  m_Shader: {fileID: 4800000, guid: ${SHADER_GUID}, type: 3}
  m_ValidKeywords:
  - _DETAIL_B
  m_InvalidKeywords: []
`;

/** Rock.mat, which turns _DETAIL_B on, as a material to show the shader with. */
export const ROCK: MaterialSlot = { kind: "project", guid: MATERIAL_GUID, fileId: "2100000", name: "Rock" };

/** Opens the shader these tests are about, with the cursor in its pass. */
export async function openShader(): Promise<vscode.TextEditor> {
  await activateExtension();
  await writeText(sidebarFile("Sidebar.hlsl"), HEADER);
  await writeText(sidebarFile("Sidebar.shader"), SHADER);
  await writeText(sidebarFile("Sidebar.shader.meta"), `guid: ${SHADER_GUID}\n`);
  await writeText(sidebarFile("Rock.mat"), MATERIAL);
  await writeText(sidebarFile("Rock.mat.meta"), `guid: ${MATERIAL_GUID}\n`);
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(sidebarFile("Sidebar.shader")));
  const line = SHADER.split("\n").findIndex((text) => text.includes("half4 frag"));
  editor.selection = new vscode.Selection(line, 0, line, 0);
  await waitForSidebar((shown) => groupOf(shown, "_RIM") !== undefined, "the sidebar shows the shader's keywords");
  return editor;
}
