// The sidebar's main view: the shader being edited with what decides how it is
// analyzed, and the projects of the workspace. While another kind of file is
// edited it keeps the last shader, whose values cannot be changed then. It
// draws the server's values, not what the page was left with. It is on the
// left, or in the secondary side bar while its tab there is shown: the
// conditions of the two views in the manifest see to that.
import { commands, languages, Range, Uri, window, workspace, type Disposable, type Memento } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  ENVIRONMENT_REQUEST, KEYWORD_CATALOG_REQUEST, keywordsOf, PROJECT_SHADER_MATERIALS_REQUEST,
  type EnvironmentForm, type EnvironmentParams, type EnvironmentValue, type KeywordCatalog, type PreviewChange, type ProjectShaderMaterials,
  type ProjectShaderMaterialsParams, type ShaderContext,
} from "@clerin/shader-language-server/protocol";
import { definesChange, enterValue, passChange } from "./conditions";
import { FormView } from "./form-view";
import { dimInactiveCode, dimsInactiveCode } from "./inactive-code";
import { valueChange } from "./keyword-target";
import { materialKey, materialSections } from "./material-choices";
import { OPEN_FILE_PROJECT } from "./open-file";
import type { PageMessage } from "./page";
import { environmentChange, environmentScope, previewedShader, type Preview } from "./preview";
import type { Problems } from "./problems";
import type { ContextModel } from "./shader-context";
import { AUTOMATIC, ENTER, OFF, PANEL_SCRIPT, PANEL_STYLE, panelHtml } from "./shader-panel-html";
import { shaderStatus } from "./shader-status";
import { selectInUnity } from "./unity-requests";
import { SHOW_VARIANT_REPORT } from "./variant-report";

const VIEW = "unityShader.shader";
const SIDE_VIEW = "unityShader.shaderSide";
const ADVANCED_KEY = "unityShader.advancedKeywords";
const SEEN_KEY = "unityShader.shaderPanelSeen";

export class ShaderPanel extends FormView {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly preview: Preview;
  private readonly problems: Problems;
  private readonly storage: Memento;
  private readonly subscriptions: Disposable[];
  private asked = 0;
  private environment: { params: EnvironmentParams; form: EnvironmentForm } | null = null;
  private catalog: KeywordCatalog | null = null;
  // The materials of the shader, by project, shader and index.
  private materials: { key: string; found: ProjectShaderMaterials | null } = { key: "", found: null };

  constructor(client: LanguageClient, model: ContextModel, preview: Preview, problems: Problems, storage: Memento) {
    super([VIEW, SIDE_VIEW], PANEL_STYLE, PANEL_SCRIPT);
    this.client = client;
    this.model = model;
    this.preview = preview;
    this.problems = problems;
    this.storage = storage;
    this.subscriptions = [
      model.onDidChange(() => this.refresh()),
      preview.onDidChange(() => this.refresh()),
      problems.onDidChange(() => this.redrawPage()),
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

  /** Where it is seen, else on the left. VS Code does nothing for a view whose condition hides it. */
  async show(options?: { preserveFocus: boolean }): Promise<void> {
    await commands.executeCommand(`${this.place ?? VIEW}.focus`, options);
  }

  protected visibilityChanged(): void {
    this.refresh();
  }

  private get live(): boolean {
    // While the answer for another file is on its way the last one stays, unlocked.
    return this.model.state === "known" || this.model.state === "ask";
  }

  private refresh(): void {
    if (!this.place) return;
    const context = this.model.last?.context;
    if (context) {
      this.readEnvironment(context);
      this.readMaterials(context);
      if (!this.catalog) this.readCatalog();
    }
    this.redrawPage();
  }

  private redrawPage(): void {
    if (!this.place) return;
    const { last, projects, indexes, connections } = this.model;
    const context = last?.context;
    const shader = context ? previewedShader(context) : null;
    const { environment } = this;
    this.draw(panelHtml({
      projects, indexes, connections, elsewhere: this.model.elsewhere, catalog: this.catalog,
      dims: dimsInactiveCode(),
      problems: this.problems.shown,
      advanced: this.storage.get<boolean>(ADVANCED_KEY) === true,
      shader: context ? { context, live: this.live, status: shaderStatus(this.model, last, this.problems.shown) } : null,
      environment: context && environment?.params.projectRoot === context.project.root && environment.params.shader === shader
        ? { form: environment.form, projectRoot: context.project.root, target: environmentScope(context.project.root, shader) } : null,
      materials: context && shader !== null ? materialSections(context, this.preview.presets(context.project.root, shader), this.materials.found) : [],
    }), this.storage.get(SEEN_KEY, {}));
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
    // The tab and the filter stay when the panel comes up in the other sidebar.
    if (key.startsWith("seen:")) return void this.storage.update(SEEN_KEY, { ...this.storage.get(SEEN_KEY, {}), [key.slice("seen:".length)]: value }).then(() => this.redrawPage());
    if (key === "dims") return void dimInactiveCode(value === true).catch(() => this.redraw());
    if (key === "problems") return this.problems.show(value === true);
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
      case "openFileProject": return void commands.executeCommand(OPEN_FILE_PROJECT);
      case "problems": return void commands.executeCommand("workbench.actions.view.problems");
      case "showProblems": return this.problems.show(true);
      case "resources": return void commands.executeCommand("unityShader.openDashboard", "home", "index");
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
    const { context, uri, place } = last;
    const { project: { root: projectRoot }, keywords, selections } = context;
    if (action === "variants") return void commands.executeCommand(SHOW_VARIANT_REPORT, uri);
    if (action === "preprocessed") return void commands.executeCommand("unityShader.openPreprocessed", place.uri, place.line);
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
    if (action === "selectInUnity") {
      const slot = context.material?.slot;
      return slot?.kind === "project" ? void selectInUnity(this.client, { projectRoot, guid: slot.guid, fileId: slot.fileId }) : undefined;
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
}
