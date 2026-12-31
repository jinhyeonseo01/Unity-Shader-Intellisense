// Viewer side of the analysis engine.
// - One profile per file: the selected keywords and, for a header analyzed in
//   a host pass, the host chosen in the settings (`resolveProfile`).
// - One source choice (the language service's `resolveProfile` rule): the
//   Index v6 files (tools/build-index.mjs) for a package file under the
//   default profile, where the index is exact; the analysis worker
//   (analysis-v6-worker.ts) for any other profile and for workspace files.
// - Every query goes through it: file views (file-view-controller.ts) and
//   the position queries below (definition, references, hover, outline).

import type { SignatureHelp } from "@clerin/shader-engine/services/signature-help";
import type { TitleSpan } from "@clerin/shader-engine/services/symbol-title";
import { isPackageFileId } from "@clerin/shader-engine/preprocess/include-resolver";
import { docCommentAbove } from "@clerin/shader-engine/text/doc-comment";
import { trackActivity, trackProgress, type ActivityLabel } from "../viewer/activity";
import { IndexClient, type IndexLocation } from "@clerin/shader-engine/index-client/index-client";
import { createKeywordCatalog, type KeywordCatalog } from "@clerin/shader-engine/profile/keyword-selection";
import { hasPassChoice } from "@clerin/shader-engine/unit/file-kind";
import type { FileView, IndexUnitRows } from "@clerin/shader-engine/services/file-view";
import { resolveProfile as resolveProfileRule } from "@clerin/shader-engine/language-service/profile";
import type { AnalysisHostAnswer, FileViewAnswer, KeywordContext, ReferencesAnswer } from "@clerin/shader-engine/language-service/language-service";
import type { CompletionItem } from "@clerin/shader-engine/language-service/completion";
import type { OutlineRow } from "@clerin/shader-engine/language-service/document-symbols";
import type { SemanticTokenType } from "@clerin/shader-engine/services/semantic-tokens";
import type { ViewerLocation, ViewerManifest, ViewerOutlineItem, ViewerSymbolKind } from "../types";
import type { ViewerIndexSymbolEntry } from "../ui/symbol-index-page";
import { toIdeSymbolRoutePath } from "../../../lib/ide-file-routes.mjs";
import { comparePackageOrder } from "@clerin/shader-engine/index/package-order";

let clientPromise: Promise<IndexClient | null> | null = null;
let failedBefore = false;

/** Whether the last index load failed (its notice is shown until a retry loads it). */
export function isIndexUnavailable(): boolean {
  return failedBefore;
}

/** Loads the index again after a failure (notice action). */
export function retryIndexLoad(): Promise<boolean> {
  return getClient().then((client) => client !== null);
}

let indexBase: string | null = null;

// Index problems the viewer shows:
// - "unavailable": current.json or the manifest could not be loaded (retry clears it)
// - "outdated": files under an index folder never change (the folder is named
//   by a digest of its contents, tools/build-index.mjs), so a 404 there means a
//   newer deployment removed the folder this tab started with. Reported once.
// - null: the index loaded after a retry
export type IndexProblem = "unavailable" | "outdated" | null;
let problemListener: ((problem: IndexProblem) => void) | null = null;
let outdatedReported = false;
export function onIndexProblem(listener: (problem: IndexProblem) => void): void {
  problemListener = listener;
}
function reportIndexOutdated(): void {
  if (outdatedReported) return;
  outdatedReported = true;
  problemListener?.("outdated");
}

/** The path inside the index folder, or null for another URL (current.json). */
function indexRel(url: string): string | null {
  return indexBase && url.startsWith(indexBase) ? url.slice(indexBase.length) : null;
}

// What the user waits for while an index file loads (activity bar label).
function fetchLabel(url: string): ActivityLabel {
  const rel = indexRel(url) ?? url;
  if (rel.startsWith("sources/")) return { key: "activity.index.source" };
  if (rel.startsWith("units/") || rel.startsWith("xref/")) return { key: "activity.index.unit" };
  if (rel === "search.json") return { key: "activity.index.search" };
  return { key: "activity.index.manifest" };
}

function noteIndexStatus(url: string, response: Response): void {
  if (response.status === 404 && indexRel(url) !== null) reportIndexOutdated();
}

async function fetchIndexFile(url: string): Promise<Response> {
  const response = await trackActivity(fetchLabel(url), fetch(url));
  noteIndexStatus(url, response);
  return response;
}

// Byte sizes of the index folder's top-level files (current.json `sizes`):
// a response may be compressed, so its length header does not give them.
let indexSizes: Record<string, number> = {};

async function fetchJson(url: string): Promise<unknown> {
  const rel = indexRel(url);
  const size = rel !== null ? indexSizes[rel] : undefined;
  if (!size) {
    const response = await fetchIndexFile(url);
    if (!response.ok) throw new Error(`index v6: ${response.status} ${url}`);
    return response.json();
  }
  // A large file with a known size: show the bytes read so far ("0.4/1.0 MB · 40%").
  return trackProgress(fetchLabel(url), "bytes", async (report) => {
    const response = await fetch(url);
    noteIndexStatus(url, response);
    if (!response.ok) throw new Error(`index v6: ${response.status} ${url}`);
    if (!response.body) return response.json();
    report(0, size);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      report(received, size);
    }
    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  });
}

function getClient(): Promise<IndexClient | null> {
  clientPromise ??= (async () => {
    try {
      const current = (await fetchJson("/generated/v6/current.json")) as { root?: string; sizes?: Record<string, number> };
      if (!current.root) throw new Error("current.json names no index folder");
      const base = indexBase ?? `/generated/v6/${current.root}/`; // keep the first folder for the life of the tab
      if (!indexBase && current.sizes) indexSizes = current.sizes;
      indexBase = base;
      const client = new IndexClient((rel) => fetchJson(`${base}${rel}`));
      await client.manifest();
      if (failedBefore) problemListener?.(null);
      failedBefore = false;
      return client;
    } catch {
      // Not cached: the next call (e.g. the retry button) tries again.
      clientPromise = null;
      failedBefore = true;
      problemListener?.("unavailable");
      return null;
    }
  })();
  return clientPromise;
}

function toViewerLocation(location: IndexLocation): ViewerLocation {
  return {
    fileId: location.fileId,
    range: {
      start: { line: location.line, col: location.col },
      end: { line: location.line, col: location.col + Math.max(1, location.length) },
    },
  } as ViewerLocation;
}

// ---- profile and source ----

/** A pass of a `.shader`, by SubShader and pass index. */
export type PassId = { subShader: number; pass: number };
/** What the viewer selected for a file: keywords, and the host `.shader` (and one of its passes) from the settings. */
export type ProfileInput = { keywords: string[]; hostShader: string | null; hostPass: PassId | null };
/** Host pass a header is analyzed in, when it is not the index's own (pass null: the auto pass of that shader). */
export type AnalysisHost = { shader: string; pass: PassId | null };
export type ResolvedProfile = { key: string; keywords: string[]; host: AnalysisHost | null; source: "index" | "analysis" };

let profileProvider: ((fileId: string) => ProfileInput) | null = null;
export function setProfileProvider(provider: (fileId: string) => ProfileInput): void {
  profileProvider = provider;
}

function profileInput(fileId: string): ProfileInput {
  const input = profileProvider?.(fileId);
  return {
    keywords: [...new Set(input?.keywords ?? [])].sort(),
    hostShader: input?.hostShader ?? null,
    hostPass: input?.hostPass ?? null,
  };
}

/** Key of the file's selected profile; a view or answer made for another key is stale. */
export function profileKey(fileId: string): string {
  const input = profileInput(fileId);
  return `${input.keywords.join(",")}|${input.hostShader ?? ""}@${input.hostPass ? `${input.hostPass.subShader}.${input.hostPass.pass}` : ""}`;
}

/** The file's profile and its one source: the index for a package file under the index's own profile, else the worker. */
export async function resolveProfile(fileId: string): Promise<ResolvedProfile> {
  const input = profileInput(fileId);
  let index: { context: { kind: string; shader?: string } | null } | null = null;
  if (isPackageFileId(fileId)) {
    const client = await getClient();
    const unit = client ? await client.unit(fileId).catch(() => null) : null;
    const context = (unit?.context ?? null) as { kind?: string; shader?: string } | null;
    index = { context: context?.kind ? { kind: context.kind, shader: context.shader } : null };
  }
  return { key: profileKey(fileId), ...resolveProfileRule(fileId, input, index) };
}

// ---- position queries: one route for every file ----
// `text` is the editor text of a workspace file (package files are read from
// the index sources).

function answers(fileId: string): boolean {
  return isPackageFileId(fileId) || isWorkspaceAnalyzableFile(fileId);
}

export async function definitionAt(fileId: string, text: string, line: number, col: number): Promise<ViewerLocation[]> {
  if (!answers(fileId)) return [];
  const profile = await resolveProfile(fileId);
  if (profile.source === "index") {
    const client = await getClient();
    if (!client) return [];
    const found = await client.definition(fileId, { line, col }).catch(() => []);
    return (found.length > 0 ? found : await client.definition(fileId, { line, col }, "all").catch(() => [])).map(toViewerLocation);
  }
  const found = (await requestWorker<IndexLocation[]>("definition", fileId, text, line, col, profile)) ?? [];
  if (found.length > 0 || !isPackageFileId(fileId)) return found.map(toViewerLocation);
  return ((await inactiveCodeAnswer(fileId, (client) => client.definition(fileId, { line, col }, "all"))) ?? []).map(toViewerLocation);
}

// Code inactive under the file's profile: the index rows of the profiles where
// it is active answer.
async function inactiveCodeAnswer<T>(fileId: string, ask: (client: IndexClient) => Promise<T>): Promise<T | null> {
  const client = isPackageFileId(fileId) ? await getClient() : null;
  return client ? ask(client).catch(() => null) : null;
}

// `off`: a macro or keyword use with no definition in the current profile,
// shown at its declaration site. `unexpanded`: a name in a macro body the
// unit never expands, linked to the declaration the end of the unit sees.
/** `titleTypes`: where the types are in `title`; `doc`: the comment above the declaration; `overloads`/`overloadIndex`: a function's overloads in the unit (worker only); `page`: the URL of what describes an HLSL function; `describedAs`: the name `doc` is under in builtin-descriptions.json; `global`: declared outside of functions and structs. */
export type CoreHover = {
  name?: string; global?: boolean; title: string; titleTypes: TitleSpan[]; kind: string; location: IndexLocation | null; off?: boolean; unexpanded?: boolean; doc?: string;
  overloads?: Array<{ title: string; titleTypes: TitleSpan[] }>; overloadIndex?: number;
  activation?: string[]; linked?: string; page?: string; describedAs?: string;
};

export async function hoverAt(fileId: string, text: string, line: number, col: number): Promise<CoreHover | null> {
  if (!answers(fileId)) return null;
  const profile = await resolveProfile(fileId);
  if (profile.source === "index") {
    const client = await getClient();
    if (!client) return null;
    const hover = (await client.hover(fileId, { line, col }).catch(() => null)) ?? await client.hover(fileId, { line, col }, "all").catch(() => null);
    // The index rows carry no comments: read the one above the declaration from its source.
    const source = hover?.location ? await indexSourceText(hover.location.fileId).catch(() => null) : null;
    const doc = source && hover ? docCommentAbove(source, hover.location.line) : null;
    return hover && doc ? { ...hover, doc } : hover;
  }
  return (await requestWorker<CoreHover>("hover", fileId, text, line, col, profile))
    ?? (isPackageFileId(fileId) ? inactiveCodeAnswer(fileId, (client) => client.hover(fileId, { line, col }, "all")) : null);
}

const locationKey = (l: ViewerLocation) => `${l.fileId}:${l.range.start.line}:${l.range.start.col}`;

/**
 * References. Index route: the cross-file index. Workspace files: the
 * worker's unit. Package files under another profile: the worker's units for
 * every file they contain (exact), and the index rows of the selected
 * keywords' profiles for files outside them (several keywords
 * approximate).
 */
export async function referencesAt(fileId: string, text: string, line: number, col: number): Promise<ViewerLocation[]> {
  if (!answers(fileId)) return [];
  const profile = await resolveProfile(fileId);
  const client = isPackageFileId(fileId) ? await getClient() : null;
  if (profile.source === "index") {
    return client ? (await client.references(fileId, { line, col }).catch(() => [])).map(toViewerLocation) : [];
  }
  const analyzed = await requestWorker<ReferencesAnswer>("references", fileId, text, line, col, profile);
  if (!isPackageFileId(fileId)) return (analyzed?.locations ?? []).map(toViewerLocation);
  const inUnits = new Set(analyzed?.unitFiles ?? []);
  const outside = client
    ? (await client.references(fileId, { line, col }, await client.profileSelection(profile.keywords)).catch(() => []))
      .filter((l) => !inUnits.has(l.fileId))
    : [];
  const out = new Map<string, ViewerLocation>();
  for (const l of [...(analyzed?.locations ?? []), ...outside].map(toViewerLocation)) out.set(locationKey(l), l);
  return [...out.values()];
}

// File view of a package file from its Index v6 unit: exact for the default
// profile only (no keywords), the one the index holds.
export async function indexFileView(fileId: string): Promise<FileView | null> {
  if (!isPackageFileId(fileId)) return null;
  const client = await getClient();
  if (!client) return null;
  try {
    const unit = await client.unit(fileId);
    if (!unit) return null;
    const { fileViewFromIndexUnit } = await import("@clerin/shader-engine/services/file-view");
    return fileViewFromIndexUnit(fileId, unit);
  } catch {
    return null;
  }
}

/** A package file's Index v6 rows of every profile (inactive-region tokens). */
export async function indexRowsOfAllProfiles(fileId: string): Promise<IndexUnitRows | null> {
  if (!isPackageFileId(fileId)) return null;
  const client = await getClient();
  return client ? client.unit(fileId, "all").catch(() => null) : null;
}

// Search kinds of the index's global symbols, as semantic token types.
const GLOBAL_NAME_TYPE: Record<string, SemanticTokenType> = {
  function: "function",
  macro: "macro",
  struct: "struct",
  typedef: "type",
  cbuffer: "type",
  variable: "variable",
  field: "property",
};
let globalNameKinds: Promise<Map<string, SemanticTokenType>> | null = null;

/** Names of the package's global symbols with one kind each (name lookup of inactive code). */
export function indexGlobalNameKinds(): Promise<Map<string, SemanticTokenType>> {
  globalNameKinds ??= (async () => {
    const client = await getClient();
    const kinds = new Map<string, SemanticTokenType | null>();
    for (const [name, kind] of client ? await client.searchRows().catch(() => []) : []) {
      const type = GLOBAL_NAME_TYPE[kind];
      if (!type) continue;
      const seen = kinds.get(name);
      kinds.set(name, seen === undefined || seen === type ? type : null);
    }
    return new Map([...kinds].filter((e): e is [string, SemanticTokenType] => e[1] !== null));
  })();
  return globalNameKinds;
}

// ---- outline (top-level declarations), shared by both sources ----
const OUTLINE_KIND: Record<string, ViewerSymbolKind> = {
  function: "function",
  macro: "macro",
  struct: "struct",
  cbuffer: "cbuffer",
  variable: "variable",
  typedef: "type-alias",
  subshader: "subshader",
  pass: "pass",
};

function toOutlineItems(rows: OutlineRow[]): ViewerOutlineItem[] {
  return rows
    .filter((r) => OUTLINE_KIND[r.kind])
    .map((r) => ({
      symbolId: r.symbolId,
      kind: OUTLINE_KIND[r.kind],
      name: r.name,
      range: { start: { line: r.line, col: r.col }, end: { line: r.line, col: r.col + r.length } },
    }));
}

// Outline for package files from the index unit (symbols without a container).
async function indexOutline(fileId: string): Promise<ViewerOutlineItem[] | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const unit = await client.unit(fileId);
    if (!unit) return null;
    const rows = [...(unit.structure ?? []), ...unit.symbols.filter((s) => s[8] === null)]
      .map(([symbolId, kind, name, line, col, length]) => ({ symbolId, kind, name, line, col, length }))
      .sort((a, b) => a.line - b.line || a.col - b.col);
    return toOutlineItems(rows);
  } catch {
    return null;
  }
}

/** SubShader/Pass rows of a package `.shader` (1-based lines, like the include graph's), for the Graph page. */
export async function shaderStructureOf(fileId: string): Promise<Array<{ kind: "subshader" | "pass"; name: string; lightMode: string | null; line: number }> | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const unit = await client.unit(fileId);
    if (!unit) return null;
    return (unit.structure ?? [])
      .filter((row) => row[1] === "subshader" || row[1] === "pass")
      .map((row) => ({ kind: row[1] as "subshader" | "pass", name: String(row[2] ?? ""), lightMode: row[6] ?? null, line: Number(row[3]) }));
  } catch {
    return null;
  }
}

/** Outline (top-level declarations; .shader: SubShader/Pass too) of the file's profile. */
export async function outlineOf(fileId: string, text: string): Promise<ViewerOutlineItem[] | null> {
  if (!answers(fileId)) return null;
  const profile = await resolveProfile(fileId);
  if (profile.source === "index") return indexOutline(fileId);
  const rows = await requestWorker<OutlineRow[]>("outline", fileId, text, 1, 1, profile);
  return rows ? toOutlineItems(rows) : null;
}

// ---- file list and sources from Index v6 ----
export async function indexFileEntries(): Promise<Array<{ fileId: string; key: string; language: "hlsl" | "shaderlab"; lineCount: number }> | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const manifest = await client.manifest();
    // Display order: package scope first, then the index's name order.
    return manifest.files.map((f) => ({
      fileId: f.fileId,
      key: f.key,
      language: f.language === "shaderlab" ? ("shaderlab" as const) : ("hlsl" as const),
      lineCount: f.lineCount,
    })).sort((a, b) => comparePackageOrder(a.fileId, b.fileId));
  } catch {
    return null;
  }
}

export async function indexSourceText(fileId: string): Promise<string | null> {
  const client = await getClient();
  if (!client || !indexBase) return null;
  const manifest = await client.manifest();
  const entry = manifest.files.find((f) => f.fileId === fileId);
  if (!entry) return null;
  const response = await fetchIndexFile(`${indexBase}sources/${entry.key}.txt`);
  return response.ok ? response.text() : null;
}

// ---- include graph (graph page, include literal navigation) from Index v6 ----
// Static graph of every #include line, resolved with the preprocessor's rules,
// in the legacy manifest edge shape.
export async function indexIncludeGraph(): Promise<ViewerManifest["includeGraph"] | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const manifest = await client.manifest();
    if (!manifest.includeGraph) return null;
    const out: ViewerManifest["includeGraph"] = [];
    for (const [fromIndex, line, target, literal, col, withPragmas] of manifest.includeGraph) {
      const sourceFileId = manifest.files[fromIndex]?.fileId;
      if (!sourceFileId || typeof literal !== "string") continue;
      out.push({
        sourceFileId,
        literal,
        target,
        kind: withPragmas ? "include_with_pragmas" : "include",
        languageContext: sourceFileId.endsWith(".shader") ? "embedded-hlsl" : "hlsl",
        range: { start: { line, col }, end: { line, col: col + literal.length } },
      });
    }
    return out;
  } catch {
    return null;
  }
}

// ---- symbol search (Index page) from Index v6 search rows ----
const SEARCH_KIND: Record<string, ViewerSymbolKind> = { ...OUTLINE_KIND, field: "field" };
const SEARCH_DOMAIN: Record<string, string> = { macro: "macro", struct: "type", typedef: "type" };

let keywordCatalogPromise: Promise<KeywordCatalog | null> | null = null;
/** Keywords declared in the packages, with the keywords each is exclusive with (null: no index). */
export function indexKeywordCatalog(): Promise<KeywordCatalog | null> {
  keywordCatalogPromise ??= (async () => {
    const client = await getClient();
    if (!client) return null;
    try {
      return createKeywordCatalog(await client.keywordRows());
    } catch {
      return null;
    }
  })();
  return keywordCatalogPromise;
}

/** Lower-cased name -> symbol page path, from `/symbol-pages.json` (empty when missing). */
async function symbolPagePaths(): Promise<Map<string, string>> {
  try {
    const response = await fetch("/symbol-pages.json");
    if (!response.ok) return new Map();
    const { names } = (await response.json()) as { names: string[] };
    return new Map(names.map((name) => [name.toLowerCase(), toIdeSymbolRoutePath(name)]));
  } catch {
    return new Map();
  }
}

export async function indexSearchEntries(): Promise<ViewerIndexSymbolEntry[] | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const [manifest, rows, pagePaths] = await Promise.all([client.manifest(), client.searchRows(), symbolPagePaths()]);
    const entries: ViewerIndexSymbolEntry[] = [];
    for (const [name, kind, fileIndex, line, col, detail] of rows) {
      const fileId = manifest.files[fileIndex]?.fileId;
      const viewerKind = SEARCH_KIND[kind];
      if (!fileId || !viewerKind) continue;
      const domain = SEARCH_DOMAIN[kind] ?? "value";
      entries.push({
        id: `${fileId}:${kind}:${name}:${line}:${col}`,
        name,
        kind: viewerKind,
        fileId,
        line,
        col,
        domain,
        detail,
        searchText: [name, viewerKind, domain, fileId, detail].join("\n").toLowerCase(),
        symbolPagePath: pagePaths.get(name.toLowerCase()) ?? "",
      });
    }
    // Equal search scores keep this order: package scope first.
    return entries.sort((a, b) => comparePackageOrder(a.fileId, b.fileId));
  } catch {
    return null;
  }
}

// ---- workspace (editable) files: the analysis engine in a module worker ----
const WORKSPACE_FILE_RE = /^Assets\/.*\.(hlsl|hlsli|cginc|shader|compute|urtshader)$/i;
let worker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, (value: unknown) => void>();
// Source loading progress of requests in flight.
const progressListeners = new Map<number, (done: number, total: number | null) => void>();
type WorkerReply =
  | { id: number; ok: boolean; result?: unknown }
  | { type: "index-outdated" }
  | { type: "progress"; id: number; done: number; total: number | null };
// A request gives up after this long without an answer or progress (a slow
// network may need many include rounds, each of which reports progress).
const WORKER_IDLE_TIMEOUT_MS = 15000;

/** Include loading progress of a file's view in the worker (the re-analysis card follows it). */
export type FileViewProgress = (done: number, total: number | null) => void;
const fileViewProgress = new Map<string, Set<FileViewProgress>>();
export function onFileViewProgress(fileId: string, listener: FileViewProgress): () => void {
  const listeners = fileViewProgress.get(fileId) ?? new Set<FileViewProgress>();
  fileViewProgress.set(fileId, listeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) fileViewProgress.delete(fileId);
  };
}

function workspaceWorker(): Worker | null {
  if (worker) return worker;
  try {
    const created = new Worker(new URL("../worker/analysis-v6-worker.ts", import.meta.url), { type: "module" });
    worker = created;
    // The worker reads the same index folder as this thread (current.json is read once).
    void getClient().then(() => created.postMessage({ type: "init", base: indexBase }));
    created.addEventListener("message", (event: MessageEvent<WorkerReply>) => {
      if ("type" in event.data) {
        if (event.data.type === "progress") progressListeners.get(event.data.id)?.(event.data.done, event.data.total);
        else reportIndexOutdated();
        return;
      }
      const resolve = pending.get(event.data.id);
      pending.delete(event.data.id);
      resolve?.(event.data.ok ? event.data.result : null);
    });
    return worker;
  } catch {
    return null;
  }
}

// Current [fileId, text] of every workspace file, sent with each request so the
// worker can resolve includes between workspace files (set by bootstrap).
let workspaceSources: (() => Array<[string, string]>) | null = null;
export function setWorkspaceSourceProvider(provider: () => Array<[string, string]>): void {
  workspaceSources = provider;
}

export function isWorkspaceAnalyzableFile(fileId: string): boolean {
  return WORKSPACE_FILE_RE.test(fileId);
}

// Every request carries the file's resolved profile (keywords, host): the
// worker analyzes under it.
function requestWorker<T>(method: string, fileId: string, text: string | undefined, line: number, col: number, profile: ResolvedProfile,
  trigger?: string): Promise<T | null> {
  const w = workspaceWorker();
  if (!w) return Promise.resolve(null);
  const id = nextRequestId++;
  const params = { file: fileId.replace(/^.*\//, "") };
  // "Loading includes of X… 23/125 · 18%" while sources arrive, then "Analyzing X…".
  return trackProgress({ key: "activity.analyze", params }, "count", (report, relabel) => new Promise<T | null>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const giveUp = () => {
      pending.delete(id);
      progressListeners.delete(id);
      resolve(null);
    };
    timer = setTimeout(giveUp, WORKER_IDLE_TIMEOUT_MS);
    let loading = false;
    progressListeners.set(id, (done, total) => {
      clearTimeout(timer);
      timer = setTimeout(giveUp, WORKER_IDLE_TIMEOUT_MS);
      if (!loading) {
        loading = true;
        relabel({ key: "activity.analyze.includes", params });
      }
      report(done, total);
      if (total !== null && done >= total) relabel({ key: "activity.analyze", params });
      if (method === "fileView") fileViewProgress.get(fileId)?.forEach((listener) => listener(done, total));
    });
    pending.set(id, (value) => {
      clearTimeout(timer);
      progressListeners.delete(id);
      resolve((value ?? null) as T | null);
    });
    const workspace = workspaceSources?.().filter(([id]) => WORKSPACE_FILE_RE.test(id));
    w.postMessage({ id, method, fileId, text, line, col, workspace, keywords: profile.keywords, host: profile.host, trigger });
  }));
}

// File view of a profile from the worker: package files in their
// index context (or the chosen host), workspace files from the editor text
// with their diagnostics.
export function workerFileView(fileId: string, text: string, profile: ResolvedProfile): Promise<FileViewAnswer | null> {
  return requestWorker<FileViewAnswer>("fileView", fileId, text, 1, 1, profile);
}

/**
 * The host choice of a file (the language service's `analysisHost`). Null
 * when the worker did not answer.
 */
export async function analysisHostChoice(fileId: string): Promise<AnalysisHostAnswer | false | null> {
  if (!isPackageFileId(fileId) && !(hasPassChoice(fileId) && isWorkspaceAnalyzableFile(fileId))) return false;
  const input = profileInput(fileId);
  const profile: ResolvedProfile = {
    key: profileKey(fileId),
    keywords: [],
    host: input.hostShader ? { shader: input.hostShader, pass: input.hostPass } : null,
    source: "analysis",
  };
  return requestWorker<AnalysisHostAnswer | false>("analysisHost", fileId, undefined, 1, 1, profile);
}

/** Keywords declared by the file's units, the files declaring them and the declarations (package or workspace file). */
export async function keywordContext(fileId: string, text: string): Promise<KeywordContext | null> {
  if (!answers(fileId)) return null;
  return requestWorker("keywordContext", fileId, text, 1, 1, await resolveProfile(fileId));
}

export async function workspaceCompletions(fileId: string, text: string, line: number, col: number, trigger?: string): Promise<CompletionItem[] | null> {
  if (!isWorkspaceAnalyzableFile(fileId)) return null;
  return requestWorker<CompletionItem[]>("completion", fileId, text, line, col, await resolveProfile(fileId), trigger);
}


export async function workspaceSignatureHelp(fileId: string, text: string, line: number, col: number): Promise<SignatureHelp | null> {
  if (!isWorkspaceAnalyzableFile(fileId)) return null;
  return requestWorker<SignatureHelp>("signature", fileId, text, line, col, await resolveProfile(fileId));
}
