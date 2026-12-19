/// <reference lib="webworker" />
// Analysis worker: the site's adapter over the engine's language service
// (@clerin/shader-engine/language-service). It serves the service package sources and
// index data from the Index v6 folder, turns each request into a service
// call, and reports how far the sources a request waits for have loaded.
//
// Request:  { id, method, fileId, text?, line?, col?, workspace?, keywords?, host? }
//           At a position: "definition" | "references" | "hover" | "signature" | "completion".
//           Whole file: "outline" | "fileView" (semantic tokens, inactive ranges and spans of
//           one profile; a workspace file's view carries its diagnostics) | "keywordContext"
//           (keywords declared by the file's units) | "analysisHost" (the passes a header or
//           .shader can be analyzed in; false when no host pass analyzes it).
//           `text` is a workspace file's editor text; `workspace` the current [fileId, text]
//           list of all workspace files, so that includes between them resolve and edits
//           invalidate dependents. `keywords` and `host` are the file's resolved profile.
// Response: { id, ok, result } — positions are 1-based lines/columns.
// While a request runs: { type: "progress", id, done, total } — package sources
// loaded for it so far (total null when unknown).

import { unitKey } from "@clerin/shader-engine/index-client/chunk";
import { LanguageService, type QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { includeDirectoryEntries } from "@clerin/shader-engine/language-service/include-completion";
import type { AnalysisHost, PackageContext } from "@clerin/shader-engine/unit/package-units";
import { analysisHostIncludes, isAnalysisHost } from "@clerin/shader-engine/unit/builtin-hosts";
import { PROJECT_ASSETS_PREFIX } from "@clerin/shader-engine/preprocess/include-resolver";
import { decodeMacroDeclarations, type MacroDeclarationsJson, type MacroDeclarationTable } from "@clerin/shader-engine/profile/macro-declarations";

declare const self: DedicatedWorkerGlobalScope;

type Request = {
  id: number; method: string; fileId: string; text?: string; line?: number; col?: number;
  workspace?: Array<[string, string]>;
  keywords?: string[]; // selected keyword profile (default: none)
  host?: AnalysisHost | null;
  trigger?: string;
};

// The index folder comes from the main thread ("init"), which read
// current.json once: both sides use the same index for the life of the tab.
let resolveBase: (base: string | null) => void = () => undefined;
const basePromise = new Promise<string | null>((resolve) => {
  resolveBase = resolve;
});
const base = () => basePromise;

// Index files never change under a folder; a 404 means a newer deployment
// removed this tab's folder. The main thread shows a reload notice.
let outdatedReported = false;
const fetchIndex = async (url: string): Promise<Response> => {
  const response = await fetch(url);
  if (response.status === 404 && !outdatedReported) {
    outdatedReported = true;
    self.postMessage({ type: "index-outdated" });
  }
  return response;
};

// Package files listed in the v6 manifest; null until loaded (or when it fails).
let packageFiles: Set<string> | null = null;
// Static include targets of each package file (manifest `includeGraph`).
const includeTargets = new Map<string, string[]>();
let packageFilesPromise: Promise<void> | null = null;
const loadPackageFiles = () => {
  packageFilesPromise ??= base()
    .then((root) => (root ? fetchIndex(`${root}manifest.json`) : null))
    .then((r) => (r?.ok ? r.json() : null))
    .then((m: { files?: Array<{ fileId: string }>; includeGraph?: Array<[number, number, string]> } | null) => {
      if (!m?.files) return;
      packageFiles = new Set(m.files.map((f) => f.fileId));
      for (const [from, , target] of m.includeGraph ?? []) {
        const fileId = m.files[from]?.fileId;
        if (!fileId) continue;
        const list = includeTargets.get(fileId);
        if (list) list.push(target);
        else includeTargets.set(fileId, [target]);
      }
    })
    .catch(() => undefined);
  return packageFilesPromise;
};

// Macro declaration sites of the package sources, the table the index was
// built with; loaded before the first analysis so every analysis resolves
// names that are off the same way.
let declarations: MacroDeclarationTable | null = null;
let declarationsPromise: Promise<void> | null = null;
const loadDeclarations = () => {
  declarationsPromise ??= base()
    .then((root) => (root ? fetchIndex(`${root}macro-declarations.json`) : null))
    .then((r) => (r?.ok ? r.json() : null))
    .then((json: MacroDeclarationsJson | null) => {
      if (json) declarations = decodeMacroDeclarations(json);
    })
    .catch(() => undefined);
  return declarationsPromise;
};

// The analysis context of a package file's index unit.
const contextCache = new Map<string, Promise<PackageContext | null>>();
function unitContextOf(fileId: string): Promise<PackageContext | null> {
  if (!contextCache.has(fileId)) {
    contextCache.set(fileId, base()
      .then((root) => (root ? fetchIndex(`${root}units/${unitKey(fileId)}.json`) : null))
      .then((r) => (r?.ok ? r.json() : null))
      .then((u: { context?: PackageContext } | null) => u?.context ?? null)
      .catch(() => null));
  }
  return contextCache.get(fileId)!;
}

// ---- progress of source loading ----
// A request waits mostly for package sources, fetched one include round after
// another. Each request in flight counts the sources it still needs; for a
// package file the total is the static include closure of the file and its
// host (an upper bound: keywords switch some includes off, so it may end
// early). Workspace files report a count only (their package includes are
// not in the manifest).
const fetchedSources = new Set<string>();
type SourceProgress = { done: number; pending: Set<string> | null; total: number | null };
const progressByRequest = new Map<number, SourceProgress>();

function postProgress(id: number, progress: SourceProgress): void {
  self.postMessage({ type: "progress", id, done: progress.done, total: progress.total });
}

function noteSourceFetched(fileId: string): void {
  fetchedSources.add(fileId);
  for (const [id, progress] of progressByRequest) {
    if (progress.pending ? !progress.pending.delete(fileId) : false) continue;
    progress.done += 1;
    postProgress(id, progress);
  }
}

function includeClosure(roots: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...roots];
  while (stack.length) {
    const fileId = stack.pop()!;
    if (seen.has(fileId)) continue;
    seen.add(fileId);
    for (const target of includeTargets.get(fileId) ?? []) if (!seen.has(target)) stack.push(target);
  }
  return seen;
}

async function startSourceProgress(req: Request): Promise<void> {
  const progress: SourceProgress = { done: 0, pending: null, total: null };
  progressByRequest.set(req.id, progress);
  if (isWorkspaceFile(req.fileId)) return;
  await loadPackageFiles();
  const context = await unitContextOf(req.fileId);
  if (!progressByRequest.has(req.id)) return; // already answered
  const hostIds = [context?.shader, req.host?.shader].filter((id): id is string => !!id);
  const roots = [req.fileId, ...hostIds, ...hostIds.flatMap(analysisHostIncludes)];
  // Analysis hosts are built into the worker, so nothing is fetched for them.
  const pending = new Set([...includeClosure(roots)].filter((fileId) => !fetchedSources.has(fileId) && !isAnalysisHost(fileId)));
  progress.pending = pending;
  if (pending.size === 0) return;
  progress.total = progress.done + pending.size;
  postProgress(req.id, progress);
}

// ---- the language service ----

const isWorkspaceFile = (fileId: string) => fileId.startsWith(PROJECT_ASSETS_PREFIX);

const service = new LanguageService({
  listDirectory: async (directory) => {
    await loadPackageFiles();
    return includeDirectoryEntries(packageFiles ?? [], directory);
  },
  ready: () => Promise.all([loadDeclarations(), loadPackageFiles()]).then(() => undefined),
  declarations: () => declarations,
  // Workspace files are the service's documents; only package files are asked about.
  exists: (fileId) => !isWorkspaceFile(fileId) && (packageFiles ? packageFiles.has(fileId) : true),
  packageContext: (fileId) => (isWorkspaceFile(fileId) ? Promise.resolve(null) : unitContextOf(fileId)),
  fetchSource: async (fileId) => {
    if (isWorkspaceFile(fileId)) return null;
    const root = await base();
    if (!root) return null;
    try {
      const response = await fetchIndex(`${root}sources/${unitKey(fileId)}.txt`);
      return response.ok ? await response.text() : null;
    } finally {
      noteSourceFetched(fileId);
    }
  },
});

// Workspace files as last given to the service, with the version it has them at.
const documents = new Map<string, { text: string; version: number }>();
let nextVersion = 1;

function setText(fileId: string, text: string): void {
  if (documents.get(fileId)?.text === text) return;
  const version = nextVersion++;
  documents.set(fileId, { text, version });
  service.setDocument(fileId, text, version);
}

// Apply the editor's workspace snapshot. The requested file's own text comes
// with the request (it may be newer than the snapshot).
function syncDocuments(req: Request): void {
  const own = isWorkspaceFile(req.fileId) && req.text !== undefined ? req.text : null;
  if (!req.workspace) {
    if (own !== null) setText(req.fileId, own);
    return;
  }
  const next = new Map(req.workspace);
  if (own !== null) next.set(req.fileId, own);
  for (const [fileId, text] of next) setText(fileId, text);
  for (const fileId of [...documents.keys()]) {
    if (next.has(fileId)) continue;
    documents.delete(fileId);
    service.removeDocument(fileId);
  }
}

function handle(req: Request): Promise<unknown> {
  const at = { line: req.line ?? 1, col: req.col ?? 1 };
  const profile: QueryProfile = { keywords: req.keywords ?? [], host: req.host ?? null };
  switch (req.method) {
    case "definition": return service.definition(req.fileId, at, profile);
    case "references": return service.references(req.fileId, at, profile);
    case "hover": return service.hover(req.fileId, at, profile);
    case "signature": return service.signatureHelp(req.fileId, at, profile);
    case "completion": return service.completion(req.fileId, at, profile, undefined, req.trigger);
    case "outline": return service.documentSymbols(req.fileId, profile);
    case "fileView": return service.fileView(req.fileId, profile);
    case "keywordContext": return service.keywordContext(req.fileId, profile);
    case "analysisHost": return service.analysisHost(req.fileId, profile);
    default: return Promise.resolve(null);
  }
}

self.addEventListener("message", (event: MessageEvent<Request | { type: "init"; base: string | null }>) => {
  if ("type" in event.data) {
    resolveBase(event.data.base);
    return;
  }
  const req = event.data;
  syncDocuments(req);
  void startSourceProgress(req).catch(() => undefined);
  handle(req)
    .then((result) => self.postMessage({ id: req.id, ok: true, result }))
    .catch((error: unknown) => self.postMessage({ id: req.id, ok: false, error: String(error) }))
    .finally(() => progressByRequest.delete(req.id));
});
