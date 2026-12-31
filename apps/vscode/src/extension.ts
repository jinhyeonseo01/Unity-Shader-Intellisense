// Starts the language server (libs/language-server, bundled as dist/server.js)
// for the shader files VS Code opens, and connects the editor to it. The
// client's output channel, named after it, shows what the server logs.
import * as path from "node:path";
import { commands, l10n, Uri, window, workspace, type ExtensionContext, type TextDocument } from "vscode";
import { LanguageClient, State, TransportKind, type LanguageClientOptions, type ServerOptions } from "vscode-languageclient/node";
import {
  DEBUG_DUMP_REQUEST,
  DOCUMENT_ANALYSIS_REQUEST,
  FILE_VIEW_NOTIFICATION, GRAPH_SCHEME,
  INDEX_STATUS_NOTIFICATION,
  PREVIEW_NOTIFICATION,
  PROJECT_INDEX_REQUEST,
  PROJECTS_REQUEST,
  SEARCH_SCOPE_NOTIFICATION,
  SERVER_STATUS_REQUEST,
  SHADER_FILES_NOTIFICATION,
  UNITY_CONNECTION_NOTIFICATION,
  VARIANT_CHECK_NOTIFICATION,
  type DebugDumpParams,
  type DocumentAnalysis,
  type DocumentAnalysisParams,
  type FileViewParams,
  type IndexStatus,
  type PreviewChange,
  type PreviewNotification,
  type ProjectIndexParams,
  type ProjectIndexSummary,
  type SearchScope,
  type ServerStatus,
  type ServerInitialization,
  type SetPreviewParams,
  type ShaderTemplateId,
  type UnityConnection,
  type UnityProject,
  type VariantCheck,
} from "@clerin/shader-language-server/protocol";
import { Dashboard } from "./dashboard";
import { DashboardView } from "./dashboard-view";
import { EditorKeywords } from "./editor-keywords";
import { FileViews } from "./file-views";
import { fileIcons } from "./file-icons";
import { FilesView } from "./files-view";
import { FileFinder } from "./find-file";
import { SHOW_SYMBOL, SymbolFinder } from "./find-symbol";
import { GRAPH_SCRIPT, graphTabs } from "./graph-tabs";
import { dimInactiveCode, dimsInactiveCode, InactiveCode } from "./inactive-code";
import { IncludeGraphs } from "./include-graphs";
import { IncludesView } from "./includes-view";
import { KeywordNames } from "./keyword-names";
import { NEW_SHADER, NewShader } from "./new-shader";
import { OPEN_FILE_PROJECT, openFileProject } from "./open-file";
import type { PageMessage } from "./page";
import { PreprocessedDocuments } from "./preprocessed";
import { Preview } from "./preview";
import { PreviewCommands } from "./preview-commands";
import { ContextModel } from "./shader-context";
import { ShaderPanel } from "./shader-panel";
import { StatusItems } from "./status-items";
import { symbolTabs } from "./symbols-page";
import { GraphShaders } from "./graph-shaders";
import { Problems } from "./problems";
import { connectUnity } from "./unity-package";
import { UnityWelcome } from "./unity-welcome";
import { VariantReports } from "./variant-report";

// Shader files on disk and the shaders Unity makes of graphs, in the languages VS Code gives them: `hlsl` (.hlsl,
// .hlsli, .hlslinc, .cginc, .compute, and files the server leaves alone, such as .fx
// and the ray tracing shaders this extension adds) and `shaderlab` (.shader).
// Other Unity extensions, Microsoft's too, give the files a language of their
// own: the manifest's `files.associations` go before those.
// Plain filters, which both the client library and VS Code's API take.
const SHADER_DOCUMENTS: { scheme: string; language: string }[] = [
  { scheme: "file", language: "hlsl" },
  { scheme: "file", language: "shaderlab" },
  { scheme: GRAPH_SCHEME, language: "shaderlab" },
];
const shaderDocument = (document: TextDocument) => SHADER_DOCUMENTS.some(({ language }) => language === document.languageId);

let client: LanguageClient | undefined;

export async function activate(context: ExtensionContext): Promise<void> {
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));
  const serverOptions: ServerOptions = { module: serverModule, transport: TransportKind.ipc };
  const storage = context.storageUri ?? context.globalStorageUri;
  const clientOptions: LanguageClientOptions = {
    documentSelector: [...SHADER_DOCUMENTS, { scheme: "file", language: "csharp" }, { scheme: "file", pattern: "**/*.mat" }],
    middleware: {
      handleDiagnostics: (uri, diagnostics, next) => problems.received(uri, diagnostics, next),
      // Asset buffers feed the index. The shader-specific providers must not
      // compete with the language service that owns C# or YAML.
      provideDocumentSemanticTokens: (document, token, next) => shaderDocument(document) ? next(document, token) : undefined,
      provideDocumentSymbols: (document, token, next) => shaderDocument(document) ? next(document, token) : undefined,
      provideFoldingRanges: (document, options, token, next) => shaderDocument(document) ? next(document, options, token) : undefined,
      provideSignatureHelp: (document, position, options, token, next) =>
        shaderDocument(document) ? next(document, position, options, token) : undefined,
      provideInlayHints: (document, range, token, next) => shaderDocument(document) ? next(document, range, token) : undefined,
      provideHover: (document, position, token, next) =>
        shaderDocument(document) || document.languageId === "csharp" ? next(document, position, token) : undefined,
      provideDeclaration: (document, position, token, next) => shaderDocument(document) ? next(document, position, token) : undefined,
      prepareCallHierarchy: (document, position, token, next) =>
        shaderDocument(document) ? next(document, position, token) : undefined,
      provideCodeActions: (document, range, options, token, next) =>
        shaderDocument(document) ? next(document, range, options, token) : undefined,
    },
    markdown: { isTrusted: { enabledCommands: ["unityShader.openPreprocessed", SHOW_SYMBOL] } },
    // Asked at each start: a server that takes over goes on with the last preview.
    initializationOptions: () => ({
      indexStoragePath: storage.scheme === "file" ? path.join(storage.fsPath, "project-index") : undefined,
      indexStatus: true,
      searchScope: true,
      variantChecks: true,
      shaderFiles: true,
      unityConnection: true,
      preprocessedLink: l10n.t("Show in the preprocessed output"),
      symbolLink: l10n.t("Details"),
      candidatesNote: l10n.t("Not declared in what this file reads here. The project has these with the same name:"),
      preview: preview.state,
    } satisfies ServerInitialization),
  };
  const problems = new Problems(() => languageClient);
  const languageClient = new LanguageClient("unityShader", "Shader IntelliSense for Unity", serverOptions, clientOptions);
  client = languageClient;
  const preview = new Preview(languageClient, context.workspaceState);
  const fileViews = new FileViews();
  const inactiveCode = new InactiveCode(languageClient, fileViews);
  const model = new ContextModel(languageClient, SHADER_DOCUMENTS);
  const statusItems = new StatusItems(model, SHADER_DOCUMENTS);
  const shaderPanel = new ShaderPanel(languageClient, model, preview, problems, context.workspaceState);
  const fileIcon = fileIcons(context.extensionUri);
  const dashboardView = new DashboardView();
  const filesView = new FilesView(languageClient, fileIcon);
  const includeGraphs = new IncludeGraphs(languageClient, model);
  const includesView = new IncludesView(includeGraphs, model, fileIcon);
  const tabIcon = Uri.joinPath(context.extensionUri, "media", "tab.svg");
  const graphScript = Uri.joinPath(context.extensionUri, ...GRAPH_SCRIPT);
  const graphs = graphTabs(includeGraphs, model, context.workspaceState, graphScript, tabIcon);
  const symbols = symbolTabs(languageClient, model, context.workspaceState, tabIcon);
  const dashboard = new Dashboard(languageClient, model, {
    problems, graphs: includeGraphs, memory: context.workspaceState, user: context.globalState, script: graphScript, icon: tabIcon, detachGraph: (start) => graphs.open(start), detachSymbols: (start) => symbols.open(start),
  });
  const graphShaders = new GraphShaders(languageClient, context.workspaceState);
  const unityWelcome = new UnityWelcome(model, dashboard, context.workspaceState);
  const symbolFinder = new SymbolFinder(languageClient, model);
  const fileFinder = new FileFinder(filesView);
  const newShader = new NewShader(languageClient, model);
  const variantReports = new VariantReports(languageClient, model, SHADER_DOCUMENTS, tabIcon);
  context.subscriptions.push(
    fileViews,
    problems,
    inactiveCode,
    new KeywordNames(fileViews),
    new EditorKeywords(languageClient, fileViews, SHADER_DOCUMENTS),
    preview,
    model,
    statusItems,
    dashboardView,
    filesView,
    shaderPanel,
    includeGraphs,
    includesView,
    graphs,
    symbols,
    dashboard,
    graphShaders,
    unityWelcome,
    symbolFinder,
    fileFinder,
    variantReports,
    new PreviewCommands(languageClient, model, preview),
    new PreprocessedDocuments(languageClient, SHADER_DOCUMENTS),
    languageClient.onDidChangeState(({ newState }) => {
      if (newState === State.Stopped) {
        model.clear();
        problems.clear();
        includeGraphs.clear();
        filesView.stopped();
        dashboard.clear();
        variantReports.clear();
      } else if (newState === State.Running) {
        preview.restarted();
        model.readProjects();
        model.refresh();
        filesView.started();
      }
    }),
    // A method has one handler: it hands each view to all.
    languageClient.onNotification(FILE_VIEW_NOTIFICATION, (view: FileViewParams) => {
      fileViews.set(view);
      model.viewed(view.uri, view.version);
    }),
    languageClient.onNotification(SHADER_FILES_NOTIFICATION, () => {
      filesView.refresh();
      dashboard.filesChanged();
    }),
    languageClient.onNotification(INDEX_STATUS_NOTIFICATION, (status: IndexStatus) => model.indexed(status)),
    languageClient.onNotification(UNITY_CONNECTION_NOTIFICATION, (connection: UnityConnection) => {
      unityWelcome.connected(connection);
      graphShaders.connected(connection);
      model.unityConnected(connection);
      variantReports.redraw();
    }),
    languageClient.onNotification(VARIANT_CHECK_NOTIFICATION, (check: VariantCheck) => {
      model.variantChecked(check);
      variantReports.checked(check);
    }),
    languageClient.onNotification(PREVIEW_NOTIFICATION, (change: PreviewNotification) => {
      preview.notified(change);
      model.refresh();
    }),
    languageClient.onNotification(SEARCH_SCOPE_NOTIFICATION, (scope: SearchScope) => statusItems.searched(scope)),
    commands.registerCommand(NEW_SHADER, (near?: unknown, template?: ShaderTemplateId) => newShader.create(near, template)),
    commands.registerCommand("unityShader.connectUnity", () => connectUnity(context.extension.packageJSON)),
    // For a bug report: what the server knows of the active shader file, in an untitled editor.
    commands.registerCommand("unityShader.showAnalysisState", async (file?: string) => {
      const uri = file ?? window.activeTextEditor?.document.uri.toString();
      if (!uri) return;
      const content = await languageClient.sendRequest<string>(DEBUG_DUMP_REQUEST, { uri } satisfies DebugDumpParams);
      await window.showTextDocument(await workspace.openTextDocument({ content }));
    }),
  );
  // Not in the command palette. The hints, actions and hovers in the editor run
  // the first; the e2e tests ask through the others what the server holds and
  // what is shown, and use the sidebar as its page does.
  context.subscriptions.push(
    commands.registerCommand("unityShader.toggleInactiveCode", () => dimInactiveCode(!dimsInactiveCode())),
    commands.registerCommand("unityShader.toggleProblems", () => problems.show(!problems.shown)),
    commands.registerCommand("unityShader.showShaderPanel", (options?: { preserveFocus: boolean }) => shaderPanel.show(options)),
    commands.registerCommand("unityShader.changePreview", (change: PreviewChange, document?: SetPreviewParams["document"]) => preview.change(change, document)),
    commands.registerCommand(OPEN_FILE_PROJECT, () => model.elsewhere && openFileProject(model.elsewhere)),
    commands.registerCommand("unityShader.showLog", () => languageClient.outputChannel.show(true)),
    commands.registerCommand("unityShader.serverStatus", () => languageClient.sendRequest<ServerStatus>(SERVER_STATUS_REQUEST)),
    commands.registerCommand("unityShader.projects", () => languageClient.sendRequest<UnityProject[]>(PROJECTS_REQUEST)),
    commands.registerCommand("unityShader.projectIndex", (projectRoot: string) =>
      languageClient.sendRequest<ProjectIndexSummary | null>(PROJECT_INDEX_REQUEST, { projectRoot } satisfies ProjectIndexParams),
    ),
    commands.registerCommand("unityShader.documentAnalysis", (uri: string) =>
      languageClient.sendRequest<DocumentAnalysis>(DOCUMENT_ANALYSIS_REQUEST, { uri } satisfies DocumentAnalysisParams),
    ),
    commands.registerCommand("unityShader.inactiveCode", (uri: string) => inactiveCode.drawnOver(uri)),
    commands.registerCommand("unityShader.statusItems", () => statusItems.shown()),
    commands.registerCommand("unityShader.variantReports", (message?: PageMessage) => variantReports.shown(message)),
    commands.registerCommand("unityShader.sidebar", (message?: PageMessage) => {
      if (message) shaderPanel.received(message);
      return { dashboard: dashboardView.shown(), files: filesView.shown(), shader: shaderPanel.shown(), includes: includesView.shown() };
    }),
    commands.registerCommand("unityShader.dashboard", (message?: PageMessage) => {
      if (message) dashboard.received(message);
      return dashboard.shown();
    }),
    commands.registerCommand("unityShader.graphTabs", (index?: number, message?: PageMessage) => graphs.shown(index, message)),
    commands.registerCommand("unityShader.symbolTabs", (index?: number, message?: PageMessage) => symbols.shown(index, message)),
    commands.registerCommand("unityShader.symbolFinder", (query?: string) => symbolFinder.shown(query)),
    commands.registerCommand("unityShader.fileFinder", (query?: string) => fileFinder.shown(query)),
  );
  await languageClient.start();
}

export function deactivate(): Promise<void> | undefined {
  return client?.stop();
}
