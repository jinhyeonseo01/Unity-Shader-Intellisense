// The commands that change what is previewed, for the palette, the keyboard and
// the sidebar. A picker that is dismissed changes nothing.
import { randomUUID } from "node:crypto";
import {
  commands, ConfigurationTarget, InputBoxValidationSeverity, l10n, QuickPickItemKind, ThemeIcon, Uri, window, workspace, type Disposable, type QuickInputButton, type QuickPickItem,
} from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  isComputeShader, keywordsOf, ENVIRONMENT_REQUEST, HOST_CHOICES_REQUEST, PROJECT_INDEX_REQUEST, PROJECT_SHADER_MATERIALS_REQUEST, SHADER_PASSES_REQUEST, VOLUME_PROFILES_REQUEST,
  type EnvironmentForm, type EnvironmentParams, type EnvironmentValue, type HostChoices, type HostChoicesParams, type HostPass, type KeywordGroupContext, type KeywordSelection, type MaterialSlot,
  type ProjectIndexParams, type ProjectShaderMaterials, type ProjectShaderMaterialsParams, type ShaderContext, type ShaderPass, type ShaderPassesParams, type VolumeProfilesParams,
} from "@clerin/shader-language-server/protocol";
import { askAgain } from "./ask-again";
import { pickCondition, type ConditionTarget } from "./conditions";
import { canBeOff, changeable, valueChange, type KeywordTarget } from "./keyword-target";
import { assetName, fileName, keywordSource, keywordText, keywordValueText, projectName } from "./labels";
import { materialKey, materialSections } from "./material-choices";
import { exportPresets, importPresets, pickShader } from "./preset-files";
import { environmentChange, previewedShader, type Preview, type SavedPreset } from "./preview";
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

/** In place of an index of the passes that include a header. */
const AUTOMATIC = -1;
const ASSUMED = -2;

const hostPass = ({ shader, subShader, pass, name }: HostPass): HostPass => ({ shader, subShader, pass, name });

/** In place of a material: the one selected in Unity. */
const FOLLOW = "follow";

export class PreviewCommands implements Disposable {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly preview: Preview;
  private readonly registrations: Disposable[];

  constructor(client: LanguageClient, model: ContextModel, preview: Preview) {
    this.client = client;
    this.model = model;
    this.preview = preview;
    const register = <T>(name: string, run: (value: T | undefined) => unknown) => commands.registerCommand(`unityShader.${name}`, run);
    // A button in a view's title hands over the view: only text names something.
    const named = (name: string, run: (value: string | undefined) => unknown) => register<unknown>(name, (value) => run(typeof value === "string" ? value : undefined));
    this.registrations = [
      register("pickPass", () => this.pickPass()),
      register("pickPlatform", () => this.pickEnvironment("platform")),
      register("pickQuality", () => this.pickEnvironment("quality")),
      register("pickVolumeProfile", () => this.pickVolumeProfile()),
      register("pickMaterial", () => this.pickMaterial()),
      named("savePreset", (name) => this.savePreset(name)),
      named("exportPresets", (file) => this.exchangePresets((root, shader) => exportPresets(this.preview, root, shader, file))),
      named("importPresets", (file) => this.exchangePresets((root, shader) => importPresets(this.client, this.preview, root, shader, file))),
      register("resetPreview", () => this.reset()),
      register<KeywordTarget>("pickKeyword", (target) => this.pickKeyword(target)),
      register<ConditionTarget>("pickCondition", (target) => target && this.pickCondition(target)),
      named("pickUnityVersion", (projectRoot) => this.pickUnityVersion(projectRoot)),
      named("retryIndex", (projectRoot) => this.retryIndex(projectRoot)),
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
  private async activeShader(): Promise<{ context: ShaderContext; shader: string } | null> {
    const context = await this.active();
    const shader = context && previewedShader(context);
    if (context && shader === null) void window.showInformationMessage(l10n.t("No .shader hosts this file, so it has no material or keywords to preview."));
    return context && shader !== null ? { context, shader } : null;
  }

  private async pickPass(): Promise<void> {
    const uri = window.activeTextEditor?.document.uri.toString();
    const context = await this.active();
    if (!context || !uri) return;
    const answer = await askAgain<HostChoices | null>(this.client, HOST_CHOICES_REQUEST, { uri } satisfies HostChoicesParams);
    // A folder outside a project has no list of its shaders.
    const assumable = answer?.assumable === true && !context.project.standalone;
    if (!answer || (!answer.choices.length && !assumable)) {
      void window.showInformationMessage(l10n.t("No shader pass includes this file."));
      return;
    }
    const { choices, active, auto } = answer;
    const assumed = context.host === "assumed" && context.shader !== null;
    const items: Choice<number>[] = [
      { label: l10n.t("Automatic"), value: AUTOMATIC, description: auto && active !== null ? choices[active].label : "" },
      ...choices.map(({ shader, label, line }, at): Choice<number> => ({
        label: `${fileName(shader)} › ${label}`, value: at,
        description: line === null ? "" : l10n.t("line {0}", line + 1), detail: shader === context.file ? undefined : shader,
      })),
      ...(assumable ? [{
        label: l10n.t("Another pass, as if it included this file…"), value: ASSUMED,
        description: assumed ? `${fileName(context.shader!)} › ${context.pass ?? l10n.t("No pass")}` : "",
      }] : []),
    ];
    const title = isComputeShader(context.file) ? l10n.t("The kernel {0} is read as", fileName(context.file)) : l10n.t("The pass {0} is analyzed in", fileName(context.file));
    const picked = await pick(items, title, (at) => at === (auto ? AUTOMATIC : assumed ? ASSUMED : active));
    if (picked === undefined) return;
    const host = picked === AUTOMATIC ? null : picked === ASSUMED ? await this.pickAssumedPass(context) : hostPass(choices[picked]);
    if (host === undefined) return;
    await this.preview.change({ kind: "host", projectRoot: context.project.root, file: context.file, host });
  }

  /** Any pass of the project's shaders, whether or not it includes the header; undefined when a list is dismissed. */
  private async pickAssumedPass({ project: { root: projectRoot }, file, shader: current }: ShaderContext): Promise<HostPass | undefined> {
    const shader = await pickShader(this.client, projectRoot, l10n.t("Choose the shader to analyze {0} in", fileName(file)), current !== null && /\.shader$/i.test(current) ? current : null);
    if (shader === undefined) return undefined;
    const passes = await askAgain<ShaderPass[] | null>(this.client, SHADER_PASSES_REQUEST, { projectRoot, shader } satisfies ShaderPassesParams);
    if (!passes?.length) {
      void window.showInformationMessage(l10n.t("{0} has no pass with a program.", fileName(shader)));
      return undefined;
    }
    const picked = await pick(passes.map(({ label }, value) => ({ label, value })), l10n.t("The pass {0} is analyzed in", fileName(file)));
    return picked === undefined ? undefined : { ...hostPass(passes[picked]), assumed: true };
  }

  private async pickEnvironment(key: "platform" | "quality"): Promise<void> {
    const context = await this.active();
    if (!context) return;
    const projectRoot = context.project.root;
    const form = await this.client.sendRequest<EnvironmentForm | null>(ENVIRONMENT_REQUEST, { projectRoot } satisfies EnvironmentParams);
    if (!form) return;
    const { base, applied }: EnvironmentValue = form[key];
    const values = key === "platform" ? form.platforms : form.qualityLevels.map(({ name }) => name);
    if (!values.length) {
      void window.showInformationMessage(l10n.t("The project has no quality levels."));
      return;
    }
    const where = projectName(projectRoot);
    const picked = await pick<string>(values.map((value) => ({ label: value, value, description: value === base ? l10n.t("the project's") : "" })),
      key === "platform" ? l10n.t("Platform to preview in {0}", where) : l10n.t("Quality level to preview in {0}", where), (value) => value === applied);
    if (picked === undefined) return;
    await this.preview.change(environmentChange(projectRoot, form[key], picked));
  }

  private async pickVolumeProfile(): Promise<void> {
    const context = await this.active();
    if (!context) return;
    const projectRoot = context.project.root;
    const [form, profiles] = await Promise.all([
      this.client.sendRequest<EnvironmentForm | null>(ENVIRONMENT_REQUEST, { projectRoot } satisfies EnvironmentParams),
      this.client.sendRequest<string[]>(VOLUME_PROFILES_REQUEST, { projectRoot } satisfies VolumeProfilesParams),
    ]);
    const chosen = form?.volumeProfile;
    if (!chosen || !profiles.length) {
      void window.showInformationMessage(l10n.t("The project has no Volume Profile to preview."));
      return;
    }
    const picked = await pick<string | null>([
      { label: l10n.t("None"), value: null, description: l10n.t("the project's") },
      ...profiles.map((file) => ({ label: assetName(file), value: file, description: file })),
    ], l10n.t("The Volume Profile of the scene to preview in {0}", projectName(projectRoot)), (value) => value === chosen.applied);
    if (picked === undefined) return;
    await this.preview.change(environmentChange(projectRoot, chosen, picked));
  }

  /** Whose packages a folder outside a Unity project is analyzed with. A setting of the folder keeps it, so that others who open the folder get the same. */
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
      .update("standalone.unityVersion", picked === "auto" ? undefined : picked, folder.unopened ? ConfigurationTarget.Global : ConfigurationTarget.WorkspaceFolder);
  }

  private async pickMaterial(): Promise<void> {
    const found = await this.activeShader();
    if (!found) return;
    const { context, shader } = found;
    const projectRoot = context.project.root;
    const { slot: current, follow } = context.material!;
    const applied = follow === null ? materialKey(current) : FOLLOW;
    const connected = (this.model.connections.get(projectRoot) ?? "absent") !== "absent";
    const answer = await askAgain<ProjectShaderMaterials | null>(this.client, PROJECT_SHADER_MATERIALS_REQUEST,
      { projectRoot, shader } satisfies ProjectShaderMaterialsParams).catch(() => null);
    const trash: QuickInputButton = { iconPath: new ThemeIcon("trash"), tooltip: l10n.t("Delete this preset") };
    const items = (): Choice<MaterialSlot | typeof FOLLOW>[] => [
      ...(connected || follow !== null ? [{ label: l10n.t("Follow the selection in Unity"), value: FOLLOW } as const] : []),
      ...materialSections(context, this.preview.presets(projectRoot, shader), answer).flatMap(({ title, choices }) => [
        ...(title === null ? [] : [separator(title)]),
        ...choices.map(({ label, description, slot }): Choice<MaterialSlot> => ({ label, description, value: slot, ...(slot.kind === "saved" ? { buttons: [trash] } : {}) })),
        ...(choices.length ? [] : [{ label: l10n.t("The shader index is not ready"), description: l10n.t("project materials are listed once it is") }]),
      ]),
    ];
    const material = await pick(items(), l10n.t("The material {0} is shown with", fileName(shader)), (slot) => (slot === FOLLOW ? FOLLOW : materialKey(slot)) === applied, async (value) => {
      const preset = value !== FOLLOW && value.kind === "saved" && this.preview.presets(projectRoot, shader).find(({ id }) => id === value.id);
      if (preset) await this.preview.deletePreset(preset);
      return items();
    });
    if (material) await this.preview.change(material === FOLLOW ? { kind: "follow", projectRoot, shader, on: true } : { kind: "material", projectRoot, shader, material });
  }

  private async pickKeyword(target?: KeywordTarget): Promise<void> {
    const chosen = target ?? await this.pickGroup();
    if (!chosen) return;
    const { group, material, document } = chosen;
    const values: (string | null)[] = [...(canBeOff(group) ? [null] : []), ...keywordsOf(group)];
    const items: Choice<{ value: string | null; follow?: true }>[] = [
      ...values.map((value) => ({
        label: keywordText(value), value: { value }, description: value === group.base.value ? keywordSource(group.base.source, material) : "",
      })),
      ...(group.previewed ? [separator(""), { label: l10n.t("Without the preview"), description: keywordValueText(group.base, material, keywordsOf(group).length === 1), value: { value: group.base.value, follow: true as const } }] : []),
    ];
    const picked = await pick(items, l10n.t("Keyword to preview in {0}", fileName(chosen.shader)), ({ value }) => value === group.applied.value);
    if (picked) await this.preview.change(valueChange(chosen, picked.value), document);
  }

  private async pickCondition(target: ConditionTarget): Promise<void> {
    const change = await pickCondition(target);
    if (change) await this.preview.change(change, target.document);
  }

  /** Any group of the pass, found by the name of one of its keywords. */
  private async pickGroup(): Promise<KeywordTarget | undefined> {
    const found = await this.activeShader();
    if (!found) return undefined;
    const { context: { keywords, material, project }, shader } = found;
    const groups = keywords.filter(changeable);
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
    })), l10n.t("Keyword group to preview in {0}", fileName(shader)), ({ group }) => atCursor(group));
  }

  private async savePreset(given?: string): Promise<void> {
    const found = await this.activeShader();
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
    // The preview decides its keywords; the others stay as the preset it is over has them.
    const taken = new Set(previewed.flatMap(({ options }) => options));
    const kept = (slot.kind === "saved" ? slot.selections : [])
      .map(({ options, value }) => ({ options: options.filter((option) => !taken.has(option)), value: value !== null && taken.has(value) ? null : value }))
      .filter(({ options }) => options.length);
    const selections: KeywordSelection[] = [...kept, ...previewed];
    const preset: SavedPreset = { id: existing.find((other) => other.name === name)?.id ?? randomUUID(), name, projectRoot, shader, keywords, selections };
    await this.preview.savePreset(preset);
    // The preset is now the shader's base, and holds what was previewed.
    const applied = await this.preview.change({ kind: "material", projectRoot, shader, material: { kind: "saved", id: preset.id, name, keywords, selections } });
    if (applied && previewed.length) await this.preview.change({ kind: "keywords", projectRoot, shader, selections: [], follow: previewed.flatMap(({ options }) => options) });
  }

  private async exchangePresets(run: (projectRoot: string, shader: string | null) => Promise<void>): Promise<void> {
    const context = await this.active();
    if (context) await run(context.project.root, previewedShader(context));
  }

  private async reset(): Promise<void> {
    const { projects } = this.preview.state;
    const environmentCount = (change: object | undefined) => Object.values(change ?? {}).reduce<number>((sum, value) => sum + (typeof value === "object" ? Object.keys(value).length : 1), 0);
    const total = projects.reduce((sum, { environment, shaders, defines }) => sum + environmentCount(environment) + environmentCount(defines) +
      Object.values(shaders).reduce((all, shader) => all + (shader.keywords?.length ?? 0), 0), 0);
    if (!total) {
      void window.showInformationMessage(l10n.t("Nothing is previewed."));
      return;
    }
    const context = this.model.active;
    const shader = context && previewedShader(context);
    const ownCount = context && shader ? this.preview.shader(context.project.root, shader).keywords?.length ?? 0 : 0;
    const picked = await pick<"shader" | "all">([
      ...(context && shader && ownCount ? [{ label: l10n.t("This shader: {0}", fileName(shader)), value: "shader" as const,
        description: l10n.t("{0} changes", ownCount), detail: projectName(context.project.root) }] : []),
      { label: l10n.t("The whole workspace"), value: "all" as const, description: l10n.t("{0} changes", total),
        detail: projects.map(({ root }) => projectName(root)).join(", ") },
    ], l10n.t("Go back to the project's values. Materials and saved presets stay."));
    if (picked === "shader") await this.preview.change({ kind: "resetShader", projectRoot: context!.project.root, shader: shader! });
    if (picked === "all") await this.preview.change({ kind: "resetAll" });
  }

  private async retryIndex(root?: string): Promise<void> {
    const failed = [...this.model.indexes.values()].filter(({ state }) => state === "failed").map(({ projectRoot }) => projectRoot);
    // The state of the index says how it went.
    await Promise.allSettled((root ? [root] : failed).map((projectRoot) =>
      this.client.sendRequest(PROJECT_INDEX_REQUEST, { projectRoot } satisfies ProjectIndexParams)));
  }
}
