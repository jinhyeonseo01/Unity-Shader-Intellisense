// The sidebar's first view: the projects of the workspace with their indexes,
// then the shader being edited and what it is analyzed under. While another
// kind of file is edited it keeps the last shader, without its commands.
import { DiagnosticSeverity, l10n, languages, Uri, workspace, type Disposable } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  PROJECT_SHADER_MATERIALS_REQUEST, type IndexStatus, type ProjectShaderMaterials, type ProjectShaderMaterialsParams, type ShaderContext, type StandaloneFolder, type UnityProject, type VariantCount,
} from "@clerin/shader-language-server/protocol";
import { indexLabel } from "./index-status";
import {
  environmentValueText, fileName, materialName, materialOrigin, platformSource, projectName, projectWarnings, qualitySource, qualityText, versionsText,
} from "./labels";
import { NodeTree, type Node } from "./node-tree";
import { previewedShader } from "./preview";
import type { ContextModel } from "./shader-context";
import { SHOW_VARIANT_REPORT, variantLimit } from "./variant-report";

/** What a command run from the sidebar is about. */
export type ContextTarget = { projectRoot: string; shader?: string | null; uri?: string; environment?: { key: string; scope: "shader" | "project" } };
type ContextNode = Node<ContextTarget>;

const SOURCE = "unity-shader";
const urpVersion = (packages: UnityProject["packages"]) => packages?.find(({ name }) => name === "com.unity.render-pipelines.universal")?.version ?? null;

export class ContextView implements Disposable {
  private readonly tree: NodeTree<ContextTarget>;
  private readonly model: ContextModel;
  private readonly client: LanguageClient;
  private readonly subscriptions: Disposable[];
  // How many materials use the shader, by project, shader and index.
  private materials: { key: string; count: number | null } = { key: "", count: null };

  constructor(client: LanguageClient, model: ContextModel) {
    this.client = client;
    this.model = model;
    this.tree = new NodeTree("unityShader.context");
    this.subscriptions = [
      this.tree,
      model.onDidChange(() => this.refresh()),
      languages.onDidChangeDiagnostics(({ uris }) => {
        if (uris.some((uri) => uri.toString() === model.last?.uri)) this.refresh();
      }),
    ];
  }

  shown(): ContextNode[] {
    return this.tree.shown();
  }

  refresh(): void {
    const { projects, last, state } = this.model;
    if (last) this.countMaterials(last.context);
    // While the answer for another file is on its way the last one stays, unlocked.
    const live = state === "known" || state === "ask";
    this.tree.show([...(last ? [this.shaderNode(last.context, last.uri, live)] : []), ...(projects ?? []).map((project) => this.projectNode(project))]);
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  private projectNode(project: UnityProject): ContextNode {
    const { root, editorVersion, editorPath, packages, rendering } = project;
    if (project.standalone) return standaloneNode(project, project.standalone);
    const urp = urpVersion(packages);
    const warnings = projectWarnings(editorVersion, editorPath !== null, rendering.notice);
    return {
      id: `project:${root}`, label: projectName(root), icon: warnings.length ? "warning" : "folder-library", context: "project",
      description: [editorVersion && `Unity ${editorVersion}`, urp && `URP ${urp}`, packages && l10n.t("{0} packages", packages.length)].filter(Boolean).join(" · "),
      tooltip: [root, editorPath, ...warnings].filter(Boolean).join("\n"),
      value: { projectRoot: root },
      children: [
        ...warnings.map((text, at): ContextNode => ({
          id: `project:${root}:warning${at}`, label: text, icon: "warning",
          ...(text.includes("unityShader.editorPath") ? { command: "workbench.action.openSettings", arguments: ["unityShader.editorPath"] } : {}),
        })),
        this.indexNode(project, this.model.indexes.get(root)),
      ],
    };
  }

  private indexNode({ root, indexEnabled }: UnityProject, status: IndexStatus | undefined): ContextNode {
    const node = { id: `project:${root}:index`, value: { projectRoot: root } };
    if (indexEnabled === false || status?.state === "off") {
      return { ...node, label: l10n.t("Shader index off"), icon: "circle-slash", tooltip: l10n.t("Open the setting unityShader.index.enabled"),
        command: "workbench.action.openSettings", arguments: ["unityShader.index.enabled"] };
    }
    if (!status) return { ...node, label: l10n.t("Indexing shaders"), icon: "sync~spin" };
    const { state, done, total, error } = status;
    const icon = state === "ready" ? "check" : state === "failed" ? "warning" : "sync~spin";
    const count = state === "ready" && total !== null ? l10n.t("{0} files", total) : state === "failed" ? error : undefined;
    return {
      ...node, label: indexLabel(status), icon, ...(count ? { description: count } : {}), context: state === "failed" ? "indexFailed" : "index",
      tooltip: state === "failed" ? [indexLabel(status), error, total === null ? null : `${done}/${total}`].filter(Boolean).join("\n") : l10n.t("Show what the index and the server use"),
      command: state === "failed" ? "unityShader.retryIndex" : "unityShader.resources.focus", ...(state === "failed" ? {} : { arguments: [] }),
    };
  }

  private shaderNode(context: ShaderContext, uri: string, live: boolean): ContextNode {
    const { shader, pass, host, platform, changes, material, project: { root } } = context;
    const owner = previewedShader(context);
    const value: ContextTarget = { projectRoot: root, shader: owner, uri };
    const id = "shader";
    // What cannot be changed now has no command, and says so in the shader's own line.
    const change = (command: string) => (live ? { command } : {});
    const environmentNode = (key: string): ContextNode[] => context.environment.filter((item) => item.key === key).map((item) => ({
      id: `${id}:${key}:value`, label: `${environmentValueText(item.base)} → ${environmentValueText(item.applied)}`,
      description: item.scope === "shader" ? l10n.t("this shader") : l10n.t("whole project"), icon: "eye",
      value: { ...value, environment: { key, scope: item.scope } }, ...(live ? { context: "previewed" } : {}),
    }));
    const children: ContextNode[] = [
      ...(host !== null || shader === null || context.file.toLowerCase().endsWith(".shader") ? [{
        id: `${id}:pass`, label: shader === null ? l10n.t("No host shader") : pass ?? l10n.t("No pass"), icon: "symbol-event",
        description: host === null ? l10n.t("Pass at the cursor") : host === "chosen" ? l10n.t("Pass, chosen") : host === "auto" ? l10n.t("Pass, picked automatically")
          : l10n.t("Pass, picked automatically: the chosen one no longer includes this file"),
        // A program without passes hosts the header as a whole.
        value, ...(shader !== null && owner === null ? {} : change("unityShader.pickPass")),
      }] : []),
      { id: `${id}:platform`, label: platform.id, icon: "device-desktop", description: l10n.t("Platform, {0}", platformSource(context)), value,
        children: environmentNode("platform"), ...change("unityShader.pickPlatform") },
      { id: `${id}:quality`, label: qualityText(context), icon: "layers", description: l10n.t("Quality level, {0}", qualitySource(context)), value,
        children: environmentNode("quality"), ...(context.rendering.quality === null ? {} : change("unityShader.pickQuality")) },
      ...(material ? [{
        id: `${id}:material`, label: materialName(material), icon: material.status === "resolved" ? "circle-filled" : "question",
        description: [l10n.t("Material"), materialOrigin(material)].filter(Boolean).join(", "),
        tooltip: [materialName(material), materialOrigin(material), ...material.keywords, this.materials.count ? l10n.t("{0} materials use this shader", this.materials.count) : null].filter(Boolean).join("\n"),
        value, ...change("unityShader.pickMaterial"),
        children: this.materials.count && material.slot.kind !== "project" ? [{
          id: `${id}:materials`, label: l10n.t("{0} materials use this shader", this.materials.count), icon: "references", value, ...change("unityShader.pickMaterial"),
        }] : [],
      }] : []),
      ...(changes > 0 ? [{
        id: `${id}:preview`, label: l10n.t("Preview {0}", changes), icon: "eye", description: l10n.t("changes over the project's values"), value,
        ...change("unityShader.resetPreview"), ...(live ? { context: "preview" } : {}),
      }] : []),
      this.problemsNode(context, uri),
      ...this.variantNode(context, uri),
    ];
    const label = shader === null || shader === context.file ? fileName(context.file) : `${fileName(context.file)} ← ${fileName(shader)}`;
    return {
      id, label, icon: live ? "file-code" : "lock", value,
      description: live ? projectName(root) : l10n.t("last shader, locked while another file is edited"),
      tooltip: [context.file, shader !== null && shader !== context.file && l10n.t("Shader: {0} (the shader that includes this file)", shader), root].filter(Boolean).join("\n"),
      children,
    };
  }

  /** The analyzer's problems in the pass, only once they are those of the current text. */
  private problemsNode({ passLines }: ShaderContext, uri: string): ContextNode {
    const node = { id: "shader:problems", command: "workbench.actions.view.problems", arguments: [] };
    if (!this.model.checked(uri)) return { ...node, label: l10n.t("Checking for problems"), icon: "sync~spin" };
    const found = languages.getDiagnostics(Uri.parse(uri)).filter(({ source, range, severity }) => source === SOURCE && severity <= DiagnosticSeverity.Information
      && (!passLines || (range.start.line >= passLines[0] && range.start.line <= passLines[1])));
    const count = (severity: DiagnosticSeverity) => found.filter((diagnostic) => diagnostic.severity === severity).length;
    const errors = count(DiagnosticSeverity.Error);
    const warnings = count(DiagnosticSeverity.Warning);
    if (!found.length) return { ...node, label: l10n.t("No problems found"), icon: "pass", description: l10n.t("with these keywords") };
    return {
      ...node, label: l10n.t("Errors {0}, warnings {1}, notes {2}", errors, warnings, found.length - errors - warnings),
      icon: errors ? "error" : warnings ? "warning" : "info", description: l10n.t("with these keywords"),
      color: errors ? "list.errorForeground" : warnings ? "list.warningForeground" : undefined,
    };
  }

  /** How far the last save was checked under other keywords. */
  private variantNode({ project: { standalone } }: ShaderContext, uri: string): ContextNode[] {
    // It takes the index, which a folder outside a project has not.
    if (standalone) return [];
    if (workspace.getConfiguration("unityShader", Uri.parse(uri)).get("diagnostics.variants") === "off") return [];
    const { state = "cleared", platform = null, count = null, problems = 0 } = this.model.variantChecks.get(uri) ?? {};
    const node = { id: "shader:variants", command: SHOW_VARIANT_REPORT, arguments: [uri], tooltip: variantTooltip(count, platform) };
    if (state === "index") return [{ ...node, label: l10n.t("Waiting for the index to check keyword combinations"), icon: "sync~spin" }];
    if (state === "checking") {
      return [{ ...node, label: l10n.t("Checking keyword combinations"), icon: "sync~spin", description: count ? l10n.t("{0} checked", count.checked) : undefined }];
    }
    if (state === "noIndex") return [{ ...node, label: l10n.t("No shader index to check keyword combinations with"), icon: "circle-slash" }];
    if (state !== "done" || !count) {
      return [{ ...node, label: l10n.t("Keyword combinations not checked"), icon: "circle-outline", description: l10n.t("checked when the file is saved") }];
    }
    const { checked, total, limit } = count;
    const description = limit ? [l10n.t("{0} of {1} checked", checked, total), variantLimit(limit)].join(", ") : l10n.t("in {0} keyword combinations", checked);
    if (problems) {
      return [{ ...node, label: l10n.t("Further problems: {0}", problems), icon: "warning", color: "list.warningForeground", description }];
    }
    return [{ ...node, label: l10n.t("No further problems found"), icon: "pass", description }];
  }

  private countMaterials(context: ShaderContext): void {
    const shader = previewedShader(context);
    const index = this.model.indexes.get(context.project.root);
    const key = shader === null || index?.state !== "ready" ? "" : `${context.project.root}|${shader}|${this.model.indexRuns}`;
    if (key === this.materials.key) return;
    this.materials = { key, count: null };
    if (!key) return;
    const params: ProjectShaderMaterialsParams = { projectRoot: context.project.root, shader: shader! };
    this.client.sendRequest<ProjectShaderMaterials | null>(PROJECT_SHADER_MATERIALS_REQUEST, params).then((answer) => {
      if (this.materials.key !== key) return;
      // Without an answer the next change asks again.
      this.materials = answer ? { key, count: answer.materials.length } : { key: "", count: null };
      if (answer?.materials.length) this.refresh();
    }, () => undefined);
  }
}

/** A folder outside a Unity project: the version its packages are from, and what it goes without. */
function standaloneNode({ root, editorVersion, editorPath, packages }: UnityProject, { unityVersion }: StandaloneFolder): ContextNode {
  const id = `project:${root}`;
  const value = { projectRoot: root };
  const project = { root, editorVersion, editorFound: editorPath !== null, urpVersion: urpVersion(packages), standalone: true };
  const missing = projectWarnings(editorVersion, project.editorFound, null, true);
  const choice = unityVersion === "auto" ? l10n.t("the newest one installed") : unityVersion === "none" || editorPath ? l10n.t("chosen") : l10n.t("chosen, not installed");
  return {
    id, label: projectName(root), icon: missing.length ? "warning" : "folder", context: "folder", description: l10n.t("folder outside a Unity project"),
    tooltip: [root, editorPath, ...missing].filter(Boolean).join("\n"), value,
    children: [
      { id: `${id}:version`, label: versionsText(project), icon: "versions", description: unityVersion === "auto" && !editorPath ? l10n.t("no supported Unity editor found") : choice,
        tooltip: l10n.t("Choose Unity version"), command: "unityShader.pickUnityVersion", value },
      ...missing.map((text): ContextNode => ({ id: `${id}:warning0`, label: text, icon: "warning" })),
      { id: `${id}:limits`, label: l10n.t("No index and no materials"), icon: "info",
        description: l10n.t("names come from the open files and what they include"), tooltip: l10n.t("Open the folder of a Unity project to search all of its files and use its settings and materials.") },
    ],
  };
}

function variantTooltip(count: VariantCount | null, platform: string | null): string | undefined {
  if (!count) return undefined;
  const { checked, total, passes, totalPasses, limit, materials } = count;
  return [
    [l10n.t("{0} of {1} checked", checked, total), limit && variantLimit(limit)].filter(Boolean).join(", "),
    l10n.t("Passes: {0} of {1}", passes, totalPasses),
    platform && l10n.t("Platform: {0}", platform),
    l10n.t("Materials: {0}", materials.known),
    materials.unknown && l10n.t("Materials whose keywords are not known: {0}", materials.unknown),
    !materials.complete && l10n.t("Some assets could not be read, so materials can be missing"),
    l10n.t("Checked: what is shown, the materials, a new material and that with one keyword changed. Other combinations can have problems."),
    l10n.t("The report lists the checked combinations"),
  ].filter(Boolean).join("\n");
}
