// The symbol explorer as a page of the dashboard or as a tab of its own: a
// search over a project's shader files and the name that is looked at. It asks
// again when the index or the shader that is edited changes, and says so when
// what was chosen is gone.
import { commands, l10n, Uri, type Disposable, type Memento } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { SYMBOL_KINDS, type SymbolDetail, type SymbolKind, type SymbolSearch } from "@clerin/shader-language-server/protocol";
import type { GraphTarget } from "./graph-page";
import { openFile } from "./open-file";
import type { PageMessage } from "./page";
import { PageTabs, type ContentOwner, type PageContent } from "./page-tabs";
import type { ContextModel } from "./shader-context";
import { SymbolQuestions } from "./symbol-search";
import { symbolKey, symbolsHtml, SYMBOLS_STYLE, type SymbolKey } from "./symbols-html";

/** Whether the user last had the list grouped: another one starts like it. */
const BY_KIND_KEY = "unityShader.symbolsByKind";
const ROWS = 200;
const RETRY_MS = 300;

/** `project`: the root of the one that was chosen; null for that of the last shader. */
export type SymbolsState = { query: string; places: string[]; kinds: SymbolKind[]; byKind: boolean; selected: SymbolKey | null; project: string | null; limit: number };
/** `byKind` is what the user last had where it is left out. */
export type SymbolsStart = Omit<SymbolsState, "byKind"> & { byKind?: boolean };
export type SymbolsOwner = ContentOwner & {
  /** Open a copy in a tab of its own; absent in one. */
  detach?: (start: SymbolsStart) => void;
};

const isKind = (kind: unknown): kind is SymbolKind => SYMBOL_KINDS.some((known) => known === kind);

/** What a tab kept of its search. */
export function symbolsStart(saved?: unknown): SymbolsStart {
  const { query, places, kinds, byKind, selected, project, limit } = (saved ?? {}) as Partial<SymbolsState>;
  return {
    query: typeof query === "string" ? query : "",
    places: Array.isArray(places) ? places.filter((place) => typeof place === "string") : [],
    kinds: Array.isArray(kinds) ? kinds.filter(isKind) : [],
    selected: typeof selected?.name === "string" && isKind(selected.kind) ? selected : null,
    project: typeof project === "string" ? project : null,
    limit: typeof limit === "number" && limit >= ROWS ? limit : ROWS,
    ...(typeof byKind === "boolean" ? { byKind } : {}),
  };
}

export class SymbolsPage implements PageContent {
  private readonly questions: SymbolQuestions;
  private readonly model: ContextModel;
  private readonly memory: Memento;
  private readonly owner: SymbolsOwner;
  private readonly subscriptions: Disposable[];
  state: SymbolsState;
  private found: SymbolSearch | null = null;
  private detail: (SymbolDetail & { name: string }) | null = null;
  private visible = false;
  /** Counts the analyses of open files: what a pass declares may be another after one. */
  private analyses = 0;
  /** The project the answers are of. */
  private root: string | null = null;
  // The last question of each kind, not to ask the same again.
  private asked = { search: "", detail: "" };
  private retry: ReturnType<typeof setTimeout> | undefined;

  constructor(client: LanguageClient, model: ContextModel, memory: Memento, owner: SymbolsOwner, start: SymbolsStart = symbolsStart()) {
    this.questions = new SymbolQuestions(client);
    this.model = model;
    this.memory = memory;
    this.owner = owner;
    this.state = { byKind: memory.get(BY_KIND_KEY) === true, ...start };
    this.subscriptions = [
      model.onDidChange(() => this.changed()),
      model.onDidAnalyze(() => {
        this.analyses++;
        if (this.state.selected) this.changed();
      }),
    ];
  }

  dispose(): void {
    clearTimeout(this.retry);
    this.visible = false;
    this.questions.dispose();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  show(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    this.load();
  }

  title(): string {
    const { query, selected } = this.state;
    const of = selected?.name ?? query.trim();
    return of ? l10n.t("Symbols: {0}", of) : l10n.t("Symbols");
  }

  html(): string {
    const { model, project, state } = this;
    return symbolsHtml({
      ...state, projects: model.projects, project, chosen: state.project, index: project ? model.indexes.get(project.root) : undefined,
      found: this.found, detail: this.detail, detachable: this.owner.detach !== undefined,
    });
  }

  shown() {
    const { state, found, detail } = this;
    return { state, title: this.title(), html: this.html(), found, detail };
  }

  /** Look at a name. No filter that was set before may hide it. */
  open(selected: SymbolKey, query = selected.name): void {
    this.go({ query, places: [], kinds: [], selected, limit: ROWS });
  }

  /** `null`: the project of the last shader. */
  choose(project: string | null): void {
    if (project !== this.state.project) this.go({ project });
  }

  received(message: PageMessage): boolean {
    const { state } = this;
    if (!(message.type === "set" ? message.key : message.action).startsWith("symbols:")) return false;
    if (message.type === "action") {
      void this.act(message.action.slice("symbols:".length), message.key ?? "");
      return true;
    }
    const value = String(message.value);
    switch (message.key.slice("symbols:".length)) {
      case "query":
        if (value !== state.query) this.narrow({ query: value });
        break;
      case "project": this.choose(value || null); break;
      case "addPlace":
        if (value && !state.places.includes(value)) this.narrow({ places: [...state.places, value] });
        break;
      case "addKind":
        if (isKind(value) && !state.kinds.includes(value)) this.narrow({ kinds: [...state.kinds, value] });
        break;
    }
    return true;
  }

  private get project() {
    const { state, model, owner } = this;
    // A tab stays with the project it was opened for. The dashboard goes back to that of the last shader.
    if (state.project !== null && !owner.detach) return model.projects?.find(({ root }) => root === state.project) ?? null;
    return model.projectOr(state.project);
  }

  private async act(action: string, key: string): Promise<void> {
    const { state, project, detail } = this;
    const definition = detail?.definitions[Number(key)];
    const uri = definition?.uri ? Uri.parse(definition.uri) : null;
    switch (action) {
      case "select": return this.select(key);
      case "removePlace": return this.narrow({ places: state.places.filter((place) => place !== key) });
      case "removeKind": return this.narrow({ kinds: state.kinds.filter((kind) => kind !== key) });
      case "clear": return this.narrow({ places: [], kinds: [] });
      case "kind": return isKind(key) ? this.narrow({ kinds: [key] }) : undefined;
      case "more": return this.go({ limit: state.limit + ROWS });
      case "byKind":
        void this.memory.update(BY_KIND_KEY, !state.byKind);
        return this.narrow({ byKind: !state.byKind });
      case "detach": return this.owner.detach?.({ ...state, project: project?.root ?? null });
      case "retryIndex": return void commands.executeCommand("unityShader.retryIndex", key);
      case "setting": return void commands.executeCommand("workbench.action.openSettings", key);
      case "open": return uri ? openFile(uri, definition!.line, definition!.character) : undefined;
      case "references":
        if (!uri) return;
        await openFile(uri, definition!.line, definition!.character);
        return void commands.executeCommand("editor.action.goToReferences");
      case "graph":
        if (!definition || !project) return;
        return void commands.executeCommand("unityShader.showInGraph",
          { projectRoot: project.root, file: definition.file, program: definition.inPass ? detail!.program : null } satisfies GraphTarget, definition.inPass);
    }
  }

  private select(key: string): void {
    const symbol = this.found?.symbols.find((each) => symbolKey(each) === key);
    if (symbol) this.go({ selected: { name: symbol.name, kind: symbol.kind } });
  }

  /** Another list: it starts with its first rows. */
  private narrow(state: Partial<SymbolsState>): void {
    this.go({ ...state, limit: ROWS });
  }

  private go(state: Partial<SymbolsState>): void {
    this.state = { ...this.state, ...state };
    this.owner.draw();
    this.load();
  }

  private changed(): void {
    if (!this.visible) return;
    this.load();
    this.owner.draw();
  }

  private load(): void {
    if (!this.visible) return;
    const { model, project, state: { query, places, kinds, byKind, limit, selected } } = this;
    const root = project?.root ?? null;
    if (root !== this.root) {
      this.root = root;
      this.found = this.detail = null;
      this.asked = { search: "", detail: "" };
    }
    if (root === null) return;
    const read = [model.indexRuns, model.indexes.get(root)?.state];
    const search = { projectRoot: root, query, places, kinds, byKind, limit };
    this.ask("search", JSON.stringify([search, read]), () => this.questions.search(search), (found) => { this.found = found; });
    if (!selected) return;
    const { name } = selected;
    const last = model.last?.context.project.root === root ? model.last : null;
    const inPass = last && [last.uri, last.context.shader, last.context.pass, last.context.revision, this.analyses];
    this.ask("detail", JSON.stringify([root, name, read, inPass]), () => this.questions.detail({ projectRoot: root, name, place: last?.place ?? null }),
      (detail) => { this.detail = detail && { ...detail, name }; });
  }

  private ask<Answer>(what: "search" | "detail", key: string, question: () => Promise<Answer | undefined>, take: (answer: Answer) => void): void {
    if (this.asked[what] === key) return;
    this.asked[what] = key;
    void question().then((answer) => {
      if (this.asked[what] !== key) return;
      if (answer !== undefined) {
        take(answer);
        return this.owner.draw();
      }
      // A change of the project interrupted it, and may be all there is to come.
      this.asked[what] = "";
      clearTimeout(this.retry);
      this.retry = setTimeout(() => this.load(), RETRY_MS);
    });
  }
}

export type SymbolTabs = PageTabs<SymbolsPage, SymbolsStart>;

export const symbolTabs = (client: LanguageClient, model: ContextModel, memory: Memento, icon: Uri): SymbolTabs => new PageTabs({
  type: "unityShader.symbols", icon, view: "symbols", style: SYMBOLS_STYLE,
  start: (saved) => symbolsStart(saved?.state),
  content: (owner, start) => new SymbolsPage(client, model, memory, owner, start),
});
