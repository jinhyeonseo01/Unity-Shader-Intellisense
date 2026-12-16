// The language server's entry point. VS Code (apps/vscode) starts it as a Node
// process; another editor can start it the same way and pick the transport on
// the command line (--stdio, --node-ipc or --socket).
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createConnection,
  DidChangeConfigurationNotification,
  DidChangeWatchedFilesNotification,
  FileChangeType,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  type ClientCapabilities,
  type TextDocumentIdentifier,
  type WorkspaceFolder,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
  DEBUG_DUMP_REQUEST,
  DOCUMENT_ANALYSIS_REQUEST,
  FILE_VIEW_CAPABILITY,
  FILE_VIEW_NOTIFICATION,
  PROJECTS_REQUEST,
  SERVER_STATUS_REQUEST,
  type DebugDumpParams,
  type DocumentAnalysis,
  type DocumentAnalysisParams,
  type ServerStatus,
  type UnityProject,
} from "./protocol";
import { completion, COMPLETION_TRIGGERS, signatureHelp, SIGNATURE_TRIGGERS } from "./features/completion";
import { debugDump } from "./features/debug-dump";
import { documentSymbols } from "./features/document-symbols";
import { unresolvedSeverity, type UnresolvedSeverity } from "./features/file-view";
import { hover } from "./features/hover";
import { declaration, definition } from "./features/navigation";
import { SEMANTIC_TOKENS_LEGEND, semanticTokens } from "./features/semantic-tokens";
import { DocumentViews } from "./document-views";
import { ProjectAnalyses, type DocumentContext } from "./project/project-analyses";
import { findUnityProjects, readUnityProject } from "./project/unity-project";

const connection = createConnection(ProposedFeatures.all);
// The open documents, kept equal to the editor's buffers by incremental edits.
const documents = new TextDocuments(TextDocument);

// The files whose change can change a project: its version, what it asks for,
// what Unity resolved, and the packages Unity unpacks after a fresh clone.
const PROJECT_FILES = [
  "**/ProjectSettings/ProjectVersion.txt",
  "**/Packages/manifest.json",
  "**/Packages/packages-lock.json",
  "**/Library/PackageCache/*/package.json",
];
// The shader sources Unity compiles and includes. A change to one on disk
// reaches the analyses that read it; a change to any other watched file is a
// project change.
const SOURCE_EXTENSIONS = ["shader", "compute", "hlsl", "hlsli", "cginc"];
const isSourceFile = (uri: string) => SOURCE_EXTENSIONS.includes(path.extname(uri).slice(1).toLowerCase());

let capabilities: ClientCapabilities = {};
let workspaceFolders: string[] = [];
// Read when first asked for, and again after a change; Unity rewrites many
// files at once when it resolves packages, and this reads them once after.
let projects: Promise<UnityProject[]> | undefined;
// Built on the projects as last read, with the documents open then.
let analyses: Promise<ProjectAnalyses> | undefined;
// Made at initialization, when the client's capabilities are known.
let views: DocumentViews | undefined;
// Views are made once the changes pause this long, as typing does between words.
const VIEW_DELAY_MS = 300;

function folderPaths(folders: WorkspaceFolder[] | null | undefined): string[] {
  return (folders ?? []).filter((folder) => folder.uri.startsWith("file:")).map((folder) => fileURLToPath(folder.uri));
}

async function editorPathSetting(projectRoot: string): Promise<string | null> {
  if (!capabilities.workspace?.configuration) return null;
  const value: unknown = await connection.workspace.getConfiguration({
    scopeUri: pathToFileURL(projectRoot).href,
    section: "unityShader.editorPath",
  });
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

// Read for each view; a change of it reaches the views through
// `onDidChangeConfiguration`, which sends them all again.
async function unresolvedSetting(uri: string): Promise<UnresolvedSeverity> {
  if (!capabilities.workspace?.configuration) return unresolvedSeverity(undefined);
  return unresolvedSeverity(await connection.workspace.getConfiguration({ scopeUri: uri, section: "unityShader.diagnostics.unresolved" }));
}

async function readProjects(): Promise<UnityProject[]> {
  const host = { platform: process.platform, env: process.env, home: os.homedir() };
  return Promise.all(
    findUnityProjects(workspaceFolders).map(async (root) => readUnityProject(root, await editorPathSetting(root), host)),
  );
}

function currentProjects(): Promise<UnityProject[]> {
  if (!projects) {
    const reading = readProjects();
    projects = reading;
    // A read that failed is tried again at the next request.
    reading.catch(() => {
      if (projects === reading) projects = undefined;
    });
  }
  return projects;
}

function currentAnalyses(): Promise<ProjectAnalyses> {
  if (!analyses) {
    const building = currentProjects().then((list) => {
      const built = new ProjectAnalyses(list, process.platform);
      for (const document of documents.all()) built.setDocument(document.uri, document.getText(), document.version);
      return built;
    });
    analyses = building;
    building.catch(() => {
      if (analyses === building) analyses = undefined;
    });
  }
  return analyses;
}

function projectsChanged(): void {
  projects = undefined;
  analyses = undefined;
  views?.projectsChanged();
}

// A change applies to the analyses if they are built or being built; analyses
// built later read the documents and the disk as they are then.
function whenAnalyzed(change: (built: ProjectAnalyses) => void): void {
  analyses?.then(change, () => undefined);
}

// A question about an open document, answered where it is analyzed; `none`
// for a document in no Unity project. Edits reach the analyses before a
// question that follows them: both wait on the same promise, in order.
function aboutDocument<P extends { textDocument: TextDocumentIdentifier }, R>(answer: (context: DocumentContext, params: P) => Promise<R>, none: R) {
  return async (params: P): Promise<R> => {
    const context = await (await currentAnalyses()).documentContext(params.textDocument.uri);
    return context ? answer(context, params) : none;
  };
}

connection.onInitialize((params) => {
  const client = params.clientInfo ? `${params.clientInfo.name} ${params.clientInfo.version ?? ""}`.trim() : "an LSP client";
  connection.console.info(`Started for ${client} on Node ${process.version}.`);
  capabilities = params.capabilities;
  // A client without workspace folders sends only the folder it opened.
  workspaceFolders = folderPaths(params.workspaceFolders ?? (params.rootUri ? [{ uri: params.rootUri, name: "" }] : []));
  const experimental = capabilities.experimental as Record<string, unknown> | undefined;
  views = new DocumentViews(
    currentAnalyses,
    documents,
    {
      diagnostics: (published) => void connection.sendDiagnostics(published),
      fileView: (view) => void connection.sendNotification(FILE_VIEW_NOTIFICATION, view),
      refreshSemanticTokens: () => {
        if (capabilities.workspace?.semanticTokens?.refreshSupport) void connection.languages.semanticTokens.refresh();
      },
      error: (message) => connection.console.error(message),
    },
    { fileView: experimental?.[FILE_VIEW_CAPABILITY] === true, delayMs: VIEW_DELAY_MS, unresolved: unresolvedSetting },
  );
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      definitionProvider: true,
      declarationProvider: true,
      hoverProvider: true,
      completionProvider: { triggerCharacters: COMPLETION_TRIGGERS },
      signatureHelpProvider: { triggerCharacters: SIGNATURE_TRIGGERS },
      documentSymbolProvider: true,
      semanticTokensProvider: { legend: SEMANTIC_TOKENS_LEGEND, full: true },
      workspace: { workspaceFolders: { supported: true, changeNotifications: true } },
    },
  };
});

connection.onInitialized(() => {
  if (capabilities.workspace?.didChangeWatchedFiles?.dynamicRegistration) {
    void connection.client.register(DidChangeWatchedFilesNotification.type, {
      watchers: [...PROJECT_FILES, `**/*.{${SOURCE_EXTENSIONS.join(",")}}`].map((globPattern) => ({ globPattern })),
    });
  }
  // The settings the server reads; the others are the client's own.
  if (capabilities.workspace?.didChangeConfiguration?.dynamicRegistration) {
    const section = ["unityShader.editorPath", "unityShader.diagnostics.unresolved"];
    void connection.client.register(DidChangeConfigurationNotification.type, { section });
  }
  if (capabilities.workspace?.workspaceFolders) {
    connection.workspace.onDidChangeWorkspaceFolders(async () => {
      workspaceFolders = folderPaths(await connection.workspace.getWorkspaceFolders());
      projectsChanged();
    });
  }
});

connection.onDidChangeWatchedFiles(({ changes }) => {
  if (changes.every((change) => isSourceFile(change.uri))) {
    whenAnalyzed((built) => changes.forEach((change) => built.fileChanged(change.uri)));
    // An open document is analyzed from its buffer, so saving it changes nothing.
    for (const change of changes) {
      if (!documents.get(change.uri)) views?.changed(change.uri, change.type !== FileChangeType.Changed);
    }
  } else {
    projectsChanged();
  }
});
// Either setting: the projects are read again, and every view is sent again.
connection.onDidChangeConfiguration(projectsChanged);

documents.onDidOpen(({ document }) => views?.changed(document.uri, true));
documents.onDidChangeContent(({ document }) => {
  whenAnalyzed((built) => built.setDocument(document.uri, document.getText(), document.version));
  views?.changed(document.uri);
});
documents.onDidClose(({ document }) => {
  whenAnalyzed((built) => built.closeDocument(document.uri));
  views?.closed(document.uri);
});

connection.onDefinition(aboutDocument((context, { position }) => definition(context, position), []));
connection.onDeclaration(aboutDocument((context, { position }) => declaration(context, position), []));
connection.onHover(aboutDocument((context, { position }) => hover(context, position), null));
connection.onCompletion(aboutDocument((context, { position }) => completion(context, position), []));
connection.onSignatureHelp(aboutDocument((context, { position }) => signatureHelp(context, position), null));
connection.onDocumentSymbol(aboutDocument((context) => documentSymbols(context), []));
connection.languages.semanticTokens.on(aboutDocument((context) => semanticTokens(context), { data: [] }));

connection.onRequest(PROJECTS_REQUEST, currentProjects);

connection.onRequest(
  DEBUG_DUMP_REQUEST,
  async ({ uri }: DebugDumpParams): Promise<string> => debugDump(await currentAnalyses(), await currentProjects(), uri),
);

connection.onRequest(
  DOCUMENT_ANALYSIS_REQUEST,
  async ({ uri }: DocumentAnalysisParams): Promise<DocumentAnalysis> => (await currentAnalyses()).documentAnalysis(uri),
);

connection.onRequest(SERVER_STATUS_REQUEST, (): ServerStatus => ({
  documents: documents.all().map((document) => ({ uri: document.uri, version: document.version })),
}));

documents.listen(connection);
connection.listen();
