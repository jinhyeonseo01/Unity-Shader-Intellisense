// The sidebar's main view: the shader being edited with what decides how it is
// analyzed, and the projects of the workspace. While another kind of file is
// edited it keeps the last shader, whose values cannot be changed then. It
// draws the server's values, not what the page was left with.
import { commands, DiagnosticSeverity, l10n, languages, Range, Uri, window, workspace, type Disposable, type Memento } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  ENVIRONMENT_REQUEST, KEYWORD_CATALOG_REQUEST, keywordsOf, PROJECT_SHADER_MATERIALS_REQUEST,
  type EnvironmentForm, type EnvironmentParams, type EnvironmentValue, type KeywordCatalog, type PreviewChange, type ProjectShaderMaterials,
  type ProjectShaderMaterialsParams, type ShaderContext, type VariantCount,
} from "@clerin/shader-language-server/protocol";
import { definesChange, enterValue, passChange } from "./conditions";
import { FormView } from "./form-view";
import { dimInactiveCode, dimsInactiveCode } from "./inactive-code";
import { valueChange } from "./keyword-target";
import { materialKey, materialSections } from "./material-choices";
import type { PageMessage } from "./page";
import { environmentChange, environmentScope, previewedShader, type Preview } from "./preview";
import type { ContextModel } from "./shader-context";
import { AUTOMATIC, ENTER, OFF, PANEL_SCRIPT, PANEL_STYLE, panelHtml, type StatusLine } from "./shader-panel-html";
import { SHOW_VARIANT_REPORT, variantLimit } from "./variant-report";

// The analyzer's diagnostics, and those of Unity's compiler.
const SOURCES = ["unity-shader", "unity"];
const ADVANCED_KEY = "unityShader.advancedKeywords";

export class ShaderPanel extends FormView {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly preview: Preview;
  private readonly storage: Memento;
  private readonly subscriptions: Disposable[];
  private asked = 0;
  private environment: { params: EnvironmentParams; form: EnvironmentForm } | null = null;
  private catalog: KeywordCatalog | null = null;
  // The materials of the shader, by project, shader and index.
  private materials: { key: string; found: ProjectShaderMaterials | null } = { key: "", found: null };

  constructor(client: LanguageClient, model: ContextModel, preview: Preview, storage: Memento) {
    super("unityShader.shader", PANEL_STYLE, PANEL_SCRIPT);
    this.client = client;
    this.model = model;
    this.preview = preview;
    this.storage = storage;
    this.subscriptions = [
      model.onDidChange(() => this.refresh()),
      preview.onDidChange(() => this.refresh()),
      workspace.onDidChangeConfiguration((event) => event.affectsConfiguration("unityShader.inactiveCode") && this.redrawPage()),
      languages.onDidChangeDiagnostics(({ uris }) => {
        if (uris.some((uri) => uri.toString() === model.last?.uri)) this.redrawPage();
      }),
    ];
  }

  override dispose(): void {
    super.dispose();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  protected visibilityChanged(): void {
    this.refresh();
  }

  private get live(): boolean {
    // While the answer for another file is on its way the last one stays, unlocked.
    return this.model.state === "known" || this.model.state === "ask";
  }

  private refresh(): void {
    if (!this.view?.visible) return;
    const context = this.model.last?.context;
    if (context) {
      this.readEnvironment(context);
      this.readMaterials(context);
      if (!this.catalog) this.readCatalog();
    }
    this.redrawPage();
  }

  private redrawPage(): void {
    if (!this.view?.visible) return;
    const { last, projects, indexes, connections } = this.model;
    const context = last?.context;
    const shader = context ? previewedShader(context) : null;
    const { environment } = this;
    this.draw(panelHtml({
      projects, indexes, connections, catalog: this.catalog,
      dims: dimsInactiveCode(),
      advanced: this.storage.get<boolean>(ADVANCED_KEY) === true,
      shader: context ? { context, live: this.live, status: [this.problems(context, last.uri), ...this.variants(context, last.uri)] } : null,
      environment: context && environment?.params.projectRoot === context.project.root && environment.params.shader === shader
        ? { form: environment.form, projectRoot: context.project.root, target: environmentScope(context.project.root, shader) } : null,
      materials: context && shader !== null ? materialSections(context, this.preview.presets(context.project.root, shader), this.materials.found) : [],
    }));
  }

  private readEnvironment(context: ShaderContext): void {
    const params: EnvironmentParams = { projectRoot: context.project.root, shader: previewedShader(context) };
    const ask = ++this.asked;
    this.client.sendRequest<EnvironmentForm | null>(ENVIRONMENT_REQUEST, params).then((form) => {
      if (ask !== this.asked || !form) return;
      this.environment = { params, form };
      this.redrawPage();
    }, () => undefined);
  }

  private readMaterials(context: ShaderContext): void {
    const shader = previewedShader(context);
    const { root } = context.project;
    const key = shader === null || this.model.indexes.get(root)?.state !== "ready" ? "" : `${root}|${shader}|${this.model.indexRuns}`;
    if (key === this.materials.key) return;
    this.materials = { key, found: null };
    if (!key) return;
    this.client.sendRequest<ProjectShaderMaterials | null>(PROJECT_SHADER_MATERIALS_REQUEST, { projectRoot: root, shader: shader! } satisfies ProjectShaderMaterialsParams).then((found) => {
      if (this.materials.key !== key) return;
      // Without an answer the next change asks again.
      this.materials = { key: found ? key : "", found };
      this.redrawPage();
    }, () => undefined);
  }

  private readCatalog(): void {
    this.client.sendRequest<KeywordCatalog>(KEYWORD_CATALOG_REQUEST).then((catalog) => {
      this.catalog = catalog;
      this.redrawPage();
    }, () => undefined);
  }

  received(message: PageMessage): void {
    if (message.type === "action") return void this.act(message.action, message.key);
    const { key, value } = message;
    if (key === "advanced") return void this.storage.update(ADVANCED_KEY, value === true).then(() => this.redrawPage());
    if (key === "dims") return void dimInactiveCode(value === true).catch(() => this.redraw());
    if (value === ENTER) return void this.enterValue(key);
    const change = this.live ? this.changeOf(key, value) : null;
    if (change) this.send([change]);
    else this.redraw();
  }

  /** What a control of the page changes. */
  private changeOf(key: string, value: string | boolean): PreviewChange | null {
    const context = this.model.last?.context;
    if (!context) return null;
    const { project: { root: projectRoot }, keywords, material } = context;
    const shader = previewedShader(context);
    const condition = this.condition(key);
    // The value of a list stands behind an equals sign, since it can be empty.
    if (condition) return definesChange({ projectRoot, file: context.file, condition }, typeof value === "string" ? (value.startsWith("=") ? value.slice(1) : null) : value ? "1" : null);
    if (shader !== null && key.startsWith("one:")) {
      const options = key.slice(4).split(" ");
      return { kind: "keywords", projectRoot, shader, ...(value === AUTOMATIC ? { selections: [], follow: options }
        : { selections: [{ options, value: value === OFF ? null : String(value) }], follow: [] }) };
    }
    if (shader !== null && key.startsWith("group:")) {
      const group = keywords.find(({ options }) => `group:${options.join(" ")}` === key);
      if (!group) return null;
      const options = keywordsOf(group);
      return valueChange({ projectRoot, shader, material, options, group }, typeof value === "string" ? value || null : value ? options[0] : null);
    }
    if (shader !== null && key === "follow") return { kind: "follow", projectRoot, shader, on: value === true };
    if (shader !== null && key === "material") {
      const chosen = materialSections(context, this.preview.presets(projectRoot, shader), this.materials.found)
        .flatMap(({ choices }) => choices).find(({ slot }) => materialKey(slot) === value);
      return chosen ? { kind: "material", projectRoot, shader, material: chosen.slot } : null;
    }
    const field = this.field(key);
    return field && environmentChange(projectRoot, shader, field, typeof field.applied === "number" ? Number(value) : value);
  }

  /** The name of a condition that `define:NAME` is about. */
  private condition(key: string) {
    return key.startsWith("define:") ? this.model.last?.context.conditions.find(({ name }) => name === key.slice("define:".length)) : undefined;
  }

  private async enterValue(key: string): Promise<void> {
    const context = this.model.last?.context;
    const condition = this.condition(key);
    const value = context && condition && this.live ? await enterValue(condition) : undefined;
    if (value === undefined) this.redraw();
    else this.send([definesChange({ projectRoot: context!.project.root, file: context!.file, condition: condition! }, value)]);
  }

  private field(key: string): EnvironmentValue | null {
    const form = this.environment?.form;
    return form ? [form.platform, form.quality, ...form.sections.flatMap(({ fields }) => fields)].find((field) => field.key === key) ?? null : null;
  }

  private send(changes: PreviewChange[]): void {
    // What the user set on the page goes back when the change was refused.
    Promise.all(changes.map((change) => this.preview.change(change))).then((applied) => applied.every(Boolean) || this.redraw(), () => this.redraw());
  }

  private act(action: string, key: string): void {
    switch (action) {
      case "openFolder": return void commands.executeCommand("workbench.action.files.openFolder");
      case "problems": return void commands.executeCommand("workbench.actions.view.problems");
      case "resources": return void commands.executeCommand("unityShader.resources.focus");
      case "setting": return void commands.executeCommand("workbench.action.openSettings", key);
      case "retryIndex": return void commands.executeCommand("unityShader.retryIndex", key);
      case "pickUnityVersion": return void commands.executeCommand("unityShader.pickUnityVersion", key);
      case "connectUnity": return void commands.executeCommand("unityShader.connectUnity");
      case "pickPass": return void commands.executeCommand("unityShader.pickPass");
      case "savePreset":
      case "exportPresets":
      case "importPresets": return void commands.executeCommand(`unityShader.${action}`);
    }
    const { last } = this.model;
    if (!last) return;
    const { context, uri } = last;
    const { project: { root: projectRoot }, keywords, selections } = context;
    if (action === "variants") return void commands.executeCommand(SHOW_VARIANT_REPORT, uri);
    if (action === "declaration") {
      const declared = keywords.find(({ options }) => options.join(" ") === key)?.declared;
      if (declared?.uri) void window.showTextDocument(Uri.parse(declared.uri), { selection: new Range(declared.line, 0, declared.line, 0) });
      return;
    }
    if (action === "definition") {
      const defined = this.condition(key)?.defined;
      if (defined?.uri) void window.showTextDocument(Uri.parse(defined.uri), { selection: new Range(defined.line, 0, defined.line, 0) });
      return;
    }
    if (!this.live) return;
    if (action === "definingPass") {
      const [at, name] = key.split(" ");
      const pass = this.condition(`define:${name}`)?.passes[Number(at)];
      return pass && this.send([passChange(projectRoot, context.file, pass)]);
    }
    if (action === "resetConditions") {
      const given = context.conditions.filter((condition) => condition.given !== null).map(({ name }) => [name, null]);
      return this.send([{ kind: "defines", projectRoot, file: context.file, set: Object.fromEntries(given) }]);
    }
    const shader = previewedShader(context);
    const follow = action === "resetKeywords" ? selections.flatMap(({ options }) => options) : key.split(" ");
    if (shader !== null && (action === "resetKeywords" || action === "revertKeywords")) return this.send([{ kind: "keywords", projectRoot, shader, selections: [], follow }]);
    if (shader !== null && action === "deletePreset") {
      const preset = this.preview.presets(projectRoot, shader).find(({ id }) => id === key);
      return void (preset && this.preview.deletePreset(preset).then(() => this.redrawPage()));
    }
    const reverted = context.environment.filter((item) => action === "resetEnvironment" || (action === "revert" && item.key === key));
    const inScope = (scope: "shader" | "project") => reverted.filter((item) => item.scope === scope).map((item) => item.key);
    this.send((["shader", "project"] as const).filter((scope) => inScope(scope).length)
      .map((scope) => ({ kind: "revert", projectRoot, shader: scope === "project" ? null : shader, environment: inScope(scope) })));
  }

  /** The analyzer's and Unity's problems in the pass, only once they are those of the current text. */
  private problems({ passLines }: ShaderContext, uri: string): StatusLine {
    const action = "problems";
    if (!this.model.checked(uri)) return { action, kind: "busy", label: l10n.t("Checking for problems") };
    const found = languages.getDiagnostics(Uri.parse(uri)).filter(({ source = "", range, severity }) => SOURCES.includes(source) && severity <= DiagnosticSeverity.Information
      && (!passLines || (range.start.line >= passLines[0] && range.start.line <= passLines[1])));
    const count = (severity: DiagnosticSeverity) => found.filter((diagnostic) => diagnostic.severity === severity).length;
    const errors = count(DiagnosticSeverity.Error);
    const warnings = count(DiagnosticSeverity.Warning);
    const tooltip = l10n.t("with these keywords");
    if (!found.length) return { action, kind: "ok", label: l10n.t("No problems found"), tooltip };
    return { action, tooltip, kind: errors ? "error" : warnings ? "warning" : "none", label: l10n.t("Errors {0}, warnings {1}, notes {2}", errors, warnings, found.length - errors - warnings) };
  }

  /** How far the last save was checked under other keywords. */
  private variants({ project: { standalone } }: ShaderContext, uri: string): StatusLine[] {
    // It takes the index, which a folder outside a project has not.
    if (standalone || workspace.getConfiguration("unityShader", Uri.parse(uri)).get("diagnostics.variants") === "off") return [];
    const { state = "cleared", platform = null, count = null, problems = 0 } = this.model.variantChecks.get(uri) ?? {};
    const line = { action: "variants", tooltip: variantTooltip(count, platform) };
    if (state === "index") return [{ ...line, kind: "busy", label: l10n.t("Waiting for the index to check keyword combinations") }];
    if (state === "checking") return [{ ...line, kind: "busy", label: l10n.t("Checking keyword combinations"), description: count ? l10n.t("{0} checked", count.checked) : undefined }];
    if (state === "noIndex") return [{ ...line, kind: "none", label: l10n.t("No shader index to check keyword combinations with") }];
    if (state !== "done" || !count) return [{ ...line, kind: "none", label: l10n.t("Keyword combinations not checked"), description: l10n.t("checked when the file is saved") }];
    const { checked, total, limit } = count;
    const description = limit ? [l10n.t("{0} of {1} checked", checked, total), variantLimit(limit)].join(", ") : l10n.t("in {0} keyword combinations", checked);
    return [problems ? { ...line, description, kind: "warning", label: l10n.t("Further problems: {0}", problems) } : { ...line, description, kind: "ok", label: l10n.t("No further problems found") }];
  }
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
