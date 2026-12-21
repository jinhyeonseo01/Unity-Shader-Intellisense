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
  PROJECT_INDEX_REQUEST,
  PROJECTS_REQUEST,
  SEARCH_SCOPE_NOTIFICATION,
  SERVER_STATUS_REQUEST,
  type DebugDumpParams,
  type DocumentAnalysis,
  type DocumentAnalysisParams,
  type FileViewParams,
  type IndexStatus,
  type ProjectIndexParams,
  type ProjectIndexSummary,
  type SearchScope,
  type ServerStatus,
  type ServerInitialization,
  type UnityProject,
} from "@clerin/shader-language-server/protocol";
import { InactiveCode } from "./inactive-code";
import { StatusItems } from "./status-items";

// Shader files on disk, in the languages VS Code gives them: `hlsl` (.hlsl,
// .hlsli, .cginc, .compute, and files the server leaves alone, such as .fx
// and the ray tracing shaders this extension adds) and `shaderlab` (.shader).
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
    initializationOptions: {
      indexStoragePath: storage.scheme === "file" ? path.join(storage.fsPath, "project-index") : undefined,
      indexStatus: true,
      searchScope: true,
    } satisfies ServerInitialization,
  };
  const languageClient = new LanguageClient("unityShader", "Shader IntelliSense for Unity", serverOptions, clientOptions);
  client = languageClient;
  const inactiveCode = new InactiveCode(languageClient);
  const statusItems = new StatusItems(languageClient, SHADER_DOCUMENTS);
  context.subscriptions.push(
    inactiveCode,
    statusItems,
    languageClient.onDidChangeState(({ newState }) => {
      if (newState === State.Stopped) statusItems.clearIndexes();
    }),
    // A method has one handler: it hands each view to both.
    languageClient.onNotification(FILE_VIEW_NOTIFICATION, (view: FileViewParams) => {
      inactiveCode.show(view);
      statusItems.viewed(view.uri, view.version);
    }),
    languageClient.onNotification(INDEX_STATUS_NOTIFICATION, (status: IndexStatus) => statusItems.indexed(status)),
    languageClient.onNotification(SEARCH_SCOPE_NOTIFICATION, (scope: SearchScope) => statusItems.searched(scope)),
    // For a bug report: what the server knows of the active shader file, in an untitled editor.
    commands.registerCommand("unityShader.showAnalysisState", async () => {
      const document = window.activeTextEditor?.document;
      if (!document) return;
      const content = await languageClient.sendRequest<string>(DEBUG_DUMP_REQUEST, { uri: document.uri.toString() } satisfies DebugDumpParams);
      await window.showTextDocument(await workspace.openTextDocument({ content }));
    }),
  );
  // Not in the command palette: the e2e tests ask through these what the server holds.
  context.subscriptions.push(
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
  );
  await languageClient.start();
  statusItems.refresh();
}

export function deactivate(): Promise<void> | undefined {
  return client?.stop();
}
