// The dashboard: one editor tab with a page for the state of the project, one
// for Unity's main shaders, one for the include graph, one for its symbols and one for the settings. It
// opens only when it is asked for, but for the first shader from Unity
// (unity-welcome.ts). Where it was comes back with the tab when
// the window opens again.
import { commands, l10n, languages, TabInputWebview, ViewColumn, window, workspace, type Disposable, type Memento, type TextEditor, type Uri, type WebviewPanel } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { CLEAR_ANALYSES_REQUEST, REBUILD_INDEX_REQUEST, type ProjectIndexParams } from "@clerin/shader-language-server/protocol";
import { DASHBOARD_STYLE, dashboardHtml, PAGES, type DashboardPage, type DashboardView, type SettingRow } from "./dashboard-html";
import { GRAPH_STYLE } from "./graph-html";
import { GraphPage, graphStart, type GraphStart, type GraphState, type GraphTarget } from "./graph-page";
import { SHOW_SYMBOL, type SymbolTarget } from "./find-symbol";
import type { IncludeGraphs } from "./include-graphs";
import { MAIN_SHADERS_STYLE, MainShaders } from "./main-shaders";
import { NEW_SHADER } from "./new-shader";
import { OPEN_FILE_PROJECT } from "./open-file";
import { Page, type PageMessage } from "./page";
import type { Problems } from "./problems";
import { bytesText, UsageReader } from "./resource-usage";
import { changedSettings, readSetting, resetSettings, writeSetting } from "./settings";
import type { ContextModel } from "./shader-context";
import { shaderStatus } from "./shader-status";
import { SYMBOLS_STYLE } from "./symbols-html";
import { SymbolsPage, symbolsStart, type SymbolsStart, type SymbolsState } from "./symbols-page";
import { SHOW_VARIANT_REPORT } from "./variant-report";

const TYPE = "unityShader.dashboard";
const WALKTHROUGH = "clerin.shader-intellisense-for-unity#start";
const START_CLOSED = "unityShader.startClosed";
const CACHE_LIMITS = [256, 384, 768, 1536, 3072];

/** `project`: the root of the one the user chose, or null for that of the last shader. */
type State = { page: DashboardPage; project: string | null };
/** What comes back with the tab. */
type Saved = State & { graph: GraphState; symbols: SymbolsState };

/** `user`: kept in every workspace. */
export type DashboardParts = { problems: Problems; graphs: IncludeGraphs; memory: Memento; user: Memento; script: Uri; icon: Uri; detachGraph: (start: GraphStart) => void; detachSymbols: (start: SymbolsStart) => void };

function stateOf(saved: unknown): State {
  const { page, project } = (saved ?? {}) as Partial<State>;
  return { page: PAGES.find((known) => known === page) ?? "home", project: typeof project === "string" ? project : null };
}

export class Dashboard implements Disposable {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly usage: UsageReader;
  private readonly parts: DashboardParts;
  private readonly shaders: MainShaders;
  private graph: GraphPage;
  private symbols: SymbolsPage;
  private readonly subscriptions: Disposable[];
  private tab: { panel: WebviewPanel; page: Page } | undefined;
  private state: State = stateOf(null);
  private freed: DashboardView["freed"] = {};
  private html = "";

  constructor(client: LanguageClient, model: ContextModel, parts: DashboardParts) {
    this.client = client;
    this.model = model;
    this.usage = new UsageReader(client, () => this.draw());
    this.parts = parts;
    this.shaders = new MainShaders(client, () => this.draw());
    this.graph = this.graphPage(graphStart(undefined));
    this.symbols = this.symbolsPage(symbolsStart());
    this.subscriptions = [
      this.usage,
      // A button in a view's title hands over the view: only text names something.
      commands.registerCommand("unityShader.openDashboard", (page?: unknown, place?: unknown) => this.open(PAGES.find((known) => known === page), typeof place === "string" ? place : undefined)),
      commands.registerCommand("unityShader.openGraph", () => {
        this.graph.follow();
        this.open("graph", undefined);
      }),
      commands.registerCommand("unityShader.showInGraph", (target?: GraphTarget, path?: boolean) => {
        if (!target) return;
        this.graph.open(target, path === true);
        this.open("graph", undefined);
      }),
      commands.registerCommand("unityShader.openSymbols", () => this.open("symbols", undefined)),
      commands.registerCommand("unityShader.openSettings", () => this.open("settings", undefined)),
      // From a hover and from the quick search.
      commands.registerCommand(SHOW_SYMBOL, (target?: SymbolTarget) => {
        if (!target) return;
        const { projectRoot, name, kind, query } = target;
        if (this.projectRoot !== projectRoot) this.go({ project: projectRoot });
        this.symbols.open({ name, kind }, query);
        this.open("symbols", undefined);
      }),
      window.registerWebviewPanelSerializer(TYPE, {
        deserializeWebviewPanel: async (panel, saved: { state?: Partial<Saved>; view?: unknown } | undefined) => {
          this.state = stateOf(saved?.state);
          this.graph.dispose();
          this.graph = this.graphPage(graphStart({ state: saved?.state?.graph, view: saved?.view }));
          this.symbols.dispose();
          this.symbols = this.symbolsPage({ ...symbolsStart(saved?.state?.symbols), project: this.state.project });
          this.take(panel);
        },
      }),
      model.onDidChange(() => this.draw()),
      parts.problems.onDidChange(() => this.draw()),
      workspace.onDidChangeConfiguration((event) => event.affectsConfiguration("unityShader") && this.draw()),
      languages.onDidChangeDiagnostics(({ uris }) => uris.some((uri) => uri.toString() === model.last?.uri) && this.draw()),
    ];
  }

  /** The server stopped. */
  clear(): void {
    this.freed = {};
    this.usage.clear();
    this.draw();
  }

  /** The shader files or the projects changed. */
  filesChanged(): void {
    this.shaders.changed();
  }

  shown() {
    return { visible: this.tab?.panel.visible === true, ...this.state, html: this.html, requests: this.usage.requests, graph: this.graph.shown(), symbols: this.symbols.shown() };
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.graph.dispose();
    this.symbols.dispose();
    this.tab?.panel.dispose();
  }

  received(message: PageMessage): void {
    const { key } = message;
    if (this.graph.received(message) || this.symbols.received(message)) return;
    if (message.type === "action" && this.shaders.received(message.action, key, this.projectRoot)) return;
    if (message.type === "action") return void this.act(message.action, key);
    if (key === "project") return this.go({ project: message.value === "" ? null : String(message.value) });
    if (!key.startsWith("setting:")) return;
    const setting = key.slice("setting:".length);
    const value = setting === "analysis.cacheLimit" ? Number(message.value) : message.value;
    void writeSetting(setting, value, this.projectRoot).catch(() => this.tab?.page.redraw());
  }

  /** Opens the tab next to that of the editor, which stays in front, unless there is one. */
  async openBehind(editor: TextEditor): Promise<void> {
    if (window.tabGroups.all.some(({ tabs }) => tabs.some(({ input }) => input instanceof TabInputWebview && input.viewType.endsWith(TYPE)))) return;
    // VS Code can open a page only in front.
    this.take(window.createWebviewPanel(TYPE, "", { viewColumn: editor.viewColumn ?? ViewColumn.Active, preserveFocus: true }));
    await window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, selection: editor.selection });
  }

  private graphPage(start: GraphStart): GraphPage {
    const { graphs, memory, detachGraph } = this.parts;
    return new GraphPage(graphs, this.model, memory, { draw: () => this.draw(), post: (message) => this.tab?.page.post(message), detach: detachGraph }, start);
  }

  private symbolsPage(start: SymbolsStart): SymbolsPage {
    return new SymbolsPage(this.client, this.model, this.parts.memory, { draw: () => this.draw(), post: (message) => this.tab?.page.post(message), detach: this.parts.detachSymbols }, start);
  }

  private open(page: DashboardPage | undefined, place: string | undefined): void {
    if (this.tab) this.tab.panel.reveal();
    else this.take(window.createWebviewPanel(TYPE, "", ViewColumn.Active));
    if (page) this.go({ page });
    if (place) this.tab?.page.reveal(place);
  }

  private take(panel: WebviewPanel): void {
    // A restored tab can come after one was opened: there is only one.
    this.tab?.panel.dispose();
    panel.title = l10n.t("Unity Shader Dashboard");
    panel.iconPath = this.parts.icon;
    const page = new Page(panel.webview, `${DASHBOARD_STYLE}${MAIN_SHADERS_STYLE}${GRAPH_STYLE}${SYMBOLS_STYLE}`, (message) => this.received(message), { bundle: this.parts.script, started: () => this.graph.started() });
    this.tab = { panel, page };
    panel.onDidDispose(() => {
      if (this.tab?.panel !== panel) return;
      this.tab = undefined;
      this.freed = {};
      this.draw();
    });
    panel.onDidChangeViewState(() => {
      if (!panel.visible) page.hidden();
      this.draw();
    });
    this.draw();
  }

  private go(state: Partial<State>): void {
    if (state.project !== undefined) delete this.freed.index;
    this.state = { ...this.state, ...state };
    this.symbols.choose(this.state.project);
    this.draw();
  }

  private get project() {
    return this.model.projectOr(this.state.project);
  }

  private get projectRoot(): string | undefined {
    return this.project?.root;
  }

  private draw(): void {
    const visible = this.tab?.panel.visible === true;
    const { page } = this.state;
    this.usage.read(visible && page === "home");
    this.shaders.show(visible && page === "shaders");
    this.graph.show(visible && page === "graph");
    this.symbols.show(visible && page === "symbols");
    if (!visible) return;
    const { model, project } = this;
    const { last } = model;
    this.html = dashboardHtml({
      page, content: page === "graph" ? this.graph.html() : page === "symbols" ? this.symbols.html() : page === "shaders" ? this.shaders.html(project) : "", project, projects: model.projects, elsewhere: model.elsewhere, chosen: project !== null && project.root === this.state.project,
      index: project ? model.indexes.get(project.root) : undefined,
      connection: project ? model.connections.get(project.root) : undefined,
      shader: last && last.context.project.root === project?.root ? { context: last.context, status: shaderStatus(model, last, this.parts.problems.shown) } : null,
      file: page === "graph" ? this.graph.focus !== null ? { id: this.graph.focus } : null : page === "shaders" ? null : last && { id: last.context.file, line: last.place.line + 1 },
      usage: this.usage.usage, settings: page === "settings" ? this.settings() : [], changed: page === "settings" ? changedSettings(this.projectRoot) : [], freed: this.freed, startOpen: !this.parts.user.get(START_CLOSED, false),
    });
    this.tab!.page.draw(this.html, { ...this.state, graph: this.graph.state, symbols: this.symbols.state } satisfies Saved);
  }

  private settings(): SettingRow[] {
    const setting = (key: string, label: string, about: string, choices?: SettingRow["choices"]): SettingRow => {
      return { key, label, about, choices, ...readSetting<unknown>(key, this.projectRoot) };
    };
    const cache = setting("analysis.cacheLimit", l10n.t("Analysis cache per project"), l10n.t("more keeps more files ready and takes more memory"));
    const sizes = [...new Set([...CACHE_LIMITS, ...(typeof cache.value === "number" ? [cache.value] : [])])].sort((a, b) => a - b);
    return [
      setting("inactiveCode.enabled", l10n.t("Dim inactive code"), l10n.t("code that is not compiled with these keywords")),
      setting("diagnostics.enabled", l10n.t("Show errors and warnings"), l10n.t("those of this extension; the shader panel has a switch to hide them for a while")),
      setting("shaderPanel.secondarySideBar", l10n.t("Shader panel in the Secondary Side Bar"), l10n.t("while its tab is shown there; otherwise on the left")),
      setting("format.generatedCode", l10n.t("Format generated code"), l10n.t("the preprocessed output and the code of Shader Graphs")),
      setting("inlayHints.keywords", l10n.t("Active keywords after #pragma lines"), "multi_compile, shader_feature"),
      setting("inlayHints.inactiveBranches", l10n.t("Keyword that turns on a skipped branch"), l10n.t("after #if, #elif and #else"),
        [["project", l10n.t("Project files")], ["all", l10n.t("All files")], ["off", l10n.t("Off")]]),
      setting("inlayHints.endif", l10n.t("Condition after #endif"), l10n.t("where its #if is ten or more lines away")),
      setting("inlayHints.macroTypes", l10n.t("Actual type of a macro type"), l10n.t("half3 or float3 after real3")),
      setting("diagnostics.variants", l10n.t("Check other keyword combinations"), l10n.t("for errors that the shown keywords hide"),
        [["onSave", l10n.t("On save")], ["background", l10n.t("On save and while idle")], ["off", l10n.t("Off")]]),
      setting("onlyUnityFiles", l10n.t("Leave HLSL files that are not Unity's alone"), l10n.t("for use beside another HLSL extension")),
      { ...cache, choices: sizes.map((size) => [size, bytesText(size * 1024 ** 2)]) },
      { ...setting("editorPath", l10n.t("Unity editor"), l10n.t("found by the version of the project")), folder: true },
    ];
  }

  private async act(action: string, key: string): Promise<void> {
    const { projectRoot } = this;
    const { last } = this.model;
    switch (action) {
      case "page": return this.go({ page: PAGES.find((page) => page === key) ?? "home" });
      case "problems": return void commands.executeCommand("workbench.actions.view.problems");
      case "showProblems": return this.parts.problems.show(true);
      case "variants": return void (last && commands.executeCommand(SHOW_VARIANT_REPORT, last.uri));
      case "start":
        await this.parts.user.update(START_CLOSED, !this.parts.user.get(START_CLOSED, false));
        return this.draw();
      case "walkthrough": return void commands.executeCommand("workbench.action.openWalkthrough", WALKTHROUGH);
      case "sidebar": return void commands.executeCommand("unityShader.showShaderPanel");
      case "newShader": return void commands.executeCommand(NEW_SHADER);
      case "openFolder": return void commands.executeCommand("workbench.action.files.openFolder");
      case "openFileProject": return void commands.executeCommand(OPEN_FILE_PROJECT);
      case "setting": return void commands.executeCommand("workbench.action.openSettings", key);
      case "analysisState": return void commands.executeCommand("unityShader.showAnalysisState", last?.uri);
      case "retryIndex":
      case "pickUnityVersion": return void commands.executeCommand(`unityShader.${action}`, key);
      case "connectUnity":
      case "showLog": return void commands.executeCommand(`unityShader.${action}`);
      case "editorPath": return this.chooseEditor();
      case "resetSetting": return resetSettings([key], projectRoot);
      case "resetSettings": return this.resetAll();
      case "restartServer": return this.client.restart();
      case "clearAnalyses":
        this.freed.analyses = await this.client.sendRequest<number>(CLEAR_ANALYSES_REQUEST);
        return this.draw();
      case "rebuildIndex": {
        if (projectRoot === undefined) return;
        const freed = await this.client.sendRequest<number | null>(REBUILD_INDEX_REQUEST, { projectRoot } satisfies ProjectIndexParams);
        if (freed !== null && projectRoot === this.projectRoot) this.freed.index = freed;
        return this.draw();
      }
    }
  }

  private async resetAll(): Promise<void> {
    const { projectRoot } = this;
    const changed = changedSettings(projectRoot);
    const reset = l10n.t("Reset");
    // Some of them are not on the page, and those of a workspace can be shared with others.
    const answer = changed.length && await window.showWarningMessage(l10n.t("Reset {0} settings of the extension to their defaults?", changed.length), {
      modal: true, detail: [...changed.map((key) => `unityShader.${key}`), "", l10n.t("The values set for the user, the workspace and the folder are removed. Saved keywords and previews stay.")].join("\n"),
    }, reset);
    if (answer === reset) await resetSettings(changed, projectRoot);
  }

  private async chooseEditor(): Promise<void> {
    const [folder] = await window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, title: l10n.t("The folder that holds the Unity editor of the project"), openLabel: l10n.t("Use this folder") }) ?? [];
    // One path for all windows would also be used for projects of other versions.
    if (folder) await writeSetting("editorPath", folder.fsPath, this.projectRoot, (workspace.workspaceFolders?.length ?? 0) > 1 ? "folder" : "workspace");
  }
}
