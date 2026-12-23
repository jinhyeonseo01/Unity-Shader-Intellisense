// The dashboard's page of Unity's shaders that are read most, by topic: those
// that the project has, in the versions it uses. The list is the web version's.
import { l10n, Uri } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { SHADER_FILES_REQUEST, startTopics, type ShaderFileList, type StartTopicKind, type UnityProject } from "@clerin/shader-language-server/protocol";
import { fileName } from "./labels";
import { openFile } from "./open-file";
import { escapeHtml as h } from "./page";

const OPEN = "openShader";

export const MAIN_SHADERS_STYLE = `
.topics { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); align-items: start; gap: 14px; margin-top: 20px; }
.topics section { box-sizing: border-box; min-width: 0; height: 100%; padding: 12px 14px; border: 1px solid var(--line); border-radius: 3px; }
.topics h2 { margin: 0; }
.topics p { margin: 3px 0 8px; color: var(--dim); }
main .topics button { display: flex; align-items: baseline; gap: 8px; width: 100%; padding: 3px 0; text-align: left; }
.topics button span { flex: none; }
.topics button small { min-width: 0; overflow: hidden; color: var(--dim); text-overflow: ellipsis; white-space: nowrap; }
`;

function topicText(kind: StartTopicKind): [title: string, about: string] {
  switch (kind) {
    case "surface": return [l10n.t("Surface shaders"), l10n.t("The shaders materials use, and their forward pass. Follow the includes from here to see the whole structure.")];
    case "lighting": return [l10n.t("Lighting and BRDF"), l10n.t("Main and additional lights, the PBR BRDF, and indirect light (GI).")];
    case "shadows": return [l10n.t("Shadows"), l10n.t("Shadow map sampling, cascades, and the shadow caster pass.")];
    case "foundations": return [l10n.t("Transforms and built-in inputs"), l10n.t("Space transforms such as TransformObjectToHClip, and camera and object constants (unity_ObjectToWorld and others).")];
    case "math": return [l10n.t("Math, color and textures"), l10n.t("Core library math helpers, color space conversion, normal packing, and texture sampling macros.")];
    case "screen": return [l10n.t("Depth, normals and screen textures"), l10n.t("Depth and normals prepasses, reading screen textures such as _CameraDepthTexture, SSAO, and fog.")];
    case "post": return [l10n.t("Post-processing"), l10n.t("The Uber pass (tonemapping, color grading), bloom, TAA, depth of field, and blit.")];
    case "deferred": return [l10n.t("Deferred (GBuffer)"), l10n.t("Writing and reading surface data in the GBuffer for deferred rendering.")];
    case "special": return [l10n.t("Particles, terrain and 2D"), l10n.t("Shaders for particles, terrain, and lit 2D sprites.")];
    case "compute": return [l10n.t("Compute"), l10n.t("Compute shaders such as the depth and color pyramids and the STP upscaler.")];
    case "legacy": return [l10n.t("Legacy Built-in (.cginc)"), l10n.t("CG includes of the Built-in pipeline, handy for comparison when porting old shaders.")];
  }
}

/** Where a file is: "URP · ShaderLibrary". */
function placeOf(id: string): string {
  const [, core, folder] = /^(?:<BUILTIN>|Packages\/com\.unity\.render-pipelines\.(?:universal|(core)))\/(?:(.*)\/)?/.exec(id)!;
  return [id.startsWith("<") ? "CGIncludes" : core ? "Core" : "URP", folder].filter(Boolean).join(" · ");
}

export class MainShaders {
  private readonly client: LanguageClient;
  private readonly draw: () => void;
  /** Null until the server answered. */
  private lists: ShaderFileList[] | null = null;
  private seen = false;
  private old = true;
  private reading = false;

  constructor(client: LanguageClient, draw: () => void) {
    this.client = client;
    this.draw = draw;
  }

  /** The files are read only while the page is seen. */
  show(seen: boolean): void {
    this.seen = seen;
    void this.read();
  }

  /** The files or the projects changed. */
  changed(): void {
    this.old = true;
    void this.read();
  }

  /** Whether the message was for this page. */
  received(action: string, id: string, projectRoot: string | undefined): boolean {
    if (action !== OPEN) return false;
    const path = this.files(projectRoot)?.get(id);
    if (path) void openFile(Uri.file(path));
    return true;
  }

  html(project: UnityProject | null): string {
    const files = this.files(project?.root);
    const topics = files && startTopics(files);
    return `<main><h1>${h(l10n.t("Main Shaders"))}</h1><p>${h(l10n.t("Unity's shader files that are read most, by topic. They open in the version this project uses."))}</p>${
      !topics ? "" : topics.length ? `<div class="topics">${topics.map(({ kind, fileIds }) => {
        const [title, about] = topicText(kind);
        return `<section><h2>${h(title)}</h2><p>${h(about)}</p>${fileIds.map((id) =>
          `<button class="link" data-action="${OPEN}" data-key="${h(id)}" title="${h(id)}"><span>${h(fileName(id))}</span><small>${h(placeOf(id))}</small></button>`).join("")}</section>`;
      }).join("")}</div>` : `<p>${h(l10n.t("None of them was found here. The web version has all of them."))}</p>`}</main>`;
  }

  /** The paths of the project's shader files by id; null until they are known. */
  private files(projectRoot: string | undefined): Map<string, string> | null {
    if (!this.lists) return null;
    const roots = this.lists.find((list) => list.projectRoot === projectRoot)?.roots ?? [];
    return new Map(roots.flatMap(({ id, path, files }) => files.map((file) => [`${id}/${file}`, `${path}/${file}`] as const)));
  }

  private async read(): Promise<void> {
    if (!this.seen || !this.old || this.reading) return;
    this.reading = true;
    this.old = false;
    const lists = await this.client.sendRequest<ShaderFileList[]>(SHADER_FILES_REQUEST).catch(() => null);
    this.reading = false;
    if (!lists) {
      // The next time the page is drawn asks again: a server that starts has it drawn.
      this.old = true;
      return;
    }
    this.lists = lists;
    this.draw();
    // What changed while the answer was on its way.
    void this.read();
  }
}
