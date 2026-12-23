// The includes of the projects and of their passes, as the include graph and
// the include tree read them. Both ask here, so that one answer of the server
// does for all until something changes.
import { CancellationTokenSource, EventEmitter, l10n, Uri, type Disposable } from "vscode";
import { LSPErrorCodes, type LanguageClient } from "vscode-languageclient/node";
import {
  INCLUDE_GRAPH_REQUEST, INCLUDE_TRACE_REQUEST, SHADER_PASSES_REQUEST,
  type IncludeFile, type IncludeGraph, type IncludeGraphParams, type IncludeLine, type IncludeProgram, type IncludeTrace, type IncludeTraceParams, type ShaderPass, type ShaderPassesParams,
} from "@clerin/shader-language-server/protocol";
import type { ReferenceGraphManifest } from "@clerin/shader-include-graph/types";
import { pathText } from "./labels";
import type { ContextModel } from "./shader-context";

const CHANGE_DELAY_MS = 120;

/** An `#include` line (1-based). `to`: null where the path finds no file. */
export type Include = { from: string; line: number; path: string; to: string | null; state: "read" | "again" | "skipped" | null; condition?: string };

/** The includes of one pass (`program`), or those that the files of a project write. */
export class Includes {
  readonly projectRoot: string;
  readonly program: IncludeProgram | null;
  /** Null for a file that is not on disk. */
  readonly uris = new Map<string, Uri | null>();
  /** In the pass; every file without one. */
  readonly read = new Set<string>();
  private readonly byFile = new Map<string, Include[]>();
  private readonly byTarget = new Map<string, Include[]>();
  readonly manifest: ReferenceGraphManifest;
  /** Equal for equal includes. */
  readonly key: string;

  constructor(projectRoot: string, program: IncludeProgram | null, files: readonly (IncludeFile & { read?: boolean })[], lines: readonly (IncludeLine & Partial<Pick<Include, "state" | "condition">>)[]) {
    this.projectRoot = projectRoot;
    this.program = program;
    const add = (map: Map<string, Include[]>, id: string, include: Include) => map.set(id, [...(map.get(id) ?? []), include]);
    for (const { id, uri, read } of files) {
      this.uris.set(id, uri === null ? null : Uri.parse(uri));
      if (read !== false) this.read.add(id);
    }
    for (const { from, line, path, to, state = null, condition } of lines) {
      const include: Include = { from: files[from].id, line: line + 1, path, to: to === null ? null : files[to].id, state, condition };
      add(this.byFile, include.from, include);
      if (include.to !== null) add(this.byTarget, include.to, include);
    }
    for (const list of this.byFile.values()) list.sort((a, b) => a.line - b.line);
    this.manifest = this.toManifest(files);
    this.key = JSON.stringify(this.manifest);
  }

  of(fileId: string): readonly Include[] {
    return this.byFile.get(fileId) ?? [];
  }

  /** The lines that include the file, by the file they are in. */
  to(fileId: string): readonly Include[] {
    return this.byTarget.get(fileId) ?? [];
  }

  /** The lines through which the pass first comes to the file, from the shader on; null when it does not. */
  wayTo(fileId: string): Include[] | null {
    const way: Include[] = [];
    for (let at = fileId; at !== this.program?.shader;) {
      const first = this.to(at).find(({ state }) => state === "read");
      if (!first || way.includes(first)) return null;
      way.unshift(first);
      at = first.from;
    }
    return way;
  }

  private toManifest(files: readonly IncludeFile[]): ReferenceGraphManifest {
    const all = [...this.byFile.values()].flat();
    const missing = new Set(all.flatMap(({ to, path }) => to === null ? [path] : []));
    const entry = (fileId: string) => ({ fileId, fileKey: fileId, displayPath: pathText(fileId), language: /\.shader$/i.test(fileId) ? "shaderlab" as const : "hlsl" as const });
    return {
      files: [
        ...files.map(({ id, readOnly }) => ({ ...entry(id), workspace: !readOnly })),
        ...[...missing].map((path) => ({ ...entry(missingId(path)), displayPath: path, missing: l10n.t("No file was found for this path") })),
      ],
      includeGraph: all.map(({ from, line, path, to, state, condition }) => ({
        sourceFileId: from, target: to ?? missingId(path), range: { start: { line, col: 1 }, end: { line, col: 1 } },
        ...(state === "skipped" ? { inactive: notCompiledText(condition) } : {}),
      })),
    };
  }
}

/** The node of a path that finds no file. A file id has no such character. */
export const missingId = (path: string) => `?${path}`;
export const notCompiledText = (condition: string | undefined) => l10n.t("Not compiled in this pass: {0}", condition?.replaceAll("\n", " › ") ?? "");

export class IncludeGraphs implements Disposable {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly changed = new EventEmitter<void>();
  /** What was answered may not hold any more. */
  readonly onDidChange = this.changed.event;
  private readonly subscriptions: Disposable[];
  private readonly projects = new Map<string, { run: number; includes: Promise<Includes | null> }>();
  private readonly traces = new Map<string, Promise<{ file: string; includes: Includes } | null | undefined>>();
  private asking = new CancellationTokenSource();
  /** Counts the changes: an answer from before one is not to be shown. */
  revision = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private key = "";

  constructor(client: LanguageClient, model: ContextModel) {
    this.client = client;
    this.model = model;
    this.subscriptions = [
      this.changed,
      model.onDidAnalyze(() => this.change()),
      model.onDidChange(() => {
        const { last, indexRuns, projects } = model;
        const key = JSON.stringify([last?.uri, last?.context.shader, last?.context.pass, last?.context.revision, indexRuns, projects?.map(({ root }) => root)]);
        if (key === this.key) return;
        this.key = key;
        this.change();
      }),
    ];
  }

  /** The includes written in the files of a project; null while it has no index. */
  project(projectRoot: string): Promise<Includes | null> {
    const run = this.model.indexRuns;
    const known = this.projects.get(projectRoot);
    if (known?.run === run) return known.includes;
    const includes = this.client.sendRequest<IncludeGraph | null>(INCLUDE_GRAPH_REQUEST, { projectRoot } satisfies IncludeGraphParams)
      .then((graph) => graph && new Includes(projectRoot, null, graph.files, graph.includes))
      .catch(() => null);
    this.projects.set(projectRoot, { run, includes });
    // The index can be on its way: the next question asks again.
    void includes.then((found) => {
      if (!found && this.projects.get(projectRoot)?.includes === includes) this.projects.delete(projectRoot);
    });
    return includes;
  }

  /** What a pass includes, and the file asked about. Undefined where a change came before the answer, which is told as one. */
  trace(params: IncludeTraceParams): Promise<{ file: string; includes: Includes } | null | undefined> {
    const key = JSON.stringify(params);
    let answer = this.traces.get(key);
    if (!answer) {
      answer = this.client.sendRequest<IncludeTrace | null>(INCLUDE_TRACE_REQUEST, params, this.asking.token)
        .then((trace) => trace && { file: trace.file, includes: new Includes(trace.projectRoot, trace.program, trace.files, trace.includes) })
        .catch((error: { code?: number }) => {
          if (error.code === LSPErrorCodes.ContentModified) this.change();
          return undefined;
        });
      this.traces.set(key, answer);
    }
    return answer;
  }

  passes(projectRoot: string, shader: string): Promise<ShaderPass[]> {
    return this.client.sendRequest<ShaderPass[] | null>(SHADER_PASSES_REQUEST, { projectRoot, shader } satisfies ShaderPassesParams).then((passes) => passes ?? [], () => []);
  }

  /** The server stopped. */
  clear(): void {
    this.projects.clear();
    this.change();
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.asking.cancel();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  private change(): void {
    this.revision++;
    this.traces.clear();
    this.asking.cancel();
    this.asking.dispose();
    this.asking = new CancellationTokenSource();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.changed.fire(), CHANGE_DELAY_MS);
  }
}
