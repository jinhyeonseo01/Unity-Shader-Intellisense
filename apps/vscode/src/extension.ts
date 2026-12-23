// Starts the language server (libs/language-server, bundled as dist/server.js)
// for the shader files VS Code opens, and connects the editor to it. The
// client's output channel, named after it, shows what the server logs.
import * as path from "node:path";
import { commands, window, workspace, type ExtensionContext, type TextDocument } from "vscode";
import { LanguageClient, State, TransportKind, type LanguageClientOptions, type ServerOptions } from "vscode-languageclient/node";
import {
  DEBUG_DUMP_REQUEST,
  DOCUMENT_ANALYSIS_REQUEST,
  FILE_VIEW_NOTIFICATION,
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
  type UnityConnection,
  type UnityProject,
  type VariantCheck,
} from "@clerin/shader-language-server/protocol";
import { EditorKeywords } from "./editor-keywords";
import { FileViews } from "./file-views";
import { FilesView } from "./files-view";
import { dimInactiveCode, dimsInactiveCode, InactiveCode } from "./inactive-code";
import { KeywordNames } from "./keyword-names";
import type { PageMessage } from "./page";
import { Preview } from "./preview";
import { PreviewCommands } from "./preview-commands";
import { ResourcesView } from "./resources-view";
import { ContextModel } from "./shader-context";
import { ShaderPanel } from "./shader-panel";
import { StatusItems } from "./status-items";
import { connectUnity } from "./unity-package";
import { VariantReports } from "./variant-report";

// Shader files on disk, in the languages VS Code gives them: `hlsl` (.hlsl,
// .hlsli, .cginc, .compute, and files the server leaves alone, such as .fx
// and the ray tracing shaders this extension adds) and `shaderlab` (.shader).
// Other Unity extensions, Microsoft's too, give the files a language of their
// own: the manifest's `files.associations` go before those.
// Plain filters, which both the client library and VS Code's API take.
const SHADER_DOCUMENTS: { scheme: string; language: string }[] = [
  { scheme: "file", language: "hlsl" },
  { scheme: "file", language: "shaderlab" },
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
      // Asset buffers feed the index. The shader-specific providers must not
      // compete with the language service that owns C# or YAML.
      provideDocumentSemanticTokens: (document, token, next) => shaderDocument(document) ? next(document, token) : undefined,
      provideDocumentSymbols: (document, token, next) => shaderDocument(document) ? next(document, token) : undefined,
      provideFoldingRanges: (document, options, token, next) => shaderDocument(document) ? next(document, options, token) : undefined,
      provideSignatureHelp: (document, position, options, token, next) =>
        shaderDocument(document) ? next(document, position, options, token) : undefined,
      provideHover: (document, position, token, next) => shaderDocument(document) ? next(document, position, token) : undefined,
      provideDeclaration: (document, position, token, next) => shaderDocument(document) ? next(document, position, token) : undefined,
      prepareCallHierarchy: (document, position, token, next) =>
        shaderDocument(document) ? next(document, position, token) : undefined,
      provideCodeActions: (document, range, options, token, next) =>
        shaderDocument(document) ? next(document, range, options, token) : undefined,
    },
    // Asked at each start: a server that takes over goes on with the last preview.
    initializationOptions: () => ({
      indexStoragePath: storage.scheme === "file" ? path.join(storage.fsPath, "project-index") : undefined,
      indexStatus: true,
      searchScope: true,
      variantChecks: true,
      shaderFiles: true,
      unityConnection: true,
      preview: preview.state,
    } satisfies ServerInitialization),
  };
  const languageClient = new LanguageClient("unityShader", "Shader IntelliSense for Unity", serverOptions, clientOptions);
  client = languageClient;
  const preview = new Preview(languageClient, context.workspaceState);
  const fileViews = new FileViews();
  const inactiveCode = new InactiveCode(languageClient, fileViews);
  const model = new ContextModel(languageClient, SHADER_DOCUMENTS);
  const statusItems = new StatusItems(model, SHADER_DOCUMENTS);
  const shaderPanel = new ShaderPanel(languageClient, model, preview, context.workspaceState);
  const filesView = new FilesView(languageClient);
  const resourcesView = new ResourcesView(languageClient, model);
  const variantReports = new VariantReports(languageClient, model.variantChecks, SHADER_DOCUMENTS);
  context.subscriptions.push(
    fileViews,
    inactiveCode,
    new KeywordNames(fileViews),
    new EditorKeywords(languageClient, fileViews, SHADER_DOCUMENTS),
    preview,
    model,
    statusItems,
    filesView,
    shaderPanel,
    resourcesView,
    variantReports,
    new PreviewCommands(languageClient, model, preview),
    languageClient.onDidChangeState(({ newState }) => {
      if (newState === State.Stopped) {
        model.clear();
        filesView.stopped();
        resourcesView.clear();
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
    languageClient.onNotification(SHADER_FILES_NOTIFICATION, () => filesView.refresh()),
    languageClient.onNotification(INDEX_STATUS_NOTIFICATION, (status: IndexStatus) => model.indexed(status)),
    languageClient.onNotification(UNITY_CONNECTION_NOTIFICATION, (connection: UnityConnection) => model.unityConnected(connection)),
    languageClient.onNotification(VARIANT_CHECK_NOTIFICATION, (check: VariantCheck) => {
      model.variantChecked(check);
      variantReports.checked(check);
    }),
    languageClient.onNotification(PREVIEW_NOTIFICATION, (change: PreviewNotification) => {
      preview.notified(change);
      model.refresh();
    }),
    languageClient.onNotification(SEARCH_SCOPE_NOTIFICATION, (scope: SearchScope) => statusItems.searched(scope)),
    commands.registerCommand("unityShader.connectUnity", () => connectUnity(context.extension.packageJSON)),
    // For a bug report: what the server knows of the active shader file, in an untitled editor.
    commands.registerCommand("unityShader.showAnalysisState", async () => {
      const document = window.activeTextEditor?.document;
      if (!document) return;
      const content = await languageClient.sendRequest<string>(DEBUG_DUMP_REQUEST, { uri: document.uri.toString() } satisfies DebugDumpParams);
      await window.showTextDocument(await workspace.openTextDocument({ content }));
    }),
  );
  // Not in the command palette. The hints, actions and hovers in the editor run
  // the first; the e2e tests ask through the others what the server holds and
  // what is shown, and use the sidebar as its page does.
  context.subscriptions.push(
    commands.registerCommand("unityShader.toggleInactiveCode", () => dimInactiveCode(!dimsInactiveCode())),
    commands.registerCommand("unityShader.changePreview", (change: PreviewChange, document?: SetPreviewParams["document"]) => preview.change(change, document)),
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
    commands.registerCommand("unityShader.variantReports", () => variantReports.shown()),
    commands.registerCommand("unityShader.sidebar", (message?: PageMessage) => {
      if (message) shaderPanel.received(message);
      return { files: filesView.shown(), shader: shaderPanel.shown(), resources: { ...resourcesView.shown(), requests: resourcesView.requests } };
    }),
  );
  await languageClient.start();
}

export function deactivate(): Promise<void> | undefined {
  return client?.stop();
}
