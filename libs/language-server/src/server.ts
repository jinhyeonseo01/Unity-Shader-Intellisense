// The language server's entry point. VS Code (apps/vscode) starts it as a Node
// process; another editor can start it the same way and pick the transport on
// the command line (--stdio, --node-ipc or --socket).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getHeapStatistics } from "node:v8";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BulkRegistration,
  createConnection,
  DidChangeConfigurationNotification,
  DidChangeWatchedFilesNotification,
  DocumentFormattingRequest,
  DocumentRangeFormattingRequest,
  FileChangeType,
  ProposedFeatures,
  CodeActionKind,
  MessageType,
  ShowMessageNotification,
  type BulkUnregistration,
  type FileEvent,
  TextDocuments,
  TextDocumentSyncKind,
  type CancellationToken,
  type CallHierarchyItem,
  type ClientCapabilities,
  type Hover,
  type HoverParams,
  type Position,
  type SemanticTokens,
  type SemanticTokensParams,
  type TextDocumentIdentifier,
  type WorkspaceFolder,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { buildShaderTemplateFiles } from "@clerin/shader-engine/shaderlab/shader-templates";
import { KEYWORD_CHOICES, KEYWORD_SECTIONS, UNDECLARED_KEYWORDS } from "@clerin/shader-engine/profile/keyword-catalog";
import {
  CHECK_VARIANTS_NOTIFICATION,
  CLEAR_ANALYSES_REQUEST,
  COMPARE_PREPROCESSED_REQUEST,
  COMPILE_VARIANT_REQUEST,
  CONTEXT_REQUEST,
  DEBUG_DUMP_REQUEST,
  DOCUMENT_ANALYSIS_REQUEST,
  ENTERED_NOTIFICATION,
  ENVIRONMENT_REQUEST,
  FILE_VIEW_CAPABILITY,
  FILE_VIEW_NOTIFICATION,
  GRAPH_SHADER_NOTIFICATION,
  GRAPH_SHADER_REQUEST,
  HOST_CHOICES_REQUEST,
  INCLUDE_GRAPH_REQUEST,
  INCLUDE_TRACE_REQUEST,
  INDEX_STATUS_NOTIFICATION,
  KEYWORD_CATALOG_REQUEST,
  PREPROCESSED_REQUEST,
  PREVIEW_NOTIFICATION,
  PROJECT_INDEX_REQUEST,
  PROJECT_MATERIAL_REQUEST,
  PROJECT_SHADER_MATERIALS_REQUEST,
  PROJECTS_REQUEST,
  REBUILD_INDEX_REQUEST,
  RESOURCE_USAGE_REQUEST,
  SEARCH_SCOPE_NOTIFICATION,
  SELECT_IN_UNITY_REQUEST,
  SERVER_STATUS_REQUEST,
  SET_PREVIEW_REQUEST,
  SHADER_FILES_NOTIFICATION,
  SHADER_FILES_REQUEST,
  SHADER_KEYWORDS_REQUEST,
  SHADER_PASSES_REQUEST,
  SYMBOL_REQUEST,
  SYMBOL_SEARCH_REQUEST,
  TEMPLATE_FILES_REQUEST,
  SKIPPED_BRANCH_REQUEST,
  SKIPPED_BRANCHES_REQUEST,
  UNITY_CONNECTION_NOTIFICATION,
  VARIANT_CHECK_NOTIFICATION,
  VARIANT_REPORT_REQUEST,
  VOLUME_PROFILES_REQUEST,
  type CompileVariantParams,
  type ContextParams,
  type DebugDumpParams,
  type DocumentAnalysis,
  type DocumentAnalysisParams,
  type EnteredParams,
  type EnvironmentForm,
  type EnvironmentParams,
  type GraphShaderParams,
  type HostChoices,
  type HostChoicesParams,
  type IncludeGraph,
  type IncludeGraphParams,
  type IncludeTrace,
  type IncludeTraceParams,
  type IndexStatus,
  type KeywordCatalog,
  type PreprocessedComparison,
  type PreprocessedOutput,
  type PreprocessedParams,
  type PreviewNotification,
  type ProjectIndexParams,
  type ProjectIndexSummary,
  type ProjectMaterialParams,
  type ProjectShaderMaterialsParams,
  type ResourceUsage,
  type SearchScope,
  type SelectInUnityParams,
  type ServerInitialization,
  type ServerStatus,
  type SetPreviewParams,
  type SetPreviewResult,
  type ShaderContext,
  type ShaderFileList,
  type ShaderKeywordsParams,
  type ShaderPass,
  type ShaderPassesParams,
  type SkippedBranch,
  type SkippedBranchesParams,
  type SkippedBranchParams,
  type SymbolDetail,
  type SymbolParams,
  type SymbolSearch,
  type SymbolSearchParams,
  type TemplateFile,
  type TemplateFilesParams,
  type UnityProject,
  type UnityRefusal,
  type VariantReport,
  type VariantReportParams,
  type VolumeProfilesParams,
} from "./protocol";
import { completionUri, projectCompletion, resolveCompletion, COMPLETION_TRIGGERS, signatureHelp, SIGNATURE_TRIGGERS } from "./features/completion";
import { includeActions } from "./features/include-actions";
import { quickFixes } from "./features/quick-fixes";
import { debugDump } from "./features/debug-dump";
import { documentSymbols } from "./features/document-symbols";
import { callEdges, callOrigin, prepareCalls, prepareRename, renameAcrossFiles } from "./features/editing";
import { colorPresentations, documentColors } from "./features/colors";
import { unresolvedSeverity, type UnresolvedSeverity } from "./features/file-view";
import { documentFormatting } from "./features/formatting";
import { hover } from "./features/hover";
import { inlayHints } from "./features/inlay-hints";
import { skippedBranchAt, skippedBranches } from "./features/keywords";
import { candidateHover, candidateLocations } from "./features/name-candidates";
import { declaration, definition } from "./features/navigation";
import { includeGraph, includeTrace } from "./features/include-graph";
import { preprocessedOutput } from "./features/preprocessed";
import { preprocessedComparison } from "./features/preprocessed-comparison";
import { projectReferences, workspaceSymbols } from "./features/project-search";
import { SEMANTIC_TOKENS_LEGEND, semanticTokens } from "./features/semantic-tokens";
import { shaderContext } from "./features/shader-context";
import { symbolDetail, symbolSearch } from "./features/symbols";
import { DocumentViews } from "./document-views";
import { setLanguage } from "./messages";
import { UnityMessages } from "./unity-messages";
import { VariantChecks, variantSetting } from "./variant-checks";
import { answerDocumentRequest } from "./document-request";
import { IndexWorker } from "./indexing/index-worker-client";
import { isBuildVariantsFile } from "./project/build-variants";
import { PROJECT_CACHE_BYTES, ProjectAnalyses, type DocumentContext } from "./project/project-analyses";
import { isCSharpFile, isProjectIndexFile, isSourceFile, normalizedSource, withoutByteOrderMark } from "./project/project-files";
import { PreviewStore } from "./project/preview-store";
import { projectMaterial, projectShaderMaterials } from "./features/materials";
import { completeCSharpNames } from "./features/csharp-names";
import { prepareKeyword, renameKeyword } from "./features/keyword-rename";
import { nameDefinition, nameHover, nameReferences } from "./features/name-uses";
import { inCSharpString } from "./indexing/csharp-lexer";
import { completeShaderName, prepareShaderName, queryShaderName, renameShaderName, shaderNameLocations } from "./features/shader-names";
import { isListedFile, shaderFiles } from "./project/shader-files";
import { readStandaloneFolder, standaloneFolders } from "./project/standalone-folder";
import { UnityBridge, type UnityAnswer, type UnityOperation } from "./project/unity-bridge";
import { findUnityProjects, readUnityProject, type ProjectOptions } from "./project/unity-project";
import { isWatchedFile, WatchedFolders, WATCHERS } from "./project/watched-files";

const connection = createConnection(ProposedFeatures.all);
// Node ends the process otherwise, and with it every feature, for one piece of work in the background.
process.on("unhandledRejection", (error) => connection.console.error(error instanceof Error ? error.stack ?? error.message : String(error)));
// The open documents, kept equal to the editor's buffers by incremental edits.
const documents = new TextDocuments(TextDocument);

let capabilities: ClientCapabilities = {};
const watchesFiles = () => capabilities.workspace?.didChangeWatchedFiles?.dynamicRegistration === true;
const watchedFolders = new WatchedFolders();
let workspaceFolders: string[] = [];
// Read when first asked for, and again after a change; Unity rewrites many
// files at once when it resolves packages, and this reads them once after.
let projects: Promise<UnityProject[]> | undefined;
// Built on the projects as last read, with the documents open then.
let analyses: Promise<ProjectAnalyses<ProjectIndexSummary>> | undefined;
let indexStoragePath: string | undefined;
let reportsIndexStatus = false;
const reportedRoots = new Set<string>();
let reportsSearchScope = false;
let analysisGeneration = 0;
let reportsPreview = false;
let reportsVariantChecks = false;
let reportsShaderFiles = false;
let reportsUnityConnection = false;
// The client draws inactive code itself, and explains it.
let drawsSkipped = false;
let hoverTexts: Pick<ServerInitialization, "preprocessedLink" | "symbolLink" | "candidatesNote"> = {};
// It outlives the analyses: reading the projects again keeps what the user previews.
const preview = new PreviewStore(process.platform, (reach, dropped) => {
  analysisGeneration++;
  void analyses?.then((built) => {
    const reached = documents.all().flatMap(({ uri }) => built.previewReaches(uri, reach) ? [uri] : []);
    views?.contextChanged(reached);
    variantChecks.contextChanged(reached);
  }, () => undefined);
  if (reportsPreview) {
    void connection.sendNotification(PREVIEW_NOTIFICATION, { revision: preview.revision, state: preview.state(), dropped } satisfies PreviewNotification);
  }
});
// It outlives the analyses too: Unity goes on while the projects are read again.
const unity = new UnityBridge(process.platform, {
  changed: (projectRoot, files) => {
    void currentAnalyses().then((built) => {
      const scope = built.indexScope(projectRoot);
      if (scope && files.includes("compile-messages")) void unityMessages.update(scope);
      if (files.includes("shaders")) built.unityImported(projectRoot);
      if (files.includes("shaders")) views?.contextChanged(documents.all().flatMap(({ uri }) => built.nameContext(uri)?.scope.root === projectRoot ? [uri] : []));
      const following = built.selectionChanged(projectRoot);
      if (files.includes("editor") && built.editorChanged(projectRoot)) preview.unityChanged(projectRoot, null);
      else for (const shader of following) preview.unityChanged(projectRoot, shader);
    }, () => undefined);
  },
  connected: (state) => {
    void analyses?.then((built) => built.unityConnected(state.projectRoot), () => undefined);
    if (reportsUnityConnection) void connection.sendNotification(UNITY_CONNECTION_NOTIFICATION, state);
  },
});
const unityMessages = new UnityMessages(process.platform, (projectRoot) => unity.compileMessages(projectRoot), async (...asked) => (await currentAnalyses()).lineBringing(...asked), {
  changed: (uris) => {
    void views?.foundElsewhere(uris);
    variantChecks.unityChanged();
  },
  log: (line) => connection.console.info(line),
});
// Made at initialization, when the client's capabilities are known.
let views: DocumentViews | undefined;
// Views are made once the changes pause this long, as typing does between words.
const VIEW_DELAY_MS = 300;
// Checks under other keywords, with the setting `background`, start after this.
const VARIANT_DELAY_MS = 1500;
const variantChecks = new VariantChecks(currentAnalyses, {
  found: (uris) => void views?.foundElsewhere(uris),
  status: (check) => {
    if (reportsVariantChecks) void connection.sendNotification(VARIANT_CHECK_NOTIFICATION, check);
  },
  log: (line) => connection.console.info(line),
  error: (message) => connection.console.error(message),
}, {
  delayMs: VARIANT_DELAY_MS,
  unity: (projectRoot) => unityMessages.compiled(projectRoot),
  unsaved: unsavedFiles,
  setting: async (uri) => variantSetting(capabilities.workspace?.configuration
    ? await connection.workspace.getConfiguration({ scopeUri: uri, section: "unityShader.diagnostics.variants" }) : undefined),
});

function folderPaths(folders: WorkspaceFolder[] | null | undefined): string[] {
  return (folders ?? []).filter((folder) => folder.uri.startsWith("file:")).map((folder) => fileURLToPath(folder.uri));
}

// The settings for reading a project, in the scope of its folder; null for those outside of every folder.
async function projectOptions(projectRoot: string | null): Promise<ProjectOptions> {
  if (!capabilities.workspace?.configuration) return { editorPath: null, platform: "auto" };
  const scopeUri = projectRoot === null ? undefined : pathToFileURL(projectRoot).href;
  const [editorPath, platform, unifiedRayTracingBackend, indexEnabled, autoInclude, csharp, unityVersion, formatGenerated, onlyUnityFiles]: unknown[] = await connection.workspace.getConfiguration([
    { scopeUri, section: "unityShader.editorPath" },
    { scopeUri, section: "unityShader.platform" },
    { scopeUri, section: "unityShader.unifiedRayTracingBackend" },
    { scopeUri, section: "unityShader.index.enabled" },
    { scopeUri, section: "unityShader.completion.autoInclude" },
    { scopeUri, section: "unityShader.csharp.enabled" },
    { scopeUri, section: "unityShader.standalone.unityVersion" },
    { scopeUri, section: "unityShader.format.generatedCode" },
    { scopeUri, section: "unityShader.onlyUnityFiles" },
  ]);
  return {
    editorPath: typeof editorPath === "string" && editorPath.trim() !== "" ? editorPath.trim() : null,
    platform: typeof platform === "string" ? platform : "auto",
    unifiedRayTracingBackend: unifiedRayTracingBackend === "hardware" ? "hardware" : "compute",
    indexEnabled: indexEnabled !== false,
    autoInclude: autoInclude !== false,
    csharp: csharp !== false,
    unityVersion: typeof unityVersion === "string" && unityVersion.trim() !== "" ? unityVersion.trim() : "auto",
    formatGenerated: formatGenerated !== false,
    onlyUnityFiles: onlyUnityFiles === true,
  };
}

const registersFormatting = () => capabilities.textDocument?.formatting?.dynamicRegistration === true;
let formatting: { offered: string; registered: Promise<BulkUnregistration> | null } = { offered: "[]", registered: null };
let offering: Promise<void> = Promise.resolve();

/** Offers formatting while its setting is on, for shader files alone: an editor asks the user to choose between two formatters of a language. */
function offerFormatting(): void {
  if (!registersFormatting()) return;
  // One after the other, or two could register the same.
  offering = offering.then(async () => {
    const on = !capabilities.workspace?.configuration || await connection.workspace.getConfiguration("unityShader.format.enabled") !== false;
    const documentSelector = on ? await formattedDocuments() : [];
    const offered = JSON.stringify(documentSelector);
    if (offered === formatting.offered) return;
    void formatting.registered?.then((registered) => registered.dispose());
    const registration = BulkRegistration.create();
    registration.add(DocumentFormattingRequest.type, { documentSelector });
    registration.add(DocumentRangeFormattingRequest.type, { documentSelector });
    formatting = { offered, registered: on ? connection.client.register(registration) : null };
  }).catch((error: unknown) => connection.console.error(String(error)));
}

/** Every shader file. While one is left to other extensions the others are named one by one, since a selector cannot leave a file out. */
async function formattedDocuments(): Promise<{ scheme: string; language: string; pattern?: string }[]> {
  const [shaderlab, hlsl] = ["shaderlab", "hlsl"].map((language) => ({ scheme: "file", language }));
  const open = documents.all().filter(({ uri, languageId }) => languageId === "hlsl" && uri.startsWith("file:"));
  const built = open.length ? await currentAnalyses().catch(() => null) : null;
  return !open.some(({ uri }) => built?.leaves(uri)) ? [shaderlab, hlsl]
    : [shaderlab, ...open.filter(({ uri }) => !built!.leaves(uri)).map(({ uri }) => ({ ...hlsl, pattern: fileURLToPath(uri) }))];
}

/** The most memory the analyses of a project may take. */
async function cacheLimit(): Promise<number> {
  const mebibytes: unknown = capabilities.workspace?.configuration ? await connection.workspace.getConfiguration("unityShader.analysis.cacheLimit") : null;
  return typeof mebibytes === "number" && mebibytes > 0 ? mebibytes * 1024 ** 2 : PROJECT_CACHE_BYTES;
}

// Read for each view; a change of it reaches the views through
// `onDidChangeConfiguration`, which sends them all again.
async function unresolvedSetting(uri: string): Promise<UnresolvedSeverity> {
  if (!capabilities.workspace?.configuration) return unresolvedSeverity(undefined);
  return unresolvedSeverity(await connection.workspace.getConfiguration({ scopeUri: uri, section: "unityShader.diagnostics.unresolved" }));
}

const host = { platform: process.platform, env: process.env, home: os.homedir() };

async function readProjects(): Promise<UnityProject[]> {
  const read = await Promise.all(
    findUnityProjects(workspaceFolders).map(async (root) => readUnityProject(root, await projectOptions(root), host)),
  );
  for (const { root, rendering } of read) {
    if (watchesFiles()) watchedFolders.add(root);
    if (!rendering.notice) continue;
    const why = rendering.notice.reason === "binary" ? "is not text-serialized (Asset Serialization is not Force Text)" : "names an asset that is not there";
    const instead = rendering.source === "preset" ? "URP's PC template settings" : "no URP keywords";
    connection.console.warn(`${root}: ${rendering.notice.file} ${why}; its shaders are analyzed with ${instead}.`);
  }
  // After the projects, whose packages can be in such a folder.
  const folders = await Promise.all(standaloneFolders(workspaceFolders, read).map(async (root) => readStandaloneFolder(root, await projectOptions(root), host)));
  await unity.follow(read);
  return [...read, ...folders];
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

function reportIndexStatus(status: IndexStatus): void {
  if (!reportsIndexStatus) return;
  if (status.state === "off") reportedRoots.delete(status.projectRoot);
  else reportedRoots.add(status.projectRoot);
  void connection.sendNotification(INDEX_STATUS_NOTIFICATION, status);
}

function currentAnalyses(): Promise<ProjectAnalyses<ProjectIndexSummary>> {
  if (!analyses) {
    const building = Promise.all([currentProjects(), cacheLimit(), projectOptions(null)]).then(([list, cacheBytes, options]) => {
      const built = new ProjectAnalyses(list, process.platform, cacheBytes, {
        runner: new IndexWorker(path.join(__dirname, "index-worker.js"), indexStoragePath),
        status: (status, previous) => {
          if (analyses !== building) return;
          reportIndexStatus(status);
          if (status.state === "ready" || previous === "ready" || status.state === "failed") {
            views?.contextChanged(documents.all().flatMap(({ uri }) => built.indexAffects(uri, status) ? [uri] : []));
          }
          if (status.state !== previous) variantChecks.indexChanged();
        },
        error: (message) => connection.console.error(message),
      }, preview, unity, (projectRoot, graph) => {
        if (analyses !== building) return;
        const uri = built.graphShaderUri(projectRoot, graph);
        if (uri && documents.get(uri)) void connection.sendNotification(GRAPH_SHADER_NOTIFICATION, { uri } satisfies GraphShaderParams);
        views?.contextChanged(documents.all().flatMap((open) => built.graphReaches(open.uri, projectRoot) ? [open.uri] : []));
      }, { options, host });
      for (const document of documents.all()) built.setDocument(document.uri, document.getText(), document.version);
      if (analyses === building) {
        built.startIndexing();
        void unityMessages.follow(built.indexScopes());
      } else built.dispose();
      return built;
    });
    analyses = building;
    building.catch(() => {
      if (analyses === building) analyses = undefined;
    });
  }
  return analyses;
}

/** A shader file changed on disk. */
function compiledFileChanged(uri: string): void {
  void analyses?.then((built) => unityMessages.fileChanged(built.indexScopes(), fileURLToPath(uri)), () => undefined);
}

function startBackgroundIndex(): void {
  void currentAnalyses().catch((error: unknown) => connection.console.error(String(error)));
}

function disposeAnalyses(): void {
  const previous = analyses;
  analyses = undefined;
  void previous?.then((built) => built.dispose(), () => undefined);
}

function projectsChanged(): void {
  analysisGeneration++;
  projects = undefined;
  disposeAnalyses();
  for (const projectRoot of reportedRoots) reportIndexStatus({ projectRoot, state: "off", done: 0, total: null });
  views?.projectsChanged();
  variantChecks.contextChanged(null);
  shaderFilesChanged();
  startBackgroundIndex();
}

function shaderFilesChanged(): void {
  if (reportsShaderFiles) void connection.sendNotification(SHADER_FILES_NOTIFICATION);
}

// Whether a project as last read took its rendering environment from one of
// the changed files. Projects not read yet will read the files as they are.
async function readByProjects(changes: FileEvent[]): Promise<boolean> {
  const read = await projects?.catch(() => undefined);
  const files = (read ?? []).flatMap((project) => project.rendering.files);
  return changes.some((change) => {
    if (!change.uri.startsWith("file:")) return false;
    const changed = fileURLToPath(change.uri);
    return files.some((file) => path.relative(file, changed) === "");
  });
}

// A change applies to the analyses if they are built or being built; analyses
// built later read the documents and the disk as they are then.
function whenAnalyzed(change: (built: ProjectAnalyses) => void): void {
  analysisGeneration++;
  analyses?.then(change, () => undefined);
}

// Answers from the analyses as they are when asked; a change meanwhile makes the answer obsolete.
function whileCurrent<R>(token: CancellationToken, answer: (built: ProjectAnalyses<ProjectIndexSummary>, current: () => boolean) => Promise<R>): Promise<R> {
  const generation = analysisGeneration;
  return answerDocumentRequest(token, () => analysisGeneration === generation, async (current) => answer(await currentAnalyses(), current));
}

// A question about an open document, answered where it is analyzed; `none`
// for one that is left to other extensions. Edits reach the analyses before a
// question that follows them: both wait on the same promise, in order.
function whereAnalyzed<R>(uri: string, token: CancellationToken, answer: (context: DocumentContext, current: () => boolean) => Promise<R>, none: R): Promise<R> {
  return whileCurrent(token, async (built, current) => {
    if (!current()) return none;
    const context = await built.documentContext(uri, current);
    return context && current() ? answer(context, current) : none;
  });
}

const aboutDocument = <P extends { textDocument: TextDocumentIdentifier }, R>(
  answer: (context: DocumentContext, params: P, current: () => boolean) => Promise<R>, none: R,
) => (params: P, token: CancellationToken): Promise<R> =>
  whereAnalyzed(params.textDocument.uri, token, (context, current) => answer(context, params, current), none);

function reportSearchScope(scope: SearchScope): void {
  if (reportsSearchScope) {
    void connection.sendNotification(SEARCH_SCOPE_NOTIFICATION, scope);
  } else if (scope.state !== "ready") {
    const coverage = scope.total === null ? "the current shader unit only" : `${scope.checked}/${scope.total} ${scope.kind === "symbols" ? "projects" : "units"}`;
    connection.console.info(`Shader ${scope.kind} searched ${coverage} (${scope.state}).`);
  }
}

async function answerSearch<R>(token: CancellationToken,
  answer: (built: ProjectAnalyses, signal: AbortSignal, current: () => boolean) => Promise<R>,
): Promise<R> {
  const cancel = new AbortController();
  const subscription = token.onCancellationRequested(() => cancel.abort());
  try {
    return await whileCurrent(token, (built, current) => answer(built, cancel.signal, current));
  } finally {
    cancel.abort();
    subscription.dispose();
  }
}

async function askUnity(token: CancellationToken, projectRoot: string, operation: UnityOperation): Promise<UnityAnswer> {
  const cancel = new AbortController();
  const subscription = token.onCancellationRequested(() => cancel.abort());
  try {
    return await unity.ask(projectRoot, operation, cancel.signal);
  } finally {
    subscription.dispose();
  }
}

connection.onInitialize((params) => {
  const client = params.clientInfo ? `${params.clientInfo.name} ${params.clientInfo.version ?? ""}`.trim() : "an LSP client";
  connection.console.info(`Started for ${client} on Node ${process.version}.`);
  capabilities = params.capabilities;
  setLanguage(params.locale);
  const initialization = params.initializationOptions as ServerInitialization | undefined;
  const storage = initialization?.indexStoragePath;
  indexStoragePath = typeof storage === "string" && path.isAbsolute(storage) ? storage : undefined;
  reportsSearchScope = initialization?.searchScope === true;
  reportsIndexStatus = initialization?.indexStatus === true;
  reportsPreview = initialization?.preview !== undefined;
  reportsVariantChecks = initialization?.variantChecks === true;
  reportsShaderFiles = initialization?.shaderFiles === true;
  reportsUnityConnection = initialization?.unityConnection === true;
  hoverTexts = { preprocessedLink: initialization?.preprocessedLink, symbolLink: initialization?.symbolLink, candidatesNote: initialization?.candidatesNote };
  preview.restore(initialization?.preview);
  // A client without workspace folders sends only the folder it opened.
  workspaceFolders = folderPaths(params.workspaceFolders ?? (params.rootUri ? [{ uri: params.rootUri, name: "" }] : []));
  const experimental = capabilities.experimental as Record<string, unknown> | undefined;
  drawsSkipped = experimental?.[FILE_VIEW_CAPABILITY] === true;
  views = new DocumentViews(
    currentAnalyses,
    documents,
    {
      diagnostics: (published) => void connection.sendDiagnostics(published),
      fileView: (view) => void connection.sendNotification(FILE_VIEW_NOTIFICATION, view),
      refresh: () => {
        if (capabilities.workspace?.semanticTokens?.refreshSupport) void connection.languages.semanticTokens.refresh();
        if (capabilities.workspace?.inlayHint?.refreshSupport) void connection.languages.inlayHint.refresh();
      },
      error: (message) => connection.console.error(message),
    },
    { fileView: drawsSkipped, delayMs: VIEW_DELAY_MS, unresolved: unresolvedSetting,
      variants: (uri, shown, unresolved, open) => variantChecks.diagnostics(uri, shown, unresolved, open),
      unity: (uri, diagnostics, text) => unityMessages.merged(uri, diagnostics, text) },
  );
  return {
    capabilities: {
      textDocumentSync: { openClose: true, change: TextDocumentSyncKind.Incremental, save: true },
      definitionProvider: true,
      declarationProvider: true,
      referencesProvider: true,
      workspaceSymbolProvider: true,
      hoverProvider: true,
      completionProvider: { triggerCharacters: [...new Set([...COMPLETION_TRIGGERS, '"'])], resolveProvider: true },
      codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] },
      signatureHelpProvider: { triggerCharacters: SIGNATURE_TRIGGERS },
      documentSymbolProvider: true,
      foldingRangeProvider: true,
      inlayHintProvider: true,
      colorProvider: true,
      renameProvider: { prepareProvider: true },
      callHierarchyProvider: true,
      documentFormattingProvider: !registersFormatting(),
      documentRangeFormattingProvider: !registersFormatting(),
      semanticTokensProvider: { legend: SEMANTIC_TOKENS_LEGEND, full: true },
      workspace: { workspaceFolders: { supported: true, changeNotifications: true } },
    },
  };
});

connection.onInitialized(() => {
  if (watchesFiles()) void connection.client.register(DidChangeWatchedFilesNotification.type, { watchers: WATCHERS });
  // The settings the server reads; the others are the client's own.
  if (capabilities.workspace?.didChangeConfiguration?.dynamicRegistration) {
    const section = ["unityShader.editorPath", "unityShader.platform", "unityShader.unifiedRayTracingBackend", "unityShader.diagnostics.unresolved",
      "unityShader.diagnostics.variants", "unityShader.index.enabled", "unityShader.completion.autoInclude", "unityShader.csharp.enabled", "unityShader.standalone.unityVersion", "unityShader.onlyUnityFiles",
      "unityShader.inlayHints.endif", "unityShader.inlayHints.macroTypes", "unityShader.analysis.cacheLimit",
      "unityShader.format.enabled", "unityShader.format.generatedCode"];
    void connection.client.register(DidChangeConfigurationNotification.type, { section });
  }
  if (capabilities.workspace?.workspaceFolders) {
    connection.workspace.onDidChangeWorkspaceFolders(async () => {
      workspaceFolders = folderPaths(await connection.workspace.getWorkspaceFolders());
      projectsChanged();
    });
  }
  offerFormatting();
  startBackgroundIndex();
});
connection.onShutdown(() => {
  variantChecks.dispose();
  unity.dispose();
  disposeAnalyses();
});

// A change on disk to a shader source reaches the analyses that read it; a
// change to any other watched file is a project change, but for assets no
// project read.
async function filesChanged(changes: FileEvent[]): Promise<void> {
  if (!changes.length) return;
  const others = changes.filter((change) => !isProjectIndexFile(change.uri));
  const assets = others.filter((change) => change.uri.endsWith(".asset"));
  if (assets.length < others.length || (assets.length > 0 && (await readByProjects(assets)))) {
    projectsChanged();
    return;
  }
  // Open documents too: a file can be deleted while the editor shows it.
  if (changes.some(({ uri, type }) => type !== FileChangeType.Changed && isListedFile(uri))) shaderFilesChanged();
  const sources = changes.filter((change) => isProjectIndexFile(change.uri) && !documents.get(change.uri));
  for (const { uri } of changes) if (isSourceFile(uri)) compiledFileChanged(uri);
  if (sources.length) whenAnalyzed((built) => {
    sources.forEach((change) => built.fileChanged(change.uri));
    // A material or its .meta can turn on other keywords.
    if (sources.some(({ uri }) => !isSourceFile(uri) && !isCSharpFile(uri))) variantChecks.contextChanged(null);
    for (const { uri } of sources) if (isSourceFile(uri)) variantChecks.diskChanged(uri);
  });
  // An open document is analyzed from its buffer, so saving it changes nothing.
  for (const change of sources) {
    if (isSourceFile(change.uri)) views?.changed(change.uri, change.type !== FileChangeType.Changed);
  }
}
connection.onDidChangeWatchedFiles(async ({ changes }) => {
  // Two watchers can tell of the same file.
  const files = new Map(changes.filter(({ uri }) => isWatchedFile(uri)).map((change) => [`${change.type} ${change.uri}`, change]));
  if (changes.some(({ uri }) => isBuildVariantsFile(uri))) variantChecks.unityChanged();
  await Promise.all([filesChanged([...files.values()]), watchedFolders.filesOf(changes).then(filesChanged)]);
});
// Whichever setting changed: the projects are read again, and every view is sent again.
connection.onDidChangeConfiguration(() => {
  offerFormatting();
  projectsChanged();
});

// Whether a document has the text of its file: opening or closing it then changes nothing that was read.
function sameAsDisk(document: TextDocument): boolean {
  try {
    return normalizedSource(withoutByteOrderMark(fs.readFileSync(fileURLToPath(document.uri), "utf8"))) === normalizedSource(document.getText());
  } catch {
    return false;
  }
}

/** The open shader files Unity would not compile as they are shown. */
function unsavedFiles(): string[] {
  return documents.all().filter((document) => document.uri.startsWith("file:") && isSourceFile(document.uri) && !sameAsDisk(document)).map(({ uri }) => uri);
}

const justOpened = new Set<string>();
documents.onDidOpen(({ document }) => {
  justOpened.add(document.uri);
  views?.changed(document.uri, true);
});
documents.onDidChangeContent(({ document }) => {
  // The first content of a document comes as a change too.
  const opened = justOpened.delete(document.uri);
  if (isSourceFile(document.uri) && !(opened && sameAsDisk(document))) variantChecks.edited(document.uri);
  const { uri, version } = document;
  const text = document.getText();
  whenAnalyzed((built) => built.setDocument(uri, text, version));
  if (opened) offerFormatting();
  views?.changed(document.uri);
});
documents.onDidClose(({ document }) => {
  whenAnalyzed((built) => built.closeDocument(document.uri));
  offerFormatting();
  views?.closed(document.uri);
  if (isSourceFile(document.uri)) variantChecks.closed(document.uri, !sameAsDisk(document));
});
documents.onDidSave(({ document }) => {
  void analyses?.then((built) => built.documentSaved(document.uri), () => undefined);
  if (!isSourceFile(document.uri)) return;
  variantChecks.saved(document.uri);
  void analyses?.then((built) => {
    if (!built.judgeAgain(document.uri, document.getText(), document.version)) return;
    analysisGeneration++;
    views?.contextChanged([document.uri]);
    offerFormatting();
  }, () => undefined);
  // Not every client watches files.
  if (!watchesFiles()) compiledFileChanged(document.uri);
});

/**
 * Whether the place can only be the C# extension's. The editor shows no
 * definition before every extension answered, so a name of C# code must not
 * wait for the index.
 */
function outsideCSharpString({ uri }: TextDocumentIdentifier, position: Position): boolean {
  const document = isCSharpFile(uri) && documents.get(uri);
  return !!document && !inCSharpString(document.getText(), document.offsetAt(position));
}

connection.onDefinition(({ textDocument, position }, token) => answerSearch(token, async (built, signal, current) => {
  if (outsideCSharpString(textDocument, position)) return [];
  const names = built.nameContext(textDocument.uri);
  const named = names && await queryShaderName(built, names, position, "definition", signal, current);
  if (names && named) return shaderNameLocations(names, named, true);
  if (names && isCSharpFile(textDocument.uri)) return nameDefinition(built, names, position, signal, current);
  const context = await built.documentContext(textDocument.uri, current);
  if (!context || !current()) return [];
  const found = await definition(context, position, current);
  return found.length || !current() ? found : candidateLocations(built, context, position, signal, current);
}));
connection.onDeclaration(aboutDocument((context, { position }, current) => declaration(context, position, current), []));
connection.onReferences(({ textDocument, position, context }, token) => answerSearch(token, async (built, signal, current) => {
  if (outsideCSharpString(textDocument, position)) return [];
  const names = built.nameContext(textDocument.uri);
  const named = names && await queryShaderName(built, names, position, "references", signal, current);
  if (names && named) return shaderNameLocations(names, named, context.includeDeclaration);
  if (names && isCSharpFile(textDocument.uri)) return nameReferences(built, names, position, context.includeDeclaration, signal, current);
  const { locations, scope } = await projectReferences(built, textDocument.uri, position, context.includeDeclaration, signal, current);
  if (scope && current()) reportSearchScope(scope);
  return locations;
}));
connection.onWorkspaceSymbol(({ query }, token) => answerSearch(token, async (built, signal, current) => {
  const { symbols, scope } = await workspaceSymbols(built, query, signal);
  if (current()) reportSearchScope(scope);
  return symbols;
}));
const shaderHover = ({ textDocument, position }: HoverParams, token: CancellationToken) => answerSearch(token, async (built, signal, current) => {
  const context = await built.documentContext(textDocument.uri, current);
  if (!context || !current()) return null;
  const known = await hover(context, position, { skippedShown: drawsSkipped, ...hoverTexts }, current);
  // Without a client that says itself what a skipped line depends on, that is all a hover there may have.
  return known && drawsSkipped || !current() ? known : await candidateHover(built, context, position, hoverTexts, signal, current) ?? known;
});
const csharpHover = ({ textDocument, position }: HoverParams, token: CancellationToken) => answerSearch(token, async (built, signal, current) => {
  const names = outsideCSharpString(textDocument, position) ? null : built.nameContext(textDocument.uri);
  return names?.scope.csharp ? nameHover(built, names, position, signal, current) : null;
});
connection.onHover((params, token) => (isCSharpFile(params.textDocument.uri) ? csharpHover : shaderHover)(params, token));
connection.onCompletion(({ textDocument, position, context: request }, token) => answerSearch(token, async (built, signal, current) => {
  if (isCSharpFile(textDocument.uri)) {
    const names = built.nameContext(textDocument.uri, "completion");
    const text = documents.get(textDocument.uri)?.getText();
    if (!names?.scope.csharp || !text?.includes("UnityEngine")) return { items: [], isIncomplete: false };
    const items = /\bShader\b/.test(text) ? await completeShaderName(built, names, position, text, signal, current) : [];
    return items.length ? { items, isIncomplete: false } : completeCSharpNames(built, names, position, text, signal, current);
  }
  const linePrefix = documents.get(textDocument.uri)?.getText({ start: { line: position.line, character: 0 }, end: position }) ?? "";
  if (/\b(?:Fallback|UsePass|Dependency)\b.*"/i.test(linePrefix)) {
    const names = built.nameContext(textDocument.uri, "completion");
    const items = names ? await completeShaderName(built, names, position, documents.get(textDocument.uri)!.getText(), signal, current) : [];
    if (items.length) return { items, isIncomplete: false };
  }
  const context = await built.documentContext(textDocument.uri, current);
  const completes = capabilities.textDocument?.completion;
  return context && current() ? projectCompletion(built, context, position, linePrefix, current, signal, request?.triggerCharacter,
    { ...completes?.completionItem, itemDefaults: completes?.completionList?.itemDefaults }) : { items: [], isIncomplete: false };
}));
// These read the text alone, so they ask first whether the file is Unity's.
const unitysDocument = async (uri: string) => (await currentAnalyses()).leaves(uri) ? undefined : documents.get(uri);
// Asked for with each request, so that a change of it needs no notification, which reads the projects again.
async function maxEmptyLines(scopeUri: string): Promise<number> {
  const value: unknown = capabilities.workspace?.configuration ? await connection.workspace.getConfiguration({ scopeUri, section: "unityShader.format.maxEmptyLines" }) : null;
  return value === 0 || value === 2 ? value : 1;
}
connection.onDocumentFormatting(async ({ textDocument: { uri }, options }) => documentFormatting(await unitysDocument(uri), options, await maxEmptyLines(uri)));
connection.onDocumentRangeFormatting(async ({ textDocument: { uri }, options, range }) => documentFormatting(await unitysDocument(uri), options, await maxEmptyLines(uri), range));
connection.onCompletionResolve((item, token) => {
  const uri = completionUri(item);
  return uri === null ? item : answerSearch(token, async (built, signal, current) => {
    const context = await built.documentContext(uri, current);
    return context && current() ? resolveCompletion(built, context, item, current, signal) : item;
  });
});
connection.languages.inlayHint.on(aboutDocument(async (context, { textDocument: { uri }, range }, current) => inlayHints(context, range,
  capabilities.workspace?.configuration ? await connection.workspace.getConfiguration({ scopeUri: uri, section: "unityShader.inlayHints" }) : undefined, current), []));
connection.onCodeAction(({ textDocument, context: request }, token) => answerSearch(token, async (built, signal, current) => {
  if (!capabilities.workspace?.workspaceEdit?.documentChanges || (request.only && !request.only.includes(CodeActionKind.QuickFix))) return [];
  const version = documents.get(textDocument.uri)?.version;
  if (version === undefined) return [];
  const context = await built.documentContext(textDocument.uri, current);
  if (!context || !current()) return [];
  const answers = await Promise.all([
    quickFixes(context, textDocument.uri, version, request.diagnostics, current),
    includeActions(built, context, textDocument.uri, version, request.diagnostics, signal, current),
  ]);
  return answers.flat();
}));
connection.onDocumentColor(async ({ textDocument }) => documentColors(await unitysDocument(textDocument.uri)));
connection.onColorPresentation(({ textDocument, color, range }) => colorPresentations(documents.get(textDocument.uri), color, range));
connection.onSignatureHelp(aboutDocument((context, { position }, current) => signatureHelp(context, position, current), null));
connection.onDocumentSymbol(aboutDocument((context, _params, current) => documentSymbols(context, current), []));
// Null and not an empty list for these two: the editor then folds by the
// indentation, and takes the tokens of another extension.
connection.onFoldingRanges(aboutDocument(async (context, _params, current) =>
  (await context.service.foldingRanges(context.fileId, current)).map(({ startLine, endLine, kind }) =>
    ({ startLine: startLine - 1, endLine: endLine - 1, kind })), null));
connection.onPrepareRename(({ textDocument, position }, token) => answerSearch(token, async (built, signal, current) => {
  if (outsideCSharpString(textDocument, position)) return null;
  const versioned = capabilities.workspace?.workspaceEdit?.documentChanges === true;
  const names = built.nameContext(textDocument.uri);
  if (names) {
    const named = await prepareShaderName(built, names, position, versioned, signal, current);
    if (named !== undefined) return named;
  }
  if (isCSharpFile(textDocument.uri)) return null;
  const keyword = await prepareKeyword(built, textDocument.uri, position, documents, versioned, signal, current);
  if (keyword) return keyword;
  const context = await built.documentContext(textDocument.uri, current);
  return context && current() ? prepareRename(built, context, position, versioned, current) : null;
}));
connection.onRenameRequest(({ textDocument, position, newName }, token) => answerSearch(token, async (built, signal, current) => {
  if (outsideCSharpString(textDocument, position)) return null;
  const versioned = capabilities.workspace?.workspaceEdit?.documentChanges === true;
  const names = built.nameContext(textDocument.uri);
  if (names) {
    const named = await renameShaderName(built, names, position, newName, documents, versioned, signal, current);
    if (named !== undefined) return named;
  }
  if (isCSharpFile(textDocument.uri)) return null;
  const keyword = await renameKeyword(built, textDocument.uri, position, newName, documents, {
    versioned, annotations: !!capabilities.workspace?.workspaceEdit?.changeAnnotationSupport && capabilities.textDocument?.rename?.honorsChangeAnnotations === true,
    warn: (text) => void connection.sendNotification(ShowMessageNotification.type, { type: MessageType.Warning, message: text }),
  }, signal, current);
  if (keyword !== undefined) return keyword;
  const context = await built.documentContext(textDocument.uri, current);
  return context && current() ? renameAcrossFiles(built, context, textDocument.uri, position, newName, documents,
    versioned, signal, current) : null;
}));
connection.languages.callHierarchy.onPrepare(aboutDocument((context, { textDocument, position }, current) => {
  const version = documents.get(textDocument.uri)?.version;
  return version === undefined ? Promise.resolve([]) : prepareCalls(context, { uri: textDocument.uri, position, version }, current);
}, []));

function callsFor(item: CallHierarchyItem, token: CancellationToken, direction: "incoming" | "outgoing") {
  const origin = callOrigin(item);
  if (!origin) return Promise.resolve([]);
  return whereAnalyzed(origin.uri, token, (context, current) => documents.get(origin.uri)?.version === origin.version
    ? callEdges(context, origin, item, direction, current) : Promise.resolve([]), []);
}
connection.languages.callHierarchy.onIncomingCalls(async ({ item }, token) =>
  (await callsFor(item, token, "incoming")).map(({ node, fromRanges }) => ({ from: node, fromRanges })));
connection.languages.callHierarchy.onOutgoingCalls(async ({ item }, token) =>
  (await callsFor(item, token, "outgoing")).map(({ node, fromRanges }) => ({ to: node, fromRanges })));
connection.languages.semanticTokens.on(aboutDocument<SemanticTokensParams, SemanticTokens | null>((context, _params, current) =>
  semanticTokens(context, current), null) as (params: SemanticTokensParams, token: CancellationToken) => Promise<SemanticTokens>);

connection.onRequest(PROJECTS_REQUEST, async (): Promise<UnityProject[]> => (await currentAnalyses()).unityProjects());
connection.onRequest(SHADER_FILES_REQUEST, async (): Promise<ShaderFileList[]> =>
  Promise.all((await currentProjects()).map((project) => shaderFiles(project, process.platform))));
connection.onRequest(PROJECT_MATERIAL_REQUEST, (params: ProjectMaterialParams, token) =>
  answerSearch(token, (built, signal, current) => projectMaterial(built, params, signal, current)));
connection.onRequest(PROJECT_SHADER_MATERIALS_REQUEST, (params: ProjectShaderMaterialsParams, token) =>
  answerSearch(token, (built, signal, current) => projectShaderMaterials(built, params, signal, current)));

connection.onRequest(SELECT_IN_UNITY_REQUEST, async ({ projectRoot, guid, fileId }: SelectInUnityParams, token): Promise<UnityRefusal | null> =>
  (await askUnity(token, projectRoot, { operation: "select", guid, fileId })).error);
connection.onRequest(GRAPH_SHADER_REQUEST, async ({ uri }: GraphShaderParams): Promise<string | null> => (await currentAnalyses()).graphDocument(uri));
connection.onRequest(VARIANT_REPORT_REQUEST, async ({ uri }: VariantReportParams): Promise<VariantReport | null> =>
  variantChecks.report(uri, await unresolvedSetting(uri)));
connection.onRequest(COMPILE_VARIANT_REQUEST, (params: CompileVariantParams, token): Promise<UnityRefusal | null> =>
  variantChecks.compile(params, (projectRoot, stage) => askUnity(token, projectRoot, { operation: "compile", ...stage })));

connection.onNotification(ENTERED_NOTIFICATION, ({ uri, from }: EnteredParams) => {
  currentAnalyses().then((built) => built.enter(uri, from)).catch((error: unknown) => connection.console.error(String(error)));
});

connection.onNotification(CHECK_VARIANTS_NOTIFICATION, ({ uri }: VariantReportParams) => {
  if (documents.get(uri)) variantChecks.request(uri);
});

connection.onRequest(PROJECT_INDEX_REQUEST, ({ projectRoot }: ProjectIndexParams, token): Promise<ProjectIndexSummary | null> =>
  whileCurrent(token, (built, current) => built.projectIndex(projectRoot, current)));

connection.onRequest(REBUILD_INDEX_REQUEST, async ({ projectRoot }: ProjectIndexParams): Promise<number | null> => (await currentAnalyses()).rebuildIndex(projectRoot));
connection.onRequest(CLEAR_ANALYSES_REQUEST, async (): Promise<number> => (await currentAnalyses()).clearAnalyses());

connection.onRequest(CONTEXT_REQUEST, ({ uri, line }: ContextParams, token): Promise<ShaderContext | null> =>
  whereAnalyzed<ShaderContext | null>(uri, token, (context, current) => shaderContext(context, line, current), null));
connection.onRequest(PREPROCESSED_REQUEST, ({ uri, line }: PreprocessedParams, token): Promise<PreprocessedOutput | null> =>
  whereAnalyzed<PreprocessedOutput | null>(uri, token, (context, current) => preprocessedOutput(context, line, current), null));
connection.onRequest(COMPARE_PREPROCESSED_REQUEST, ({ uri, line }: PreprocessedParams, token): Promise<PreprocessedComparison | null> =>
  whereAnalyzed<PreprocessedComparison | null>(uri, token, (context, current) => preprocessedComparison(context, line, {
    unsaved: unsavedFiles(), ask: (projectRoot, stage) => askUnity(token, projectRoot, { operation: "preprocess", ...stage }),
  }, current), null));
connection.onRequest(INCLUDE_GRAPH_REQUEST, ({ projectRoot }: IncludeGraphParams, token): Promise<IncludeGraph | null> =>
  answerSearch(token, (built, signal) => includeGraph(built, projectRoot, signal)));
connection.onRequest(INCLUDE_TRACE_REQUEST, (params: IncludeTraceParams, token): Promise<IncludeTrace | null> =>
  "place" in params ? whereAnalyzed<IncludeTrace | null>(params.place.uri, token, (context, current) => includeTrace(context, params.place.line, current), null)
    : whileCurrent(token, async (built, current) => {
      const context = await built.programContext(params.projectRoot, params.program);
      return context && current() ? includeTrace(context, null, current) : null;
    }));
connection.onRequest(TEMPLATE_FILES_REQUEST, ({ template, fileName }: TemplateFilesParams): TemplateFile[] => buildShaderTemplateFiles(fileName, template));
connection.onRequest(SYMBOL_SEARCH_REQUEST, (params: SymbolSearchParams, token): Promise<SymbolSearch | null> =>
  answerSearch(token, (built, signal) => symbolSearch(built, params, signal)));
connection.onRequest(SYMBOL_REQUEST, (params: SymbolParams, token): Promise<SymbolDetail | null> =>
  answerSearch(token, (built, signal, current) => symbolDetail(built, params, signal, current)));
connection.onRequest(SKIPPED_BRANCHES_REQUEST, ({ uri, first, last }: SkippedBranchesParams, token): Promise<SkippedBranch[]> =>
  whereAnalyzed(uri, token, (context, current) => skippedBranches(context, first, last, current), []));
connection.onRequest(SKIPPED_BRANCH_REQUEST, ({ uri, line }: SkippedBranchParams, token): Promise<SkippedBranch | null> =>
  whereAnalyzed(uri, token, (context, current) => skippedBranchAt(context, line, current), null));

connection.onRequest(ENVIRONMENT_REQUEST, async ({ projectRoot }: EnvironmentParams): Promise<EnvironmentForm | null> =>
  (await currentAnalyses()).environmentForm(projectRoot));

connection.onRequest(VOLUME_PROFILES_REQUEST, async ({ projectRoot }: VolumeProfilesParams): Promise<string[]> =>
  (await currentAnalyses()).volumeProfiles(projectRoot));

connection.onRequest(KEYWORD_CATALOG_REQUEST, (): KeywordCatalog => ({ sections: [...KEYWORD_SECTIONS], undeclared: UNDECLARED_KEYWORDS, choices: KEYWORD_CHOICES }));

connection.onRequest(SHADER_KEYWORDS_REQUEST, ({ projectRoot, shader }: ShaderKeywordsParams, token): Promise<string[] | null> =>
  whileCurrent(token, (built) => built.shaderKeywords(projectRoot, shader)));

connection.onRequest(HOST_CHOICES_REQUEST, ({ uri }: HostChoicesParams, token): Promise<HostChoices | null> => whileCurrent(token, async (built, current) => {
  const choices = await built.hostChoices(uri, current);
  return choices && { revision: preview.revision, ...choices };
}));

connection.onRequest(SHADER_PASSES_REQUEST, ({ projectRoot, shader }: ShaderPassesParams, token): Promise<ShaderPass[] | null> =>
  whileCurrent(token, (built) => built.shaderPasses(projectRoot, shader)));

connection.onRequest(SET_PREVIEW_REQUEST, async ({ change, revision, document }: SetPreviewParams): Promise<SetPreviewResult> => {
  const refused = (reason: "stale" | "invalid") => ({ applied: false as const, reason, revision: preview.revision });
  const stale = () => revision !== preview.revision || (document && documents.get(document.uri)?.version !== document.version);
  if (stale()) return refused("stale");
  let remember: (() => void) | null = null;
  if (change.kind === "material") {
    remember = await (await currentAnalyses()).findMaterial(change.projectRoot, change.shader, change.material);
    if (!remember) return refused("invalid");
    // Another change can arrive while the index looks the material up.
    if (stale()) return refused("stale");
  }
  remember?.();
  return preview.apply(change) ? { applied: true, revision: preview.revision } : refused("invalid");
});

connection.onRequest(RESOURCE_USAGE_REQUEST, async (): Promise<ResourceUsage> => {
  const { used_heap_size, heap_size_limit } = getHeapStatistics();
  return {
    sampledAt: Date.now(),
    process: { bytes: process.memoryUsage.rss(), limit: null },
    serverHeap: { bytes: used_heap_size, limit: heap_size_limit },
    ...(await currentAnalyses()).resourceUsage(),
  };
});

connection.onRequest(
  DEBUG_DUMP_REQUEST,
  async ({ uri }: DebugDumpParams): Promise<string> => debugDump(await currentAnalyses(), uri),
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
