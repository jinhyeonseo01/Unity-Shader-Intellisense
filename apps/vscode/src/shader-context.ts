// What the server knows of the shader file in the active editor, for every
// place that shows it: the status bar, the sidebar and the commands. It asks
// again when the file, the cursor's pass, the project or the preview changes.
import { CancellationTokenSource, EventEmitter, languages, window, workspace, type Disposable, type DocumentSelector } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  CLOSED_PROJECT_REQUEST, CONTEXT_REQUEST, ENTERED_NOTIFICATION, PROJECTS_REQUEST, type ClosedProject, type ClosedProjectParams, type ContextParams, type DocumentPlace, type EnteredParams, type IndexStatus, type ShaderContext,
  type UnityConnection, type UnityProject, type VariantCheck,
} from "@clerin/shader-language-server/protocol";

/** `ask`: the answer has not come; `outside`: the file is in no project or folder of the workspace; `none`: no shader file is active. */
export type ContextState = "ask" | "known" | "outside" | "none";

/** A Unity project that no folder of the workspace leads to, and the file of it that was opened. */
export type Elsewhere = ClosedProject & { uri: string };

const ANSWER_LIMIT_MS = 5000;

export class ContextModel implements Disposable {
  private readonly changed = new EventEmitter<void>();
  /** The context, a project or an index changed. */
  readonly onDidChange = this.changed.event;
  private readonly analyzed = new EventEmitter<void>();
  /** The server analyzed an open file again. */
  readonly onDidAnalyze = this.analyzed.event;
  state: ContextState = "none";
  /** The active file's context; null while it is not known. */
  active: ShaderContext | null = null;
  /** The last shader file's, with the place it was asked for; it stays while another kind of file is edited. */
  last: { context: ShaderContext; uri: string; place: DocumentPlace } | null = null;
  /** That of the last shader file, if it is in one; it stays while a page is in front, which is no editor. */
  elsewhere: Elsewhere | null = null;
  /** Null until the server answered. */
  projects: UnityProject[] | null = null;
  readonly indexes = new Map<string, IndexStatus>();
  /** By project root. A folder outside a Unity project has none. */
  readonly connections = new Map<string, UnityConnection["state"]>();
  /** Counts the indexes that became ready: what was asked of one before may be out of date. */
  indexRuns = 0;
  /** The last check of each file under other keywords. */
  readonly variantChecks = new Map<string, VariantCheck>();
  private readonly client: LanguageClient;
  // The documents the server answers for.
  private readonly selector: DocumentSelector;
  private readonly subscriptions: Disposable[];
  // Answers can come back out of order: only the last request's is shown.
  private asked = 0;
  private askedLine = -1;
  private askedUri: string | undefined;
  // The last shader file the user was in, and where; other kinds of files leave it.
  private place: DocumentPlace | null = null;
  private askedProjects = 0;
  private request: CancellationTokenSource | undefined;
  // The version of each open file whose diagnostics have arrived.
  private readonly viewedVersions = new Map<string, number>();

  constructor(client: LanguageClient, selector: DocumentSelector) {
    this.client = client;
    this.selector = selector;
    this.subscriptions = [
      this.changed,
      this.analyzed,
      window.onDidChangeActiveTextEditor(() => this.refresh()),
      // Pass selection and inactive code both depend on the cursor's line.
      window.onDidChangeTextEditorSelection(({ textEditor }) => {
        if (textEditor === window.activeTextEditor && textEditor.selection.active.line !== this.askedLine) this.refresh();
      }),
      workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
        if (!contentChanges.length || document !== window.activeTextEditor?.document) return;
        this.asked++;
        this.stopRequest();
        this.clearCursorProfile();
      }),
      workspace.onDidCloseTextDocument((document) => {
        this.viewedVersions.delete(document.uri.toString());
        this.variantChecks.delete(document.uri.toString());
        if (this.elsewhere?.uri === document.uri.toString()) this.set(this.state, this.active, null);
      }),
    ];
  }

  /** The open project at the root, or that of the last shader. */
  projectOr(root: string | null): UnityProject | null {
    const { projects, last } = this;
    const at = (wanted: string | null | undefined) => projects?.find((project) => project.root === wanted);
    return at(root) ?? at(last?.context.project.root) ?? projects?.[0] ?? null;
  }

  /** The active file's context, once the server has answered for it: a command can come right after a file was opened. */
  answered(): Promise<ShaderContext | null> {
    if (this.state !== "ask") return Promise.resolve(this.active);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(limit);
        listening.dispose();
        resolve(this.active);
      };
      const listening = this.onDidChange(() => {
        if (this.state !== "ask") done();
      });
      const limit = setTimeout(done, ANSWER_LIMIT_MS);
    });
  }

  /** Whether the diagnostics of the file are those of its current text. */
  checked(uri: string): boolean {
    const document = workspace.textDocuments.find((open) => open.uri.toString() === uri);
    return document !== undefined && this.viewedVersions.get(uri) === document.version;
  }

  /** The server analyzed the document at `uri` again: its host, the project or its settings may have changed. */
  viewed(uri: string, version: number): void {
    this.viewedVersions.set(uri, version);
    this.analyzed.fire();
    const document = window.activeTextEditor?.document;
    if (document?.uri.toString() === uri && document.version === version) this.refresh();
  }

  indexed(status: IndexStatus): void {
    const before = this.indexes.get(status.projectRoot)?.state;
    this.indexes.set(status.projectRoot, status);
    if (status.state === "ready" && before !== "ready") this.indexRuns++;
    // The server reports a project it just read, or one that went away. One
    // without an index is off each time it is read.
    if (before !== status.state || status.state === "off") this.readProjects();
    this.changed.fire();
  }

  unityConnected({ projectRoot, state }: UnityConnection): void {
    this.connections.set(projectRoot, state);
    this.changed.fire();
  }

  variantChecked(check: VariantCheck): void {
    this.variantChecks.set(check.uri, check);
    if (check.uri === this.last?.uri) this.changed.fire();
  }

  /** The server stopped: nothing it told holds any more. */
  clear(): void {
    this.asked++;
    this.askedProjects++;
    this.stopRequest();
    this.askedUri = undefined;
    this.indexes.clear();
    this.connections.clear();
    this.viewedVersions.clear();
    this.variantChecks.clear();
    this.projects = null;
    this.last = null;
    this.elsewhere = null;
    this.state = "none";
    this.active = null;
    this.changed.fire();
  }

  /** Asks the server for the active file's context. */
  refresh(): void {
    const editor = window.activeTextEditor;
    if (!editor || !languages.match(this.selector, editor.document)) {
      // A shader left before its answer came is still the last one: the graph
      // and the sidebar can be opened right after it, and follow it.
      this.askedUri = undefined;
      this.set("none", null);
      return;
    }
    this.stopRequest();
    const ask = ++this.asked;
    this.askedLine = editor.selection.active.line;
    const params: ContextParams = { uri: editor.document.uri.toString(), line: this.askedLine };
    // Before the question below, which it changes the answer of.
    if (this.place && this.place.uri !== params.uri) {
      this.client.sendNotification(ENTERED_NOTIFICATION, { uri: params.uri, from: this.place } satisfies EnteredParams).catch(() => undefined);
    }
    this.place = params;
    if (params.uri !== this.askedUri) this.set("ask", null);
    else this.clearCursorProfile();
    this.askedUri = params.uri;
    const request = new CancellationTokenSource();
    this.request = request;
    const finish = () => {
      if (this.request !== request) return;
      this.request = undefined;
      request.dispose();
    };
    this.client.sendRequest<ShaderContext | null>(CONTEXT_REQUEST, params, request.token).then(async (answer) => {
      const project = answer ? null : await this.client.sendRequest<ClosedProject | null>(CLOSED_PROJECT_REQUEST, { uri: params.uri } satisfies ClosedProjectParams, request.token);
      return { answer, elsewhere: project && { ...project, uri: params.uri } };
    }).then(
      ({ answer, elsewhere }) => {
        finish();
        if (ask !== this.asked) return;
        if (answer) this.last = { context: answer, uri: params.uri, place: params };
        if (this.askedUri === undefined) {
          this.elsewhere = elsewhere;
          this.changed.fire();
        } else this.set(answer ? "known" : "outside", answer, elsewhere);
      },
      // The server stopped or is restarting; the next view it sends asks again.
      finish,
    );
  }

  readProjects(): void {
    const ask = ++this.askedProjects;
    this.client.sendRequest<UnityProject[]>(PROJECTS_REQUEST).then((projects) => {
      if (ask !== this.askedProjects) return;
      this.projects = projects;
      for (const root of this.indexes.keys()) if (!projects.some((project) => project.root === root)) this.indexes.delete(root);
      if (this.last && !projects.some(({ root }) => root === this.last?.context.project.root)) this.last = null;
      if (projects.some(({ root }) => root === this.elsewhere?.root)) this.elsewhere = null;
      this.changed.fire();
    }, () => undefined);
  }

  dispose(): void {
    this.asked++;
    this.askedProjects++;
    this.stopRequest();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  private stopRequest(): void {
    const request = this.request;
    this.request = undefined;
    request?.cancel();
    request?.dispose();
  }

  private clearCursorProfile(): void {
    if (this.active?.cursorKeywords?.length) this.set("known", { ...this.active, cursorKeywords: [] });
  }

  private set(state: ContextState, active: ShaderContext | null, elsewhere = this.elsewhere): void {
    // Moving the cursor inside a pass changes nothing that is shown.
    if (state === this.state && JSON.stringify([active, elsewhere]) === JSON.stringify([this.active, this.elsewhere])) return;
    this.state = state;
    this.active = active;
    this.elsewhere = elsewhere;
    this.changed.fire();
  }
}
