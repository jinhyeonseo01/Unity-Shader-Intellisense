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
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  type ClientCapabilities,
  type WorkspaceFolder,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
  DOCUMENT_ANALYSIS_REQUEST,
  PROJECTS_REQUEST,
  SERVER_STATUS_REQUEST,
  type DocumentAnalysis,
  type DocumentAnalysisParams,
  type ServerStatus,
  type UnityProject,
} from "./protocol";
import { ProjectAnalyses } from "./project/project-analyses";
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
}

// A change applies to the analyses if they are built or being built; analyses
// built later read the documents and the disk as they are then.
function whenAnalyzed(change: (built: ProjectAnalyses) => void): void {
  analyses?.then(change, () => undefined);
}

connection.onInitialize((params) => {
  const client = params.clientInfo ? `${params.clientInfo.name} ${params.clientInfo.version ?? ""}`.trim() : "an LSP client";
  connection.console.info(`Started for ${client} on Node ${process.version}.`);
  capabilities = params.capabilities;
  // A client without workspace folders sends only the folder it opened.
  workspaceFolders = folderPaths(params.workspaceFolders ?? (params.rootUri ? [{ uri: params.rootUri, name: "" }] : []));
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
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
  if (capabilities.workspace?.didChangeConfiguration?.dynamicRegistration) {
    void connection.client.register(DidChangeConfigurationNotification.type, { section: "unityShader" });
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
  } else {
    projectsChanged();
  }
});
connection.onDidChangeConfiguration(projectsChanged);

documents.onDidChangeContent(({ document }) => {
  whenAnalyzed((built) => built.setDocument(document.uri, document.getText(), document.version));
});
documents.onDidClose(({ document }) => {
  whenAnalyzed((built) => built.closeDocument(document.uri));
});

connection.onRequest(PROJECTS_REQUEST, currentProjects);

connection.onRequest(
  DOCUMENT_ANALYSIS_REQUEST,
  async ({ uri }: DocumentAnalysisParams): Promise<DocumentAnalysis> => (await currentAnalyses()).documentAnalysis(uri),
);

connection.onRequest(SERVER_STATUS_REQUEST, (): ServerStatus => ({
  documents: documents.all().map((document) => ({ uri: document.uri, version: document.version })),
}));

documents.listen(connection);
connection.listen();
