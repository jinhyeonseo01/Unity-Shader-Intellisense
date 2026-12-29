// "New Shader": a kind of shader, then its place and name. It writes only
// files that are not there yet, and nothing when it is left before the end.
import path from "node:path";
import { commands, FileType, l10n, Uri, QuickPickItemKind, window, workspace, WorkspaceEdit, type QuickPickItem } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { SHADER_TEMPLATES, TEMPLATE_FILES_REQUEST, type ShaderTemplateId, type TemplateFile, type TemplateFilesParams, type UnityProject } from "@clerin/shader-language-server/protocol";
import { urpVersion } from "./labels";
import type { ContextModel } from "./shader-context";

export const NEW_SHADER = "unityShader.newShader";
type Template = (typeof SHADER_TEMPLATES)[number];
/** One without a template is the heading of a group. */
type TemplateItem = QuickPickItem & { template?: Template };

/** The names are Unity's own. `stem`: what a new file is called. */
function templateText(id: ShaderTemplateId): { label: string; detail: string; description?: string; stem?: string } {
  const split = l10n.t("the same shader with a file for each pass, as URP has it");
  switch (id) {
    case "shader-urp-unlit": return { label: "Unlit", detail: l10n.t("texture and color without lighting") };
    case "shader-urp-lit": return { label: "Lit", detail: l10n.t("physically based lighting with normal map, shadows and global illumination") };
    case "shader-urp-simplelit": return { label: "Simple Lit", detail: l10n.t("Blinn-Phong lighting, cheaper than Lit") };
    case "shader-urp-fullscreen-blit": return { label: "Fullscreen", detail: l10n.t("a post effect over the whole screen") };
    case "shader-urp-ugui-image": return { label: "UI Image", detail: l10n.t("a uGUI image with masks and clipping") };
    case "shader-urp-particles-unlit": return { label: "Particles Unlit", detail: l10n.t("vertex color, blend modes, fog and soft particles") };
    case "shader-urp-unlit-split": return { label: "Unlit", description: ".shader + .hlsl", detail: split };
    case "shader-urp-lit-split": return { label: "Lit", description: ".shader + .hlsl", detail: split };
    case "shader-builtin-unlit": return { label: "Unlit", detail: l10n.t("texture and color without lighting") };
    case "shader-builtin-diffuse": return { label: "Diffuse", detail: l10n.t("a pass for each light, ambient light and shadows") };
    case "shader-builtin-image-effect": return { label: "Image Effect", detail: l10n.t("a post effect over the whole screen") };
    case "raytrace-camera-rays": return { label: "Ray Tracing Shader", detail: l10n.t("a ray for each pixel of the camera, and what one that hits nothing sees"), stem: "NewRayTracing" };
    case "shader-ray-hit": return { label: "Ray Hit", detail: l10n.t("a material with a closest hit shader for those rays") };
    case "urtshader-ray-query": return { label: "Unified Ray Tracing", detail: l10n.t("rays on ray tracing hardware, or in a compute shader without it") };
    case "compute-rwtexture-kernel": return { label: "Compute Shader", detail: l10n.t("a kernel that writes a texture"), stem: "NewCompute" };
    case "hlsl-shadergraph-custom-function": return { label: "Shader Graph Custom Function", detail: l10n.t("a function for the Custom Function node"), stem: "NewCustomFunction" };
    case "hlsl-urp-include": return { label: "HLSL Include", detail: l10n.t("functions to include in shaders of URP") };
    case "cginc-legacy-include": return { label: "CG Include", detail: l10n.t("functions to include in shaders of the Built-in pipeline") };
  }
}

function templateItem(template: Template): TemplateItem {
  const { label, detail, description } = templateText(template.id);
  return { template, label, description: description ?? `.${template.extension}`, detail };
}

const groupName = (group: Template["group"]) => ({ urp: "URP", builtin: l10n.t("Built-in pipeline (CG)"), rayTracing: l10n.t("Ray tracing"), other: l10n.t("Compute and include files") })[group];

/** All the templates, first those of the pipeline the project has. */
function templateItems(urp: boolean): TemplateItem[] {
  const groups: Template["group"][] = [...(urp ? ["urp", "builtin"] as const : ["builtin", "urp"] as const), "rayTracing", "other"];
  return groups.flatMap((group) => [{ label: groupName(group), kind: QuickPickItemKind.Separator }, ...SHADER_TEMPLATES.filter((template) => template.group === group).map(templateItem)]);
}

const isThere = (uri: Uri) => workspace.fs.stat(uri).then(() => true, () => false);

/** The path below the root with `/`, or null when it is not there. */
function below(root: string, uri: Uri): string | null {
  const relative = path.relative(root, uri.fsPath);
  return relative.startsWith("..") || path.isAbsolute(relative) ? null : relative.replaceAll("\\", "/");
}

export class NewShader {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;

  constructor(client: LanguageClient, model: ContextModel) {
    this.client = client;
    this.model = model;
  }

  /** `near`: a folder or a file from the explorer. The menu of new files hands over other things. */
  async create(near?: unknown, template?: ShaderTemplateId): Promise<void> {
    const place = await this.place(near instanceof Uri ? near : undefined);
    if (!place) {
      const open = l10n.t("Open Folder");
      const answer = await window.showInformationMessage(l10n.t("Open the folder of a Unity project, or any folder with shader files, to analyze its shaders."), open);
      if (answer === open) await commands.executeCommand("workbench.action.files.openFolder");
      return;
    }
    const { root, folder, unity, urp } = place;
    const title = l10n.t("New Shader");
    const picked = template ? templateItem(SHADER_TEMPLATES.find(({ id }) => id === template)!)
      : await window.showQuickPick(templateItems(urp), { title, matchOnDescription: true, matchOnDetail: true });
    if (!picked?.template) return;
    const { id, extension: type } = picked.template;
    const extension = `.${type}`;
    const at = (name: string) => Uri.joinPath(Uri.file(root), folder, name);
    const stem = templateText(id).stem ?? `New${picked.label.replaceAll(" ", "")}`;
    let name = stem;
    for (let count = 1; await isThere(at(name + extension)); count++) name = `${stem}${count}`;
    const value = path.posix.join(folder, name + extension);
    const typed = await window.showInputBox({
      title: `${title} · ${picked.label}`, value, valueSelection: [value.length - extension.length - name.length, value.length - extension.length],
      prompt: l10n.t("Path in {0}", path.basename(root)), ignoreFocusOut: true,
      validateInput: (text) => this.problem(root, unity, id, extension, text),
    });
    if (typed === undefined) return;
    const [shader, ...headers] = await this.files(root, id, typed);
    const edit = new WorkspaceEdit();
    // One that came to be there meanwhile stays, and then none is made.
    for (const { uri, source } of [...headers, shader]) edit.createFile(uri, { overwrite: false, contents: new TextEncoder().encode(source) });
    if (!await workspace.applyEdit(edit)) return void window.showErrorMessage(l10n.t("{0} could not be created.", typed));
    await window.showTextDocument(shader.uri);
  }

  /** Where it goes unless another place is typed: the folder that was chosen, or that of the file being edited. */
  private async place(near: Uri | undefined): Promise<{ root: string; folder: string; unity: boolean; urp: boolean } | null> {
    const around = near ?? window.activeTextEditor?.document.uri;
    const projects = (this.model.projects ?? []).filter(({ unopened }) => !unopened);
    // Of nested projects, the inner one.
    const inner = around?.scheme === "file" ? projects.filter(({ root }) => below(root, around) !== null).sort((a, b) => b.root.length - a.root.length)[0] : undefined;
    const project: UnityProject | null = inner ?? projects.find(({ root }) => root === this.model.projectOr(null)?.root) ?? projects[0] ?? null;
    const root = project?.root ?? workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (root === undefined) return null;
    const unity = project !== null && !project.standalone;
    const isFolder = around?.scheme === "file" && await workspace.fs.stat(around).then(({ type }) => (type & FileType.Directory) !== 0, () => false);
    const folder = around?.scheme === "file" ? below(root, isFolder ? around : Uri.joinPath(around, "..")) : null;
    return { root, unity, urp: !unity || urpVersion(project.packages) !== null, folder: folder !== null && (!unity || inProject(folder)) ? folder : unity ? "Assets" : "" };
  }

  private async files(root: string, template: ShaderTemplateId, typed: string): Promise<{ uri: Uri; source: string }[]> {
    const target = Uri.joinPath(Uri.file(root), typed.trim());
    const files = await this.client.sendRequest<TemplateFile[]>(TEMPLATE_FILES_REQUEST, { template, fileName: path.posix.basename(target.path) } satisfies TemplateFilesParams);
    return files.map(({ fileName, source }) => ({ uri: Uri.joinPath(target, "..", fileName), source }));
  }

  /** What is wrong with the path that is typed; undefined when nothing is. */
  private async problem(root: string, unity: boolean, template: ShaderTemplateId, extension: string, typed: string): Promise<string | undefined> {
    const name = path.posix.basename(typed.trim().replaceAll("\\", "/"));
    if (!name.toLowerCase().endsWith(extension) || name.length === extension.length || /[<>:"|?*]/.test(typed)) return l10n.t("A file name that ends in {0} is needed.", extension);
    const inside = below(root, Uri.joinPath(Uri.file(root), typed.trim()));
    if (inside === null || (unity && !inProject(inside))) return l10n.t("Choose a place in {0}.", unity ? "Assets, Packages" : path.basename(root));
    for (const { uri } of await this.files(root, template, typed)) {
      if (await isThere(uri)) return l10n.t("{0} is already there.", below(root, uri) ?? "");
    }
    return undefined;
  }
}

// Unity imports nothing outside these two.
const inProject = (file: string) => /^(Assets|Packages)(\/|$)/i.test(file);
