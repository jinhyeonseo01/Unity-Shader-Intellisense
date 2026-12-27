// The sidebar as the extension draws it, for the tests that use it.
import * as vscode from "vscode";
import type { MaterialSlot, PreviewChange } from "@clerin/shader-language-server/protocol";
import type { DashboardView } from "../../src/dashboard-view";
import type { FilesView, ShownNode } from "../../src/files-view";
import type { IncludesView } from "../../src/includes-view";
import type { PageMessage } from "../../src/page";
import type { ShownStatus } from "../../src/status-items";
import { activateExtension, projectFile, writeText } from "./extension";
import { waitFor } from "./harness";

/** `place`: the ID of the view that is seen. */
type Shown = { place: string | null; html: string };
export type Sidebar = { dashboard: ReturnType<DashboardView["shown"]>; files: ReturnType<FilesView["shown"]>; shader: Shown; includes: ReturnType<IncludesView["shown"]> };

/** What the sidebar shows, after what a control of its shader view sends if one is given. */
export const sidebar = (message?: PageMessage) => vscode.commands.executeCommand<Sidebar>("unityShader.sidebar", message);
/** Sets a control to a value, as the page does. */
export const setValue = (key: string, value: string | boolean) => sidebar({ type: "set", key, value });
export const press = (action: string, key = "") => sidebar({ type: "action", action, key });
/** Chooses the nth entry of the open list, counted from the one it starts at. */
export async function choose(downFromCurrent: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 400));
  for (let step = 0; step < downFromCurrent; step++) await vscode.commands.executeCommand("workbench.action.quickOpenSelectNext");
  await vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
}
export const statusItems = () => vscode.commands.executeCommand<ShownStatus>("unityShader.statusItems");
export const changePreview = (change: PreviewChange) => vscode.commands.executeCommand<boolean>("unityShader.changePreview", change);

const plain = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).trim();
const text = (html: string, pattern: RegExp) => plain(pattern.exec(html)?.[1] ?? "");

/** The value of the control in a piece of the page. */
function valueOf(html: string): string {
  if (html.includes('role="switch"')) return / checked/.test(html) ? "On" : "Off";
  return text(html, /<option[^>]* selected>([^<]*)/) || text(html, /<input[^>]* checked[^>]*>([^]*?)<\/(?:span|label)>/);
}

/** The line of the keywords with the option. `about`: the line under its name. */
export function rowOf({ shader: { html } }: Sidebar, option: string) {
  const row = html.split(/<div class="(?=kw)|<div data-section|<p class="note" data-none/).find((part) => /^kw[^>]* data-names="([^"]*)"/.exec(part)?.[1].split(" ").includes(option));
  return row === undefined ? undefined : {
    label: text(row, /class="name"[^>]*>([^]*?)<\/(?:button|span)>/), value: valueOf(row), about: text(row, /<small>([^]*?)<\/small>/),
    changed: /^[^"]*\bchanged\b/.test(row), locked: / disabled/.test(row),
  };
}

/** What a line of the form says: its value, and the value it is previewed instead of. */
export function fieldOf({ shader: { html } }: Sidebar, key: string) {
  const row = html.split(/<div class="row(?: changed)?" /).slice(1).find((part) => part.includes(`id="value-${key}"`));
  return row === undefined ? undefined : { value: valueOf(row), change: text(row, /class="change"><span>([^<]*)/) };
}

/** A line about the shader's state, by what it opens. */
export function statusOf({ shader: { html } }: Sidebar, action: string) {
  const [, kind, tooltip, label, description] = new RegExp(`class="link state (\\w*)" data-action="${action}" title="([^"]*)">.*?<span>([^<]*)(?:<small>([^<]*))?`).exec(html) ?? [];
  return label === undefined ? undefined : { kind, tooltip: plain(tooltip), label: plain(label), description: plain(description ?? "").replace(/^· /, "") };
}

export const fileOf = ({ shader: { html } }: Sidebar) => text(html, /<strong[^>]*>([^<]*)/);
export const passOf = ({ shader: { html } }: Sidebar) => text(html, /data-action="pickPass"[^>]*>([^]*?)<\/button>/);
export const lockedOf = ({ shader: { html } }: Sidebar) => html.includes("last shader, locked");
/** What a tab says under its name. */
export const tabOf = ({ shader: { html } }: Sidebar, tab: string) => text(html, new RegExp(`id="tab-${tab}"[^>]*>[^<]*<small[^>]*>([^<]*)`));
/** The part about a project or folder. */
export const projectOf = ({ shader: { html } }: Sidebar, root: string) =>
  html.split('<div class="project"').slice(1).map((part) => plain(`<${part}`)).find((part) => part.startsWith(root.split(/[\\/]/).pop()!)) ?? "";

export const waitForSidebar = (accept: (shown: Sidebar) => boolean, what: string) => waitFor(sidebar, accept, what);
export const openSidebar = () => vscode.commands.executeCommand("unityShader.shader.focus");
export const openFiles = () => vscode.commands.executeCommand("unityShader.files.focus");

/** What the file tree has below the labels on the way to a node; undefined without that node. */
export const childrenOf = ({ files }: Sidebar, ...at: string[]): ShownNode[] | undefined =>
  at.reduce<ShownNode[] | undefined>((nodes, name) => nodes?.find(({ label }) => label === name)?.children, files.nodes);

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
  await openSidebar();
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(sidebarFile("Sidebar.shader")));
  const line = SHADER.split("\n").findIndex((text) => text.includes("half4 frag"));
  editor.selection = new vscode.Selection(line, 0, line, 0);
  await waitForSidebar((shown) => rowOf(shown, "_RIM") !== undefined && !lockedOf(shown), "the sidebar shows the shader's keywords");
  return editor;
}
