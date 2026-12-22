// The commands that change what is previewed. The palette runs them on the
// active shader, the sidebar on the node that was used; both send the same
// changes. A picker that is dismissed changes nothing.
import { randomUUID } from "node:crypto";
import {
  commands, ConfigurationTarget, InputBoxValidationSeverity, l10n, QuickPickItemKind, Range, ThemeIcon, Uri, window, workspace, type Disposable, type QuickInputButton, type QuickPickItem,
} from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  keywordsOf, ENVIRONMENT_REQUEST, HOST_CHOICES_REQUEST, PROJECT_INDEX_REQUEST, PROJECT_SHADER_MATERIALS_REQUEST,
  type EnvironmentForm, type EnvironmentParams, type EnvironmentValue, type HostChoices, type HostChoicesParams, type KeywordGroupContext, type KeywordSelection, type MaterialSlot,
  type ProjectIndexParams, type ProjectShaderMaterials, type ProjectShaderMaterialsParams, type ShaderContext,
} from "@clerin/shader-language-server/protocol";
import type { ContextTarget } from "./context-view";
import { canBeOff, valueChange, type KeywordsView, type KeywordTarget } from "./keywords-view";
import { fileName, keywordSource, keywordText, keywordValueText, presetName, projectName } from "./labels";
import type { Node } from "./node-tree";
import { environmentChange, environmentScope, previewedShader, type Preview, type SavedPreset } from "./preview";
import type { ContextModel } from "./shader-context";

type Choice<T> = QuickPickItem & { value?: T };

const separator = (label: string) => ({ label, kind: QuickPickItemKind.Separator });

/** One choice of a list with the current one selected; undefined when it is dismissed. */
function pick<T>(items: Choice<T>[], placeholder: string, current: (value: T) => boolean = () => false,
  onButton?: (value: T) => Promise<Choice<T>[]>,
): Promise<T | undefined> {
  const list = window.createQuickPick<Choice<T>>();
  list.placeholder = placeholder;
  list.matchOnDescription = true;
  list.matchOnDetail = true;
  list.items = items;
  // Left alone without a current one: an empty selection would make Enter do nothing.
  const selected = items.find(({ value }) => value !== undefined && current(value));
  if (selected) list.activeItems = [selected];
  return new Promise((resolve) => {
    list.onDidAccept(() => {
      resolve(list.selectedItems[0]?.value);
      list.hide();
    });
    list.onDidTriggerItemButton(async ({ item }) => {
      if (item.value !== undefined && onButton) list.items = await onButton(item.value);
    });
    list.onDidHide(() => {
      resolve(undefined);
      list.dispose();
    });
    list.show();
  });
}

export class PreviewCommands implements Disposable {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly preview: Preview;
  private readonly registrations: Disposable[];

  constructor(client: LanguageClient, model: ContextModel, preview: Preview, keywords: KeywordsView) {
    this.client = client;
    this.model = model;
    this.preview = preview;
    const register = <T>(name: string, run: (value: T | undefined) => unknown) =>
      commands.registerCommand(`unityShader.${name}`, (node?: Node<T>) => run(node?.value));
    this.registrations = [
      register<ContextTarget>("pickPass", () => this.pickPass()),
      register<ContextTarget>("pickPlatform", () => this.pickEnvironment("platform")),
      register<ContextTarget>("pickQuality", () => this.pickEnvironment("quality")),
      register<ContextTarget>("pickMaterial", () => this.pickMaterial()),
      register<{ name?: string }>("savePreset", (given) => this.savePreset(given?.name)),
      register<ContextTarget>("resetPreview", () => this.reset()),
      register<KeywordTarget>("pickKeyword", (target) => this.pickKeyword(target)),
      register<KeywordTarget | ContextTarget>("revertValue", (target) => target && this.revert(target)),
      register<KeywordTarget>("openDeclaration", (target) => this.openDeclaration(target)),
      register<ContextTarget>("pickUnityVersion", (target) => this.pickUnityVersion(target?.projectRoot)),
      register<ContextTarget>("retryIndex", (target) => this.retryIndex(target)),
      register("showChangedKeywords", () => keywords.showChangedOnly(true)),
      register("showAllKeywords", () => keywords.showChangedOnly(false)),
    ];
  }

  dispose(): void {
    this.registrations.forEach((registration) => registration.dispose());
  }

  /** The active shader file's context; says so when there is none. */
  private active(): ShaderContext | null {
    const { active } = this.model;
    if (!active) void window.showInformationMessage(l10n.t("Open a shader file of a Unity project first."));
    return active;
  }

  /** The same for what only a .shader has: a material and keywords. */
  private activeShader(): { context: ShaderContext; shader: string } | null {
    const context = this.active();
    const shader = context && previewedShader(context);
    if (context && shader === null) void window.showInformationMessage(l10n.t("No .shader hosts this file, so it has no material or keywords to preview."));
    return context && shader !== null ? { context, shader } : null;
  }

  private async pickPass(): Promise<void> {
    const uri = window.activeTextEditor?.document.uri.toString();
    const context = this.active();
    if (!context || !uri) return;
    const answer = await this.client.sendRequest<HostChoices | null>(HOST_CHOICES_REQUEST, { uri } satisfies HostChoicesParams);
    if (!answer?.choices.length) {
      void window.showInformationMessage(l10n.t("No shader pass includes this file."));
      return;
    }
    const { choices, active, auto } = answer;
    const items: Choice<number>[] = [
      { label: l10n.t("Automatic"), value: -1, description: auto && active !== null ? choices[active].label : "" },
      ...choices.map(({ shader, label, line }, at): Choice<number> => ({
        label: `${fileName(shader)} › ${label}`, value: at,
        description: line === null ? "" : l10n.t("line {0}", line + 1), detail: shader === context.file ? undefined : shader,
      })),
    ];
    const picked = await pick(items, l10n.t("The pass {0} is analyzed in", fileName(context.file)), (at) => at === (auto ? -1 : active));
    if (picked === undefined) return;
    const host = picked < 0 ? null : (({ shader, subShader, pass, name }) => ({ shader, subShader, pass, name }))(choices[picked]);
    await this.preview.change({ kind: "host", projectRoot: context.project.root, file: context.file, host });
  }

  private async pickEnvironment(key: "platform" | "quality"): Promise<void> {
    const context = this.active();
    if (!context) return;
    const projectRoot = context.project.root;
    const shader = previewedShader(context);
    const form = await this.client.sendRequest<EnvironmentForm | null>(ENVIRONMENT_REQUEST, { projectRoot, shader } satisfies EnvironmentParams);
    if (!form) return;
    const { base, applied, scope }: EnvironmentValue = form[key];
    const values = key === "platform" ? form.platforms : form.qualityLevels;
    if (!values.length) {
      void window.showInformationMessage(l10n.t("The project has no quality levels."));
      return;
    }
    const target = environmentScope(projectRoot, shader);
    const where = target === null ? projectName(projectRoot) : fileName(target);
    const picked = await pick<string>(values.map((value) => ({ label: value, value, description: value === base ? l10n.t("the project's") : "" })),
      key === "platform" ? l10n.t("Platform to preview in {0}", where) : l10n.t("Quality level to preview in {0}", where), (value) => value === applied);
    if (picked === undefined) return;
    // Its own value again is no preview, where it is previewed.
    await this.preview.change(picked === base && scope !== null
      ? { kind: "revert", projectRoot, shader: scope === "project" ? null : shader, environment: [key] }
      : { kind: "environment", projectRoot, shader: target, set: environmentChange(key, picked) });
  }

  /** Whose packages a folder outside a Unity project is analyzed with. A setting keeps it, so that others who open the folder get the same. */
  private async pickUnityVersion(projectRoot = this.model.active?.project.root): Promise<void> {
    const folders = (this.model.projects ?? []).filter(({ standalone }) => standalone);
    const root = projectRoot ?? (folders.length === 1 ? folders[0].root : undefined);
    const folder = folders.find((candidate) => candidate.root === root);
    if (!folder?.standalone) {
      void window.showInformationMessage(l10n.t("Open a shader file in a folder outside a Unity project first. A Unity project sets its own version."));
      return;
    }
    const { unityVersion, installed } = folder.standalone;
    const versions = !/^\d/.test(unityVersion) || installed.includes(unityVersion) ? installed : [...installed, unityVersion];
    const picked = await pick<string>([
      { label: l10n.t("Automatic"), value: "auto", description: installed.length ? l10n.t("the newest one installed") : l10n.t("no supported Unity editor found") },
      ...versions.map((version) => ({ label: `Unity ${version}`, value: version, description: installed.includes(version) ? "" : l10n.t("not installed") })),
      { label: l10n.t("Without Unity's packages"), value: "none", description: l10n.t("analyze each file alone") },
    ], l10n.t("The Unity version whose packages {0} uses", projectName(folder.root)), (value) => value === unityVersion);
    if (picked === undefined || picked === unityVersion) return;
    await workspace.getConfiguration("unityShader", Uri.file(folder.root))
      .update("standalone.unityVersion", picked === "auto" ? undefined : picked, ConfigurationTarget.WorkspaceFolder);
  }

  private async pickMaterial(): Promise<void> {
    const found = this.activeShader();
    if (!found) return;
    const { context, shader } = found;
    const projectRoot = context.project.root;
    const { slot, presets } = context.material!;
    const answer = await this.client.sendRequest<ProjectShaderMaterials | null>(PROJECT_SHADER_MATERIALS_REQUEST,
      { projectRoot, shader } satisfies ProjectShaderMaterialsParams).catch(() => null);
    const trash: QuickInputButton = { iconPath: new ThemeIcon("trash"), tooltip: l10n.t("Delete this preset") };
    const savedSlot = ({ id, name, keywords, selections }: SavedPreset): MaterialSlot => ({ kind: "saved", id, name, keywords, selections });
    const items = (): Choice<MaterialSlot>[] => {
      const saved = this.preview.presets(projectRoot, shader);
      return [
        { label: l10n.t("New material"), value: { kind: "new" }, description: l10n.t("the keywords a new material starts with") },
        ...(presets.length ? [separator(l10n.t("URP presets"))] : []),
        ...presets.map((id): Choice<MaterialSlot> => ({ label: presetName(id), value: { kind: "preset", id } })),
        ...(saved.length ? [separator(l10n.t("Saved by you"))] : []),
        ...saved.map((preset): Choice<MaterialSlot> => ({
          label: preset.name, value: savedSlot(preset), buttons: [trash],
          description: [...preset.keywords, ...preset.selections.map(({ value }) => value)].filter(Boolean).join(" "),
        })),
        ...(context.project.standalone ? [] : [separator(answer?.complete === false ? l10n.t("Project materials, some could not be read") : l10n.t("Project materials")),
        ...(answer?.materials ?? []).map(({ guid, fileId, name, path }): Choice<MaterialSlot> => ({
          label: name ?? fileName(path), value: { kind: "project", guid, fileId, name: name ?? fileName(path) }, description: path,
        })),
        ...(answer ? [] : [{ label: l10n.t("The shader index is not ready"), description: l10n.t("project materials are listed once it is") }])]),
      ];
    };
    const same = (value: MaterialSlot) => value.kind === slot.kind && (value.kind === "preset" ? value.id === (slot as typeof value).id
      : value.kind === "saved" ? value.id === (slot as typeof value).id
        : value.kind === "project" ? value.guid === (slot as typeof value).guid && value.fileId === (slot as typeof value).fileId : true);
    const material = await pick(items(), l10n.t("The material {0} is shown with", fileName(shader)), same, async (value) => {
      const preset = value.kind === "saved" && this.preview.presets(projectRoot, shader).find(({ id }) => id === value.id);
      if (preset) await this.preview.deletePreset(preset);
      return items();
    });
    if (material) await this.preview.change({ kind: "material", projectRoot, shader, material });
  }

  private async pickKeyword(target?: KeywordTarget): Promise<void> {
    const chosen = target ?? await this.pickGroup();
    if (!chosen?.group) return;
    const { group, material, document } = chosen;
    const values: (string | null)[] = [...(canBeOff(group) ? [null] : []), ...keywordsOf(group)];
    const items: Choice<{ value: string | null; follow?: true }>[] = [
      ...values.map((value) => ({
        label: keywordText(value), value: { value }, description: value === group.base.value ? keywordSource(group.base.source, material) : "",
      })),
      ...(group.previewed ? [separator(""), { label: l10n.t("Without the preview"), description: keywordValueText(group.base, material, keywordsOf(group).length === 1), value: { value: group.base.value, follow: true as const } }] : []),
    ];
    const picked = await pick(items, l10n.t("Keyword to preview in {0}", fileName(chosen.shader)), ({ value }) => value === group.applied.value);
    if (picked) await this.preview.change(valueChange(chosen, group, picked.value), document);
  }

  /** Any group of the pass, found by the name of one of its keywords. */
  private async pickGroup(): Promise<KeywordTarget | undefined> {
    const found = this.activeShader();
    if (!found) return undefined;
    const { context: { keywords, material, project }, shader } = found;
    const groups = keywords.filter((group) => canBeOff(group) || group.options.length > 1);
    if (!groups.length) {
      void window.showInformationMessage(l10n.t("This pass declares no keywords."));
      return undefined;
    }
    // The list starts at the group the cursor's line declares.
    const editor = window.activeTextEditor;
    const atCursor = ({ declared }: KeywordGroupContext) => declared.uri !== null && declared.line === editor?.selection.active.line
      && Uri.parse(declared.uri).toString() === editor.document.uri.toString();
    return pick<KeywordTarget>(groups.map((group) => ({
      label: keywordsOf(group).join(" / "), description: keywordValueText(group.applied, material, keywordsOf(group).length === 1), detail: `${group.declared.fileId}:${group.declared.line + 1}`,
      value: { projectRoot: project.root, shader, material, options: keywordsOf(group), group },
    })), l10n.t("Keyword group to preview in {0}", fileName(shader)), ({ group }) => atCursor(group!));
  }

  private async revert(target: KeywordTarget | ContextTarget): Promise<void> {
    if ("options" in target) {
      await this.preview.change({ kind: "keywords", projectRoot: target.projectRoot, shader: target.shader, selections: [], follow: target.options });
    } else if (target.environment) {
      const { key, scope } = target.environment;
      await this.preview.change({ kind: "revert", projectRoot: target.projectRoot, shader: scope === "project" ? null : target.shader ?? null, environment: [key] });
    }
  }

  private async savePreset(given?: string): Promise<void> {
    const found = this.activeShader();
    if (!found) return;
    const { context, shader } = found;
    const projectRoot = context.project.root;
    const { slot, keywords } = context.material!;
    const existing = this.preview.presets(projectRoot, shader);
    const name = (given ?? await window.showInputBox({
      prompt: l10n.t("Name for the keywords {0} is shown with now", fileName(shader)),
      value: slot.kind === "saved" ? slot.name : "",
      validateInput: (text) => !text.trim() ? l10n.t("Enter a name.")
        : existing.some((preset) => preset.name === text.trim())
          ? { message: l10n.t("This replaces the preset of the same name."), severity: InputBoxValidationSeverity.Warning } : undefined,
    }))?.trim();
    if (!name) return;
    const previewed = this.preview.shader(projectRoot, shader).keywords ?? [];
    const kept = (slot.kind === "saved" ? slot.selections : [])
      .filter((selection) => !previewed.some(({ options }) => options.some((option) => selection.options.includes(option))));
    const selections: KeywordSelection[] = [...kept, ...previewed];
    const preset: SavedPreset = { id: existing.find((other) => other.name === name)?.id ?? randomUUID(), name, projectRoot, shader, keywords, selections };
    await this.preview.savePreset(preset);
    // The preset is now the shader's base, and holds what was previewed.
    const applied = await this.preview.change({ kind: "material", projectRoot, shader, material: { kind: "saved", id: preset.id, name, keywords, selections } });
    if (applied && previewed.length) await this.preview.change({ kind: "keywords", projectRoot, shader, selections: [], follow: previewed.flatMap(({ options }) => options) });
  }

  private async reset(): Promise<void> {
    const { projects } = this.preview.state;
    const environmentCount = (change: object | undefined) => Object.values(change ?? {}).reduce<number>((sum, value) => sum + (typeof value === "object" ? Object.keys(value).length : 1), 0);
    const total = projects.reduce((sum, { environment, shaders }) => sum + environmentCount(environment) +
      Object.values(shaders).reduce((all, shader) => all + (shader.keywords?.length ?? 0) + environmentCount(shader.environment), 0), 0);
    if (!total) {
      void window.showInformationMessage(l10n.t("Nothing is previewed."));
      return;
    }
    const context = this.model.active;
    const shader = context && previewedShader(context);
    const own = context && shader ? this.preview.shader(context.project.root, shader) : null;
    const ownCount = (own?.keywords?.length ?? 0) + environmentCount(own?.environment);
    const picked = await pick<"shader" | "all">([
      ...(context && shader && ownCount ? [{ label: l10n.t("This shader: {0}", fileName(shader)), value: "shader" as const,
        description: l10n.t("{0} changes", ownCount), detail: projectName(context.project.root) }] : []),
      { label: l10n.t("The whole workspace"), value: "all" as const, description: l10n.t("{0} changes", total),
        detail: projects.map(({ root }) => projectName(root)).join(", ") },
    ], l10n.t("Go back to the project's values. Materials and saved presets stay."));
    if (picked === "shader") await this.preview.change({ kind: "resetShader", projectRoot: context!.project.root, shader: shader! });
    if (picked === "all") await this.preview.change({ kind: "resetAll" });
  }

  private async openDeclaration(target?: KeywordTarget): Promise<void> {
    const declared = target?.group?.declared;
    if (declared?.uri) await window.showTextDocument(Uri.parse(declared.uri), { selection: new Range(declared.line, 0, declared.line, 0) });
  }

  private async retryIndex(target?: ContextTarget): Promise<void> {
    const failed = [...this.model.indexes.values()].filter(({ state }) => state === "failed").map(({ projectRoot }) => projectRoot);
    // The state of the index says how it went.
    await Promise.allSettled((target ? [target.projectRoot] : failed).map((projectRoot) =>
      this.client.sendRequest(PROJECT_INDEX_REQUEST, { projectRoot } satisfies ProjectIndexParams)));
  }
}
