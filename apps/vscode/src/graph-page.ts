// The include graph as a page of the dashboard or as a tab of its own: what it
// is of, and what it does. It follows the file that is edited, or is pinned to
// a file in one pass. It shows a preview's includes and never changes one.
import { l10n, ViewColumn, window, type Disposable, type Memento, type QuickPickItem } from "vscode";
import type { IncludeProgram, ShaderPass } from "@clerin/shader-language-server/protocol";
import { defaultReferenceGraphSettings, parseReferenceGraphSettingsValue } from "@clerin/shader-include-graph/graph-settings";
import type { GraphViewState } from "@clerin/shader-include-graph/graph-state";
import { graphHtml, graphTexts, passKey, type GraphScope } from "./graph-html";
import type { IncludeGraphs, Includes } from "./include-graphs";
import { fileName, projectName } from "./labels";
import { openFile } from "./open-file";
import type { PageMessage } from "./page";
import type { ContentOwner, PageContent } from "./page-tabs";
import type { ContextModel } from "./shader-context";

/** The settings of the graph the user last had: another one starts with them. */
const SETTINGS_KEY = "unityShader.graph";

/** `program`: the pass it is read in; null for a file that is looked at in the whole project. */
export type GraphTarget = { projectRoot: string; file: string; program: IncludeProgram | null };
/** `pinned`: null for one that follows the editor. */
export type GraphState = { pinned: GraphTarget | null; scope: GraphScope };
export type GraphStart = { state: GraphState; view: GraphViewState | null };

export type GraphOwner = ContentOwner & {
  /** Open a copy in a tab of its own; absent in one. */
  detach?: (start: GraphStart) => void;
  /** Whether it may follow the editor now. */
  mayFollow?: () => boolean;
};

type Shown = { includes: Includes; file: string; notice: string | null; at: Date };

function targetOf(saved: unknown): GraphTarget | null {
  const { projectRoot, file, program } = (saved ?? {}) as Partial<GraphTarget>;
  if (typeof projectRoot !== "string" || typeof file !== "string") return null;
  return { projectRoot, file, program: typeof program?.shader === "string" ? program : null };
}

/** What a tab kept of its graph (`view` is what the page itself kept). */
export function graphStart(saved: { state?: unknown; view?: unknown } | undefined): GraphStart {
  const { pinned, scope } = (saved?.state ?? {}) as Partial<GraphState>;
  return { state: { pinned: targetOf(pinned), scope: scope === "project" ? "project" : "pass" }, view: viewOf(saved?.view) };
}

function viewOf(saved: unknown): GraphViewState | null {
  const view = (saved ?? {}) as Partial<GraphViewState>;
  const settings = parseReferenceGraphSettingsValue(view.settings);
  if (typeof view.focus !== "string" || !settings) return null;
  const files = (list: unknown) => Array.isArray(list) ? list.filter((file) => typeof file === "string") : [];
  const { x, y, scale } = view.viewport ?? {};
  return {
    focus: view.focus, settings, pass: null, back: files(view.back), forward: files(view.forward), selected: typeof view.selected === "string" ? view.selected : null,
    viewport: [x, y, scale].every(Number.isFinite) ? view.viewport! : null,
  };
}

export class GraphPage implements PageContent {
  private readonly graphs: IncludeGraphs;
  private readonly model: ContextModel;
  private readonly memory: Memento;
  private readonly owner: GraphOwner;
  private readonly listening: Disposable;
  state: GraphState;
  private view: GraphViewState | null;
  private current: Shown | null = null;
  /** The file the view was last on; null while it is as it was brought back. */
  private lookedAt: string | null = null;
  /** The answer a pinned graph would have now, or that there is none. */
  private newer: Shown | "gone" | null = null;
  private notice: string | null = null;
  private passes: ShaderPass[] = [];
  private asked = 0;
  private visible = false;
  private read = false;
  /** The next answer is to be shown, even when a change made it ask again meanwhile. */
  private applies = false;
  /** Shown once the graph is there. */
  private path: string | null = null;

  constructor(graphs: IncludeGraphs, model: ContextModel, memory: Memento, owner: GraphOwner, { state, view }: GraphStart = graphStart(undefined)) {
    this.graphs = graphs;
    this.model = model;
    this.memory = memory;
    this.owner = owner;
    this.state = state;
    this.view = view;
    this.listening = graphs.onDidChange(() => {
      this.read = false;
      if (this.visible) void this.load(this.state.pinned === null);
    });
  }

  dispose(): void {
    this.asked++;
    this.listening.dispose();
  }

  show(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    if (visible && !this.read) void this.load(this.state.pinned === null);
  }

  started(): void {
    if (this.current) this.send(null);
  }

  title(): string {
    return this.view && this.current ? l10n.t("Graph: {0}", fileName(this.view.focus)) : l10n.t("Include graph");
  }

  html(): string {
    const { current, view, state } = this;
    const { includes = null, at = null } = current ?? {};
    return graphHtml({
      includes, at, scope: state.scope, pinned: state.pinned !== null, passes: this.passes, notice: current ? this.newer === "gone" ? this.notice : current.notice : this.notice, stale: this.newer !== null && this.newer !== "gone",
      selected: includes && view ? this.selected : null, focus: view?.focus ?? null, detachable: this.owner.detach !== undefined,
    });
  }

  shown() {
    const { current, view, state } = this;
    return { state, view, title: this.title(), html: this.html(), files: current?.includes.manifest.files.map(({ fileId }) => fileId) ?? [], stale: this.newer !== null };
  }

  /** Pin it to a file. `path`: also show the includes that lead there from the shader. */
  open(target: GraphTarget, path = false): void {
    this.path = path ? target.file : null;
    this.go({ pinned: target, scope: target.program ? "pass" : "project" });
  }

  follow(): void {
    this.go({ pinned: null });
  }

  received(message: PageMessage): boolean {
    if (message.type === "set") {
      if (message.key === "graph:view") this.moved(String(message.value));
      else if (message.key === "graph:pass") this.choosePass(String(message.value));
      else return false;
      return true;
    }
    if (!message.action.startsWith("graph:")) return false;
    void this.act(message.action.slice("graph:".length), message.key ?? "");
    return true;
  }

  /** The file in the center. */
  get focus(): string | null {
    return this.view?.focus ?? null;
  }

  private get selected(): string | null {
    return this.view && (this.view.selected ?? this.view.focus);
  }

  private async act(action: string, key: string): Promise<void> {
    switch (action) {
      case "scope": return this.go({ scope: key === "project" ? "project" : "pass" });
      case "pin":
        if (this.state.pinned) return this.owner.mayFollow?.() === false ? undefined : this.follow();
        this.state = { ...this.state, pinned: this.target };
        // What is shown stays from here on: an answer still on its way was to follow the editor.
        if (this.current) {
          this.applies = false;
          this.newer = null;
          this.read = false;
          if (this.visible) void this.load(false);
        }
        return this.owner.draw();
      case "refresh": return this.refresh();
      case "detach": return this.owner.detach?.({ state: { ...this.state, pinned: this.state.pinned ?? this.target }, view: this.view });
      case "open": return this.openFile(key);
      case "openBeside": return this.openFile(key, 1, ViewColumn.Beside);
      case "line": {
        const [line, file] = [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
        return this.openFile(file, Number(line));
      }
      case "path": return this.owner.post({ graph: { path: key } });
      case "find": return this.find();
    }
  }

  private get target(): GraphTarget | null {
    if (!this.current) return null;
    const { includes: { projectRoot, program }, file } = this.current;
    return { projectRoot, file, program: program ?? this.state.pinned?.program ?? null };
  }

  private go(state: Partial<GraphState>): void {
    this.state = { ...this.state, ...state };
    this.read = false;
    this.applies = true;
    this.newer = null;
    this.owner.draw();
    if (this.visible) void this.load(true);
  }

  private refresh(): void {
    if (this.newer && this.newer !== "gone") this.take(this.newer);
    else void this.load(true);
  }

  private choosePass(key: string): void {
    const pass = this.passes.find((each) => passKey(each) === key);
    const target = this.target;
    if (pass && target) this.go({ pinned: { ...target, program: { shader: pass.shader, pass } }, scope: "pass" });
  }

  private moved(value: string): void {
    const view = viewOf(JSON.parse(value));
    if (!view || !this.current?.includes.manifest.files.some(({ fileId }) => fileId === view.focus)) return;
    const { selected } = this;
    const [focus, settings] = [this.view?.focus, JSON.stringify(this.view?.settings)];
    this.view = view;
    if (JSON.stringify(view.settings) !== settings) void this.memory.update(SETTINGS_KEY, view.settings);
    if (selected !== this.selected || focus !== view.focus) this.owner.draw();
  }

  /** `show`: show the answer. Otherwise only tell that it is another one. */
  private async load(show: boolean): Promise<void> {
    this.applies ||= show;
    const ask = ++this.asked;
    const { revision } = this.graphs;
    const found = await this.ask();
    // A change that came meanwhile makes it ask again.
    if (found === undefined || ask !== this.asked || revision !== this.graphs.revision) return;
    this.read = true;
    const apply = this.applies;
    this.applies = false;
    if (typeof found === "string") {
      this.notice = found;
      if (apply || !this.current) this.take(null);
      else {
        this.newer = "gone";
        this.owner.draw();
      }
      return;
    }
    const { current } = this;
    if (apply || !current) return this.take(found);
    this.newer = found.includes.key === current.includes.key ? null : found;
    this.owner.draw();
  }

  /** What there is to draw, or why there is nothing; undefined where that changes just now. */
  private async ask(): Promise<Shown | string | undefined> {
    const { model, graphs, state: { pinned, scope } } = this;
    const { projects, last } = model;
    if (!projects) return l10n.t("The server is starting");
    if (pinned && !projects.some(({ root }) => root === pinned.projectRoot)) return l10n.t("The project {0} is not open any more.", projectName(pinned.projectRoot));
    if (!pinned && !last) return l10n.t("Open a shader file to see its includes.");
    const shown = (includes: Includes, file: string, notice: string | null = null): Shown => ({ includes, file, notice, at: new Date() });
    const projectRoot = pinned?.projectRoot ?? last!.context.project.root;
    const file = pinned?.file ?? last!.context.file;
    const hosted = pinned ? pinned.program !== null : last!.context.shader !== null;
    const whole = async (notice: string | null) => {
      const includes = await graphs.project(projectRoot);
      return includes?.uris.has(file) ? shown(includes, file, notice) : null;
    };
    if (scope === "project" || !hosted) {
      const found = await whole(hosted || scope === "project" ? null : l10n.t("No pass is known that includes this file. All includes that are written are shown."));
      if (found) return found;
    }
    if (pinned && !pinned.program) return l10n.t("The file is not in the index of the project.");
    const trace = await graphs.trace(pinned ? { projectRoot, program: pinned.program! } : { place: last!.place });
    if (trace === undefined) return undefined;
    if (!trace) return pinned ? l10n.t("The pass is not in {0} any more.", fileName(pinned.program!.shader)) : l10n.t("The place of the cursor is in no pass.");
    const inPass = trace.includes.uris.has(file);
    return shown(trace.includes, inPass ? file : trace.includes.program!.shader,
      scope === "project" ? l10n.t("The shader index is not ready: only the includes of this pass are shown.") : inPass ? null : l10n.t("This pass does not include {0}.", fileName(file)));
  }

  /** Show the answer, or that there is none. */
  private take(shown: Shown | null): void {
    const before = this.current;
    this.current = shown;
    this.newer = null;
    if (shown) {
      this.notice = null;
      const { includes, file } = shown;
      if (!includes.program) this.path = null;
      const kept = this.view && includes.manifest.files.some(({ fileId }) => fileId === this.view!.focus);
      // Another file or place of the graph stays while the same file is looked at.
      const focus = this.path ? includes.program!.shader : kept && (this.lookedAt === null || this.lookedAt === file) ? this.view!.focus : file;
      this.lookedAt = file;
      if (!before || before.includes.key !== includes.key || focus !== this.view?.focus) this.send(focus, before !== null);
      else if (this.path) this.owner.post({ graph: { path: this.path } });
      this.path = null;
      void this.readPasses(includes);
    }
    this.owner.draw();
  }

  /** `focus`: the file to put in the center; null for the one that is there. `more`: into the graph that is drawn. */
  private send(focus: string | null, more = false): void {
    const { includes: { manifest }, file } = this.current!;
    const path = this.path ? { path: this.path } : {};
    if (more && this.view) {
      this.view = { ...this.view, focus: focus!, selected: null };
      return this.owner.post({ graph: { manifest, focus: focus!, ...path } });
    }
    const settings = this.view?.settings ?? parseReferenceGraphSettingsValue(this.memory.get(SETTINGS_KEY)) ?? defaultReferenceGraphSettings();
    const empty = { pass: null, back: [], forward: [], selected: null, viewport: null };
    this.view = focus !== null && focus !== this.view?.focus || !this.view ? { ...empty, settings, focus: focus ?? file } : this.view;
    this.owner.post({ graph: { manifest, view: this.view, texts: graphTexts(), ...path } });
  }

  private async readPasses({ program, projectRoot }: Includes): Promise<void> {
    const passes = program?.pass ? await this.graphs.passes(projectRoot, program.shader) : [];
    if (this.current?.includes.program !== program || JSON.stringify(passes) === JSON.stringify(this.passes)) return;
    this.passes = passes;
    this.owner.draw();
  }

  private async openFile(fileId: string, line = 1, viewColumn?: ViewColumn): Promise<void> {
    const uri = this.current?.includes.uris.get(fileId);
    if (uri) await openFile(uri, line - 1, 0, viewColumn);
  }

  private async find(): Promise<void> {
    const files = this.current?.includes.manifest.files ?? [];
    const items = files.filter(({ missing }) => !missing).map(({ fileId, displayPath }): QuickPickItem & { fileId: string } => ({ label: fileName(fileId), description: displayPath.slice(0, displayPath.lastIndexOf("/")), fileId }));
    const picked = await window.showQuickPick(items, { placeHolder: l10n.t("The file to center the graph on"), matchOnDescription: true });
    if (picked) this.owner.post({ graph: { focus: picked.fileId } });
  }
}
