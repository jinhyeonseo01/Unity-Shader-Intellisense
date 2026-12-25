// Runs the checks of saved shader files under other keywords
// (indexing/variant-check.ts), one at a time, and keeps what each found until
// a file it read or its context changes. A check starts at a save, or with
// the setting `background` when typing stops, and waits for the project's
// index, which knows the materials and the passes that include a header.
import { fileURLToPath } from "node:url";
import type { Diagnostic } from "vscode-languageserver/node";
import { variantDiagnostic, variantProblem, type UnresolvedSeverity } from "./features/file-view";
import { fileUri } from "./features/positions";
import { diagnosticKey, type VariantFinding, type VariantResult } from "./indexing/variant-check";
import { changedSince, readBuildVariants, stagesOf } from "./project/build-variants";
import { pathKey } from "./project/path-key";
import type { ProjectFiles } from "./project/project-files";
import type { DocumentContext, ProjectAnalyses } from "./project/project-analyses";
import { assetOfShader } from "./project/graph-shaders";
import { compiledVariant, type CompiledVariant, type UnityAnswer, type UnityVariantRequest } from "./project/unity-bridge";
import { unityPlatform } from "./project/unity-platforms";
import type { CompiledStage, CompileVariantParams, UnityRefusal, VariantCheck, VariantDiagnosticData, VariantReport } from "./protocol";
import { messagesOfPass, type CompiledMessage } from "./unity-messages";

/** The setting `unityShader.diagnostics.variants`. */
export type VariantSetting = "off" | "onSave" | "background";
export const variantSetting = (value: unknown): VariantSetting => value === "off" || value === "background" ? value : "onSave";

export type VariantSink = {
  /** What the checks found in these files changed. */
  found(uris: string[]): void;
  status(check: VariantCheck): void;
  log(line: string): void;
  error(message: string): void;
};

type Options = {
  setting(uri: string): Promise<VariantSetting>;
  /** How long after the last change a check with the setting `background` starts. */
  delayMs: number;
  /** What Unity's compiler said of a project (`UnityMessages`). */
  unity?(projectRoot: string): readonly CompiledMessage[];
  /** The open documents that are not as on the disk. */
  unsaved?(): readonly string[];
};

type Found = VariantFinding & { uri: string; context: DocumentContext };
type Result = {
  uri: string; id: number; checkedAt: number; done: boolean; platform: string; context: DocumentContext; result: VariantResult;
  files: ReadonlySet<string>; findings: Found[];
  /** What Unity made of combinations, by their places. */
  compiled: Map<string, CompiledStage[]>;
  /** As it was last told. */
  status: VariantCheck;
};
/** `uri` is null until the document to check is chosen. `changed`: files that changed since, and whether that was on disk. */
type Running = { uri: string | null; cancel: AbortController; changed: Map<string, boolean>; done: Promise<void> };

const placeKey = (pass: number, combination: number) => `${pass}.${combination}`;

/** Names a file whatever way its URI is written. A document without a file has only its URI. */
const fileKey = (uri: string): string => uri.startsWith("file:") ? pathKey(fileURLToPath(uri)) : uri;

export class VariantChecks {
  // Both by the saved document's URI. The last one asked for goes first.
  private readonly waiting = new Set<string>();
  /** Those of them that are checked whatever the setting says. */
  private readonly requested = new Set<string>();
  private readonly results = new Map<string, Result>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private running: Running | null = null;
  // Starts at the time, so that another server's reports have other ids.
  private lastId = Date.now();
  // Something was asked for while one ran.
  private woken = false;
  private readonly analyses: () => Promise<ProjectAnalyses>;
  private readonly sink: VariantSink;
  private readonly options: Options;

  constructor(analyses: () => Promise<ProjectAnalyses>, sink: VariantSink, options: Options) {
    this.analyses = analyses;
    this.sink = sink;
    this.options = options;
  }

  saved(uri: string): void {
    this.stopTimer(uri);
    if (this.checked(uri) || (this.running?.uri === uri && !this.running.cancel.signal.aborted)) return;
    this.ask(uri);
  }

  /** The user asks for the check. */
  request(uri: string): void {
    if (this.checked(uri) || (this.running?.uri === uri && !this.running.cancel.signal.aborted)) return;
    this.requested.add(uri);
    this.ask(uri);
  }

  /** What the last check of the document found, as long as it holds. */
  report(uri: string, unresolved: UnresolvedSeverity): VariantReport | null {
    const kept = this.results.get(uri);
    if (!kept) return null;
    const { id, checkedAt, done, platform, context, result: { checked, total, passes, totalPasses, limit, materials, ...found } } = kept;
    const uriOf = (fileId: string) => fileUri(context.files, fileId) ?? null;
    const problems = found.problems.map((item) => variantProblem(context, item.fileId, item.found, unresolved));
    // The setting can drop some of them.
    const shown = problems.filter((item) => item !== null);
    const told = this.options.unity?.(context.project.root) ?? [];
    const build = readBuildVariants(context.project.root);
    return {
      uri, id, checkedAt, done, platform, projectRoot: context.project.root, fileId: context.fileId,
      count: { checked, total, passes, totalPasses, limit, materials }, problems: shown,
      build: build && { builtAt: build.builtAt, readable: build.passes !== null, changed: changedSince(build.builtAt, kept.files) },
      passes: found.checkedPasses.map(({ shader, pass, line, groups, combinations, stages, uncounted, observed, skipped, buildName, ...named }, passAt) => ({
        shader, pass, uri: uriOf(shader), line: line === null ? null : line - 1, stages, uncounted, observed, skipped,
        groups: groups.map(({ directive, options, fileId, line: declared }) => ({ directive, options, fileId, uri: uriOf(fileId), line: declared - 1 })),
        combinations: combinations.map((item, at) => ({
          ...item, problems: item.problems.map((at) => shown.indexOf(problems[at]!)).filter((at) => at >= 0), compiled: kept.compiled.get(placeKey(passAt, at)) ?? null,
        })),
        compilable: named.id !== null && stages.length > 0 && !uncounted.includes("surface"),
        built: build && buildName ? stagesOf(build, buildName) : [],
        unity: messagesOfPass({ shader, groups, combinations, ...named }, told),
      })),
    };
  }

  /** Has Unity compile the stages of a checked combination, which the report tells of as long as it holds. */
  async compile({ uri, report, pass, combination }: CompileVariantParams, ask: (projectRoot: string, stage: UnityVariantRequest) => Promise<UnityAnswer>): Promise<UnityRefusal | null> {
    const kept = this.results.get(uri);
    const { id, shader, name, stages, combinations } = kept?.id === report ? kept.result.checkedPasses[pass] ?? {} : {} as Partial<VariantResult["checkedPasses"][number]>;
    const chosen = combinations?.[combination];
    if (!kept || !id || !chosen) return null;
    const platform = unityPlatform(kept.platform);
    if (!platform) return "platform";
    if (this.options.unsaved?.().some((open) => kept.files.has(fileKey(open)))) return "unsaved";
    const { files, project } = kept.context;
    const answers = await Promise.all(stages!.map(({ stage }) =>
      ask(project.root, { asset: assetOfShader(shader!), ...id, passName: name ?? "", stage, keywords: chosen.keywords, ...platform })));
    const refused = answers.find(({ error }) => error !== null);
    if (refused) return refused.error;
    // What Unity compiled is not what a later result is about.
    if (this.results.get(uri) !== kept) return null;
    kept.compiled.set(placeKey(pass, combination), compiledStages(stages!.map(({ stage }, at) => ({ stage, ...compiledVariant(answers[at].content!) })), files));
    if (this.running?.uri !== uri) this.sink.status(kept.status);
    return null;
  }

  /** The text of an open document changed. */
  edited(uri: string): void {
    this.sourceChanged(uri);
    this.stopTimer(uri);
    this.timers.set(uri, setTimeout(() => {
      this.timers.delete(uri);
      void this.options.setting(uri).then((setting) => setting === "background" && this.ask(uri), () => undefined);
    }, this.options.delayMs));
  }

  /** A file changed on disk. No save of an open document follows, so what read it is checked again. */
  diskChanged(uri: string): void {
    this.again(this.sourceChanged(uri, true));
  }

  /** `changed`: the text it had was not that on the disk. */
  closed(uri: string, changed: boolean): void {
    this.stopTimer(uri);
    this.waiting.delete(uri);
    this.requested.delete(uri);
    this.forget(uri);
    if (changed) this.diskChanged(uri);
  }

  /** What these documents are shown under changed, or with null every document's project. */
  contextChanged(uris: readonly string[] | null): void {
    const known = [...this.results.keys(), ...(this.running?.uri ? [this.running.uri] : [])];
    const reached = uris === null ? known : known.filter((uri) => uris.includes(uri));
    for (const uri of reached) this.forget(uri);
    this.again(reached);
  }

  /** Unity's compiler said something else, or a build ended: the reports have another word of it. */
  unityChanged(): void {
    for (const { uri, status } of this.results.values()) if (this.running?.uri !== uri) this.sink.status(status);
  }

  /** The index of a project changed its state. */
  indexChanged(): void {
    this.next();
  }

  /** The problems the checks found in a file, but for those already `shown` and with `off` the unresolved names. */
  diagnostics(uri: string, shown: ReadonlySet<string>, unresolved: UnresolvedSeverity, open: boolean): Diagnostic[] {
    const key = fileKey(uri);
    const seen = new Set(shown);
    return [...this.results.values()].flatMap((result) => result.findings.map((finding) => ({ finding, variantOf: result.uri }))).flatMap(({ finding, variantOf }) => {
      const same = diagnosticKey(finding.found);
      // A note about a file that is not open would only fill the list.
      if (seen.has(same) || fileKey(finding.uri) !== key || (!open && finding.found.severity === "info")) return [];
      const diagnostic = variantDiagnostic(finding.context, finding, unresolved);
      if (!diagnostic) return [];
      seen.add(same);
      const { shader, pass, keywords } = finding;
      return { ...diagnostic, data: { variantOf, shader, pass, keywords } satisfies VariantDiagnosticData };
    });
  }

  /** Resolves when no check runs or can start. */
  async settled(): Promise<void> {
    while (this.running) await this.running.done;
  }

  dispose(): void {
    for (const uri of this.timers.keys()) this.stopTimer(uri);
    this.waiting.clear();
    this.running?.cancel.abort();
  }

  /** Whether nothing is left to check of the document. */
  private checked(uri: string): boolean {
    const kept = this.results.get(uri);
    return kept !== undefined && kept.done && kept.result.limit === null;
  }

  private ask(uri: string): void {
    this.waiting.delete(uri);
    this.waiting.add(uri);
    this.next();
  }

  private again(uris: readonly string[]): void {
    for (const uri of uris) this.waiting.add(uri);
    this.next();
  }

  private stopTimer(uri: string): void {
    clearTimeout(this.timers.get(uri));
    this.timers.delete(uri);
  }

  /** Drops the results that read the file. Returns their documents. */
  private sourceChanged(uri: string, onDisk = false): string[] {
    const key = fileKey(uri);
    if (this.running?.uri) this.running.changed.set(key, onDisk);
    if (this.running?.uri && fileKey(this.running.uri) === key) this.running.cancel.abort();
    const readers = [...this.results.values()].filter(({ files }) => files.has(key)).map((result) => result.uri);
    for (const reader of readers) this.forget(reader);
    return readers;
  }

  private forget(uri: string): void {
    if (this.running?.uri === uri) this.running.cancel.abort();
    if (!this.results.has(uri)) return;
    this.keep(uri, null);
    this.sink.status({ uri, state: "cleared", platform: null, count: null, problems: 0, report: null });
  }

  private keep(uri: string, result: Result | null): void {
    const files = new Set([...this.results.get(uri)?.findings ?? [], ...result?.findings ?? []].map((finding) => finding.uri));
    if (result) this.results.set(uri, result);
    else this.results.delete(uri);
    if (files.size) this.sink.found([...files]);
  }

  private next(): void {
    this.woken = true;
    if (this.running || !this.waiting.size) return;
    this.woken = false;
    const cancel = new AbortController();
    const running: Running = { uri: null, cancel, changed: new Map(), done: Promise.resolve() };
    this.running = running;
    running.done = this.runOne(running).catch((error: unknown) => {
      this.sink.error(`Variant check failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      return true;
    }).then((again) => {
      this.running = null;
      if (again || this.woken) this.next();
    });
  }

  /** Checks the first document that can be. False: the others wait for their index. */
  private async runOne(running: Running): Promise<boolean> {
    const analyses = await this.analyses();
    for (const uri of [...this.waiting].reverse()) {
      if (!this.waiting.has(uri)) continue;
      running.uri = uri;
      const idle = (state: VariantCheck["state"]) => this.sink.status({ uri, state, platform: null, count: null, problems: 0, report: null });
      if (!this.requested.has(uri) && await this.options.setting(uri) === "off") {
        this.waiting.delete(uri);
        continue;
      }
      const context = await analyses.documentContext(uri);
      const scope = context && analyses.indexScope(context.project.root);
      if (scope && scope.status !== "ready" && scope.status !== "off" && scope.status !== "failed") {
        idle("index");
        continue;
      }
      // A change meanwhile stopped this round. The document goes on waiting for the next one.
      if (running.cancel.signal.aborted || !this.waiting.delete(uri)) return true;
      this.requested.delete(uri);
      if (!context || context.files.readOnly(context.fileId)) return true;
      if (!scope?.signal) idle("noIndex");
      else await this.check(analyses, context, uri, running);
      return true;
    }
    return false;
  }

  private async check(analyses: ProjectAnalyses, context: DocumentContext, uri: string, { cancel: { signal }, changed }: Running): Promise<void> {
    const platform = context.profiles.environment(context.profile.host?.shader ?? context.fileId).platform.id;
    const from = performance.now();
    let last: VariantResult | null = null;
    const id = ++this.lastId;
    this.sink.status({ uri, state: "checking", platform, count: null, problems: 0, report: null });
    // What the materials turn on is told before the rest is looked for.
    for (const samples of [false, true]) {
      const report = await analyses.checkVariants(context, samples, signal);
      const files = new Set((report?.files ?? []).flatMap((id) => context.files.pathOf(id) ?? []).map((file) => pathKey(file)));
      if (!report || signal.aborted || [...files].some((file) => changed.has(file))) {
        this.keep(uri, null);
        this.sink.status({ uri, state: "stopped", platform, count: last, problems: 0, report: null });
        this.sink.log(`${context.fileId}: the check under other keywords stopped, because a file or its context changed.`);
        if (!signal.aborted && [...files].some((file) => changed.get(file))) this.waiting.add(uri);
        return;
      }
      const findings = report.findings.flatMap((finding): Found[] => {
        const file = fileUri(context.files, finding.fileId);
        return file ? [{ ...finding, uri: file, context }] : [];
      });
      last = report;
      const { checked, total, passes, totalPasses, limit, materials } = report;
      // The document's own view has the problems of its passes, and a header's those of the first one.
      const own = report.checkedPasses.find(({ combinations }) => combinations.length);
      const inView = (item: Found) => !item.changes.length && item.fileId === context.fileId &&
        (item.shader === context.fileId || (item.shader === own?.shader && item.pass === own.pass));
      const status: VariantCheck = { uri, state: samples ? "done" : "checking", platform, count: { checked, total, passes, totalPasses, limit, materials },
        problems: findings.filter((item) => item.found.severity !== "info" && !inView(item)).length, report: id };
      this.keep(uri, { uri, id, checkedAt: Date.now(), done: samples, platform, context, result: report, files, findings, compiled: new Map(), status });
      this.sink.status(status);
    }
    for (const line of reportLines(context.fileId, platform, last!, performance.now() - from)) this.sink.log(line);
  }
}

/** The compilers of some platforms take all stages with the first one, and give nothing for the others. */
function compiledStages(made: (CompiledVariant & { stage: string })[], files: ProjectFiles): CompiledStage[] {
  const results: CompiledStage[] = [];
  for (const { stage, messages, ...result } of made) {
    if (results.length && result.success && result.size === 0) {
      results[0].stages.push(stage);
      continue;
    }
    results.push({ stages: [stage], ...result, messages: messages.flatMap(({ file, line, severity, message }) =>
      // As for the diagnostics: a warning about a file that Unity keeps is none its user can act on.
      files.readOnly(file) && severity !== "Error" ? [] : [{ fileId: file, uri: fileUri(files, file), line: Math.max(0, line - 1), severity: severity === "Error" ? "error" : "warning", message }]) });
  }
  return results;
}

const LIMITS = { time: "the time limit", analyses: "the limit of analyses", memory: "the memory limit" };

/** What was checked and what was not, for the output channel. */
function reportLines(fileId: string, platform: string, report: VariantResult, ms: number): string[] {
  const { checked, total, passes, totalPasses, limit, materials, findings } = report;
  const left = [total > checked && `${total - checked} left out`, totalPasses > passes && `${totalPasses - passes} passes not reached`].filter(Boolean).join(", ");
  const unknown = [materials.unknown && `${materials.unknown} with unknown keywords`, !materials.complete && "some assets could not be read"].filter(Boolean).join(", ");
  return [
    `${fileId} on ${platform}: ${checked} keyword combinations checked, passes: ${passes}, in ${Math.round(ms)} ms, ${findings.length} diagnostics` +
      `${limit ? `; stopped at ${LIMITS[limit]}` : ""}${left ? ` (${left})` : ""}. Materials: ${materials.known}${unknown ? ` (${unknown})` : ""}. Other combinations are not checked.`,
    ...report.checkedPasses.filter(({ combinations }) => combinations.length).map(({ shader, pass, combinations }) =>
      `  ${[shader === fileId ? null : shader, pass].filter(Boolean).join(" ") || fileId}: ${combinations.map(({ source, materials: [material], keywords }) =>
        `${material ?? source} [${keywords.join(" ")}]`).join(", ")}`),
  ];
}
