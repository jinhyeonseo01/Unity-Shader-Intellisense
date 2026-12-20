// Items about the active shader file. The context item, in the status
// bar, says where the file is analyzed: shader › pass · platform · quality
// level, and in its tooltip where each of them comes from. The project item,
// among the language status items (`{}` beside the language name, where the
// user can pin it), gives the project's Unity and URP versions and turns into
// a warning when the server could not read its settings or find its editor.
import * as path from "node:path";
import { CancellationTokenSource, l10n, languages, LanguageStatusSeverity, StatusBarAlignment, window, workspace, type Disposable, type DocumentSelector, type LanguageStatusItem } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { CONTEXT_REQUEST, type ContextParams, type IndexStatus, type SearchScope, type ShaderContext } from "@clerin/shader-language-server/protocol";

/** What the items show, for the e2e tests: they ask through a command. */
export type ShownStatus = {
  context: { text: string; tooltip: string } | null;
  project: { text: string; detail: string; severity: "information" | "warning" };
  index: IndexStatus | null;
  search: SearchScope | null;
};

const fileName = (fileId: string) => fileId.slice(fileId.lastIndexOf("/") + 1);

export class StatusItems implements Disposable {
  private readonly client: LanguageClient;
  // The documents the server answers for.
  private readonly selector: DocumentSelector;
  private readonly context = window.createStatusBarItem("unityShader.context", StatusBarAlignment.Right, 100);
  private readonly index = window.createStatusBarItem("unityShader.index", StatusBarAlignment.Right, 99);
  private readonly indexStatuses = new Map<string, IndexStatus>();
  private readonly project: LanguageStatusItem;
  private readonly subscriptions: Disposable[];
  // Answers can come back out of order: only the last request's is shown.
  private asked = 0;
  private askedLine = -1;
  private askedUri: string | undefined;
  private request: CancellationTokenSource | undefined;
  private shownContext: ShaderContext | null = null;
  private contextShown = false;
  private search: SearchScope | null = null;
  private searchMessage?: Disposable;

  constructor(client: LanguageClient, selector: DocumentSelector) {
    this.client = client;
    this.selector = selector;
    this.project = languages.createLanguageStatusItem("unityShader.project", selector);
    this.context.name = l10n.t("Unity Shader Context");
    this.index.name = l10n.t("Unity Shader Index");
    this.project.name = l10n.t("Unity Project");
    this.subscriptions = [
      window.onDidChangeActiveTextEditor(() => this.refresh()),
      // Pass selection and inactive code both depend on the cursor's line.
      window.onDidChangeTextEditorSelection(({ textEditor }) => {
        if (textEditor === window.activeTextEditor && textEditor.selection.active.line !== this.askedLine) {
          this.refresh();
        }
      }),
      workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
        if (!contentChanges.length || document !== window.activeTextEditor?.document) return;
        this.asked++;
        this.stopRequest();
        this.clearCursorProfile();
      }),
    ];
  }

  /** The server analyzed the document at `uri` again: its host, the project or its settings may have changed. */
  viewed(uri: string, version: number): void {
    const document = window.activeTextEditor?.document;
    if (document?.uri.toString() === uri && document.version === version) this.refresh();
  }

  indexed(status: IndexStatus): void {
    this.indexStatuses.set(status.projectRoot, status);
    this.showIndex();
  }

  searched(scope: SearchScope): void {
    this.search = scope;
    this.searchMessage?.dispose();
    this.searchMessage = undefined;
    if (scope.state === "ready") return;
    const text = scope.kind === "symbols"
      ? l10n.t("Workspace symbols searched in {0}/{1} projects. Results may be incomplete.", scope.checked, scope.total)
      : scope.total === null ? l10n.t("References checked in the current shader unit only.")
        : l10n.t("Project references checked in {0}/{1} units. Results may be incomplete.", scope.checked, scope.total);
    this.searchMessage = window.setStatusBarMessage(text, 8_000);
  }

  /** Asks the server for the active file's context and shows it. */
  refresh(): void {
    const editor = window.activeTextEditor;
    this.stopRequest();
    if (!editor || !languages.match(this.selector, editor.document)) {
      this.asked++;
      this.askedUri = undefined;
      this.showContext(null);
      return;
    }
    const ask = ++this.asked;
    this.askedLine = editor.selection.active.line;
    const params: ContextParams = { uri: editor.document.uri.toString(), line: this.askedLine };
    if (params.uri !== this.askedUri) this.showContext(null);
    else this.clearCursorProfile();
    this.askedUri = params.uri;
    const request = new CancellationTokenSource();
    this.request = request;
    const finish = () => {
      if (this.request !== request) return;
      this.request = undefined;
      request.dispose();
    };
    this.client.sendRequest<ShaderContext | null>(CONTEXT_REQUEST, params, request.token).then(
      (answer) => {
        finish();
        if (ask === this.asked) this.show(answer);
      },
      // The server stopped or is restarting; the next view it sends asks again.
      finish,
    );
  }

  shown(): ShownStatus {
    return {
      context: this.contextShown ? { text: this.context.text, tooltip: String(this.context.tooltip) } : null,
      project: {
        text: this.project.text,
        detail: this.project.detail ?? "",
        severity: this.project.severity === LanguageStatusSeverity.Warning ? "warning" : "information",
      },
      index: this.activeIndex(),
      search: this.search,
    };
  }

  dispose(): void {
    this.asked++;
    this.stopRequest();
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.context.dispose();
    this.index.dispose();
    this.searchMessage?.dispose();
    this.project.dispose();
  }

  private stopRequest(): void {
    const request = this.request;
    this.request = undefined;
    request?.cancel();
    request?.dispose();
  }

  private clearCursorProfile(): void {
    if (this.shownContext?.cursorKeywords?.length) this.showContext({ ...this.shownContext, cursorKeywords: [] });
  }

  private show(answer: ShaderContext | null): void {
    this.showContext(answer);
    if (!answer) {
      this.project.text = l10n.t("Not in a Unity project");
      this.project.detail = "";
      this.project.severity = LanguageStatusSeverity.Information;
      return;
    }
    const { root, editorVersion, editorFound, urpVersion } = answer.project;
    const { notice } = answer.rendering;
    const warnings: string[] = [];
    if (notice?.reason === "binary") warnings.push(l10n.t("{0} is not text: set Asset Serialization to Force Text", notice.file));
    if (notice?.reason === "missing") warnings.push(l10n.t("{0} names an asset that is not there", notice.file));
    if (editorVersion && !editorFound) warnings.push(l10n.t("Unity {0} not found: set unityShader.editorPath", editorVersion));
    this.project.text = [editorVersion ? `Unity ${editorVersion}` : "Unity", urpVersion && `URP ${urpVersion}`].filter(Boolean).join(" · ");
    this.project.detail = warnings.length > 0 ? warnings.join("; ") : path.basename(root);
    this.project.severity = warnings.length > 0 ? LanguageStatusSeverity.Warning : LanguageStatusSeverity.Information;
  }

  private showContext(answer: ShaderContext | null): void {
    this.shownContext = answer;
    this.showIndex();
    this.contextShown = answer !== null;
    if (!answer) {
      this.context.hide();
      return;
    }
    const { shader, pass, platform, rendering, cursorKeywords } = answer;
    const ownShader = shader !== null && window.activeTextEditor?.document.languageId === "shaderlab";
    const host = shader === null ? l10n.t("No host shader") : [fileName(shader), pass].filter(Boolean).join(" › ");
    const quality = rendering.source === "preset" ? l10n.t("URP template") : rendering.quality;
    const cursor = cursorKeywords?.length ? l10n.t("Cursor profile {0}", cursorKeywords.map((keyword) => `+${keyword}`).join(" ")) : null;
    this.context.text = [host, platform.id, quality, cursor].filter(Boolean).join(" · ");
    // Plain text: values are file names and pass names, which Markdown could misread.
    this.context.tooltip = [
      shader === null
        ? l10n.t("No shader pass includes this file in the current context. It is analyzed alone.")
        : ownShader ? l10n.t("Shader: {0}", shader) : l10n.t("Shader: {0} (the shader that includes this file)", shader),
      pass && (ownShader ? l10n.t("Pass: {0} (at the cursor)", pass) : l10n.t("Pass: {0}", pass)),
      cursor,
      platform.source === "setting"
        ? l10n.t("Platform: {0}, set in unityShader.platform", platform.id)
        : platform.source === "player-settings"
          ? l10n.t("Platform: {0}, the editor's graphics API in the project's Player settings", platform.id)
          : l10n.t("Platform: {0}, the graphics API the editor picks itself (Auto Graphics API)", platform.id),
      rendering.source === "preset" && rendering.notice
        ? l10n.t("Settings: URP's PC template, because {0} could not be read", rendering.notice.file)
        : rendering.quality === null
          ? l10n.t("Settings: none, the project does not use URP")
          : rendering.pipelineAsset
            ? l10n.t("Quality level: {0}, the editor's, with {1}", rendering.quality, rendering.pipelineAsset)
            : l10n.t("Quality level: {0}, the editor's, without URP", rendering.quality),
    ].filter(Boolean).join("\n");
    this.context.show();
  }

  private activeIndex(): IndexStatus | null {
    const root = this.shownContext?.project.root;
    return root ? this.indexStatuses.get(root) ?? null : null;
  }

  private showIndex(): void {
    const status = this.activeIndex();
    if (!status || status.state === "off") {
      this.index.hide();
      return;
    }
    switch (status.state) {
      case "indexing":
        this.index.text = "$(sync~spin) " + (status.total === null
          ? l10n.t("Indexing shaders") : l10n.t("Indexing shaders {0}/{1}", status.done, status.total));
        break;
      case "recovering":
        this.index.text = "$(sync~spin) " + l10n.t("Recovering shader index");
        break;
      case "ready":
        this.index.text = "$(check) " + l10n.t("Shader index ready");
        break;
      case "failed":
        this.index.text = "$(warning) " + l10n.t("Shader indexing failed");
        break;
    }
    this.index.show();
  }
}
