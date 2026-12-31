// Checks a file as an editor would show it, in every program Unity makes of
// it: all the passes of a .shader, all the kernels of a compute shader, both
// kinds a .urtshader is compiled as, and for a header the shaders that
// include it.
import { DiagnosticSeverity, type CodeAction, type Diagnostic, type Range } from "vscode-languageserver/node";
import type { Diagnostic as EngineDiagnostic } from "@clerin/shader-engine/language-service/diagnostics";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isComputeShader, isProgram, isUnifiedRayTracingShader } from "@clerin/shader-engine/unit/file-kind";
import { wholeFilePasses } from "@clerin/shader-engine/unit/file-unit";
import { kernelsOf, sameMacros } from "@clerin/shader-engine/unit/kernels";
import { HARDWARE_RAY_TRACING_PROFILE } from "@clerin/shader-engine/unit/unified-ray-tracing";
import { passKey } from "@clerin/shader-engine/unit/unity-pass-unit";
import { diagnosticsOf } from "../document-diagnostics";
import { UNITY_SOURCE } from "../features/diagnostic-codes";
import { includeActions } from "../features/include-actions";
import { groupContext, previewOwner } from "../features/keywords";
import { quickFixes } from "../features/quick-fixes";
import { messageText } from "../messages";
import type { DocumentContext } from "../project/project-analyses";
import { documentPath } from "../project/graph-shaders";
import { isCSharpFile, isSourceFile, normalizedSource } from "../project/project-files";
import { packagesNotOnDisk } from "../project/unity-packages";
import { isShaderHeader } from "../protocol";
import type { OpenedProject } from "./opened-project";
import type { Edit, FileCheck, Finding, Fix, Gap, Read, Severity } from "./types";

/** A misspelled name can have many meanings, and each fix is one more analysis. */
const MAX_TRIED_FIXES = 16;
/** A texture has many methods. */
const MAX_MEMBERS = 40;
/** The shaders a header is read in: more seldom find more. */
const MAX_HOSTS = 8;

const UNRESOLVED = "warning";
const always = () => true;
const NEVER = new AbortController().signal;

export const isCheckedFile = (fileId: string) => isSourceFile(fileId) || isCSharpFile(fileId);
const severityOf = (severity: DiagnosticSeverity | undefined): Severity =>
  severity === DiagnosticSeverity.Error ? "error" : severity === DiagnosticSeverity.Warning ? "warning" : "info";
const editOf = ({ range: { start, end }, newText }: { range: Range; newText: string }): Edit =>
  ({ line: start.line + 1, column: start.character + 1, endLine: end.line + 1, endColumn: end.character + 1, text: newText });

/** One program the file is read in. */
type View = { context: DocumentContext; reads: Read[] };

type DeclaredKeywords = Awaited<ReturnType<DocumentContext["service"]["passKeywords"]>>;
const onOf = (context: DocumentContext, declared: DeclaredKeywords): string[] =>
  (declared?.groups ?? []).map(groupContext(context, previewOwner(context), declared!.passName)).flatMap(({ applied: { value } }) => (value ? [value] : []));
/** The keywords that are on in a file read as one program. */
const keywordsOn = async (context: DocumentContext) => onOf(context, await context.service.passKeywords(context.fileId, 1, context.profile));

async function viewsOf(opened: OpenedProject, context: DocumentContext, text: string, hosts: readonly { shader: string; pass: { subShader: number; pass: number } | null }[]): Promise<View[]> {
  const { fileId, service, profile } = context;
  const as = (changed: Partial<DocumentContext["profile"]>): DocumentContext => ({ ...context, profile: { ...profile, ...changed } });
  if (isShaderFile(fileId)) {
    const declared = await service.passVariants(fileId, profile);
    return [{ context, reads: (await service.programPasses(fileId)).map((choice) =>
      ({ file: fileId, pass: choice.label, keywords: onOf(context, declared.find(({ pass }) => passKey(pass) === passKey(choice)) ?? null) })) }];
  }
  if (isUnifiedRayTracingShader(fileId)) {
    const others = profile.keywords.filter((keyword) => keyword !== HARDWARE_RAY_TRACING_PROFILE);
    return Promise.all((["compute", "hardware"] as const).map(async (backend) => {
      const chosen = as({ keywords: backend === "hardware" ? [...others, HARDWARE_RAY_TRACING_PROFILE] : others });
      return { context: chosen, reads: [{ file: fileId, backend, keywords: await keywordsOn(chosen) }] };
    }));
  }
  if (isComputeShader(fileId)) {
    const file = new SourceFile(fileId, normalizedSource(text)!);
    const kernels = kernelsOf(file);
    return Promise.all(wholeFilePasses(file).map(async (pass) => {
      const chosen = as({ host: pass && { shader: fileId, pass } });
      const same = pass ? kernels.filter((kernel) => sameMacros(kernel, kernels[pass.pass])).map(({ name }) => name) : [];
      return { context: chosen, reads: [{ file: fileId, ...(same.length ? { kernels: same } : {}), keywords: await keywordsOn(chosen) }] };
    }));
  }
  const views: View[] = [];
  for (const { shader, pass } of hosts.length ? hosts : [profile.host ?? { shader: undefined, pass: null }]) {
    const host = shader === undefined ? null : { shader, pass };
    const chosen = host ? as({ keywords: context.profiles.keywords(host.shader), host }) : context;
    const label = pass && (await service.programPasses(shader!)).find((choice) => passKey(choice) === passKey(pass))?.label;
    views.push({ context: chosen, reads: [{ file: fileId, ...(shader ? { shader } : {}), ...(label ? isComputeShader(shader!) ? { kernels: [label] } : { pass: label } : {}), keywords: host ? await keywordsOn(chosen) : [] }] });
  }
  return views;
}

/** The shaders that read a header, a pass of each: those of the project first, which its user can change. */
async function hostsOf(opened: OpenedProject, fileId: string) {
  const scope = opened.analyses.indexScope(opened.project.root);
  const found = scope?.signal && await opened.analyses.searchIndex(scope, { kind: "hosts", fileId }, NEVER);
  const seen = new Set<string>();
  const candidates = (found && found.kind === "hosts" ? found.candidates : []).filter(({ shader }) => !seen.has(shader) && seen.add(shader));
  const own = candidates.filter(({ shader }) => !opened.files.readOnly(shader));
  return own.length ? own : candidates;
}

/** The project's own programs that include one of the headers. */
export async function programsWith(opened: OpenedProject, headers: readonly string[]): Promise<string[]> {
  const found = await Promise.all(headers.filter(isShaderHeader).map((header) => hostsOf(opened, header)));
  return [...new Set(found.flat().map(({ shader }) => shader))].filter((shader) => !opened.files.readOnly(shader));
}

/** What the type has, where a member is asked for that it does not have. */
async function membersInstead({ service, fileId, profile }: DocumentContext, { code, line, column }: Finding): Promise<string[]> {
  if (code !== "HLSL_UNKNOWN_MEMBER") return [];
  const items = await service.completion(fileId, { line, col: column }, profile);
  return items.map(({ label, detail }) => (detail.includes(label) ? detail : `${detail} ${label}`.trim())).slice(0, MAX_MEMBERS);
}

const problemKey = ({ code, message }: EngineDiagnostic) => JSON.stringify([code, messageText(message)]);
/** How often each problem is there, wherever it is: an edit moves the others. */
function counted(diagnostics: readonly EngineDiagnostic[]): Map<string, number> {
  const count = new Map<string, number>();
  for (const found of diagnostics) if (found.severity !== "info") count.set(problemKey(found), (count.get(problemKey(found)) ?? 0) + 1);
  return count;
}

/** Tries each fix on the text of the document: the problem has to go, and none may come. */
class FixTrial {
  private left = MAX_TRIED_FIXES;

  private readonly nextVersion: () => number;

  constructor(nextVersion: () => number) {
    this.nextVersion = nextVersion;
  }

  async verified(context: DocumentContext, text: string, version: number, problem: Diagnostic, edits: readonly Edit[]): Promise<boolean> {
    if (this.left-- <= 0) return false;
    const { service, fileId, profile } = context;
    const diagnosed = async () => (await service.fileView(fileId, profile, always))?.diagnostics ?? [];
    const before = await diagnosed();
    const { start } = problem.range;
    const found = before.filter(({ line, col }) => line === start.line + 1 && col === start.character + 1);
    if (!found.length) return false;
    const file = new SourceFile(fileId, normalizedSource(text)!);
    let fixed = file.text;
    for (const { line, column, endLine, endColumn, text: added } of [...edits].sort((a, b) => b.line - a.line || b.column - a.column)) {
      fixed = fixed.slice(0, file.offsetOf({ line, col: column })) + added + fixed.slice(file.offsetOf({ line: endLine, col: endColumn }));
    }
    // The service alone gets the text: the project's index stays that of the files.
    service.setDocument(fileId, fixed, this.nextVersion());
    const [had, has] = [before, await diagnosed()].map(counted);
    service.setDocument(fileId, text, version);
    return found.map(problemKey).some((key) => (has.get(key) ?? 0) < (had.get(key) ?? 0)) && [...has].every(([key, count]) => count <= (had.get(key) ?? 0));
  }
}

/** One problem, as an editor is given it and as it is told here. */
type Shown = { found: Diagnostic; finding: Finding };

/** The problems of one file, each once in whatever programs it is found. */
class Problems {
  private readonly opened: OpenedProject;
  private readonly fileId: string;
  private readonly all = new Map<string, Shown>();

  constructor(opened: OpenedProject, fileId: string) {
    this.opened = opened;
    this.fileId = fileId;
  }

  get findings(): Finding[] {
    return [...this.all.values()].map(({ finding }) => finding);
  }

  /** Those that were not there yet. */
  add(diagnostics: readonly Diagnostic[]): Shown[] {
    return diagnostics.flatMap((found) => {
      const finding = this.toFinding(found);
      const key = JSON.stringify([finding.code, finding.message, finding.line, finding.column]);
      if (this.all.has(key)) return [];
      const shown = { found, finding };
      this.all.set(key, shown);
      return [shown];
    });
  }

  /** What Unity said when it imported the text that is on disk now. A problem that the analyzer has too stays once, as severe as Unity found it. */
  addUnity(uri: string): void {
    const known = [...this.all.values()];
    const merged = this.opened.messages.merged(uri, known.map(({ found }) => found), null);
    for (const [i, { finding }] of known.entries()) finding.severity = severityOf(merged[i].severity);
    this.add(merged.slice(known.length));
  }

  private toFinding({ range: { start }, severity, code, source, message, relatedInformation = [] }: Diagnostic): Finding {
    const { opened, fileId } = this;
    const related = relatedInformation.flatMap(({ location, message: about }) => {
      const id = opened.fileIdOf(documentPath(location.uri) ?? "");
      return id ? [{ ...opened.place(id, location.range.start.line + 1, location.range.start.character + 1), message: about }] : [];
    });
    return { ...opened.place(fileId, start.line + 1, start.character + 1), by: source === UNITY_SOURCE ? "unity" : "analyzer",
      severity: severityOf(severity), code: String(code ?? "UNITY"), message: String(message), related, members: [], fixes: [], under: null };
  }
}

/** Looks for the fixes of what was found in one program, and tries them. */
async function findFixes(opened: OpenedProject, shown: DocumentContext, { uri, text, version }: { uri: string; text: string; version: number }, problems: readonly Shown[], trial: FixTrial): Promise<void> {
  const diagnostics = problems.map(({ found }) => found);
  const actions = [...await quickFixes(shown, uri, version, diagnostics, always), ...await includeActions(opened.analyses, shown, uri, version, diagnostics, NEVER, always)];
  const tried = new Set<string>();
  for (const { found, finding } of problems) {
    // The same problem in another line has the same fix.
    const same = JSON.stringify([finding.code, finding.message]);
    if (tried.has(same)) continue;
    tried.add(same);
    const offered = actions.filter((candidate) => candidate.diagnostics?.includes(found)).map((action) => ({ title: action.title, edits: editsOf(action) })).filter(({ edits }) => edits.length);
    for (const fix of offered.length ? offered : await namesInstead(opened, shown, text, finding)) {
      finding.fixes.push({ ...fix, verified: await trial.verified(shown, text, version, found, fix.edits) });
    }
  }
}

/** `fixes`: whether to look for fixes and to try them. */
export async function checkFile(opened: OpenedProject, fileId: string, { fixes = true } = {}): Promise<FileCheck | null> {
  const { analyses, files } = opened;
  if (!isCheckedFile(fileId)) return null;
  if (files.readOnly(fileId)) return { analyzed: [], findings: [], notChecked: [{ what: fileId, why: "Unity keeps this file, and changes to it are lost" }] };
  return opened.withDocument(fileId, async (uri, text, version) => {
    const notChecked: Gap[] = [];
    const problems = new Problems(opened, fileId);
    const indexed = analyses.indexScope(opened.project.root)?.signal !== undefined;
    if (!isSourceFile(fileId)) {
      if (!indexed) return { analyzed: [], findings: [], notChecked: [{ what: `the names in ${fileId}`, why: "the project index is not ready" }] };
      problems.add(await diagnosticsOf(analyses, uri, null, UNRESOLVED, always) ?? []);
      return { analyzed: [{ file: fileId, keywords: [] }], findings: problems.findings, notChecked };
    }
    const context = await analyses.documentContext(uri);
    if (!context) return null;
    const hosts = isProgram(fileId) ? [] : await hostsOf(opened, fileId);
    const views = await viewsOf(opened, context, text, hosts.slice(0, MAX_HOSTS));
    if (hosts.length > MAX_HOSTS) notChecked.push({ what: `${fileId} in ${hosts.length - MAX_HOSTS} more shaders that include it`, why: `it is read in ${MAX_HOSTS} at most` });
    if (!isProgram(fileId) && !views.some(({ context: { profile } }) => profile.host)) {
      notChecked.push({ what: `the stage rules of ${fileId}, and what a shader declares before it`, why: indexed ? "no shader of the project includes it" : "the project index is not ready, which knows the shaders that include it" });
    }
    if (!indexed) notChecked.push({ what: "includes to add, and the names of other files", why: "the project index is not ready" });
    const trial = new FixTrial(() => opened.nextVersion());
    const notOnDisk = new Set(packagesNotOnDisk(opened.project));
    for (const { context: shown } of views) {
      const answer = await shown.service.fileViewWithDependencies(fileId, shown.profile);
      const unresolved = answer?.read?.unresolved ?? [];
      for (const include of unresolved) {
        const name = /^Packages\/([^/]+)\//.exec(include)?.[1];
        if (name && notOnDisk.delete(name)) notChecked.push({ what: `what ${fileId} includes from ${name}`, why: "the package is not on disk. Unity puts it there when it opens the project" });
      }
      const added = problems.add(await diagnosticsOf(analyses, uri, { context: shown, view: answer?.view ?? null, incomplete: unresolved.length > 0 }, UNRESOLVED, always) ?? []);
      for (const { finding } of added) finding.members = await membersInstead(shown, finding);
      if (fixes && added.length) await findFixes(opened, shown, { uri, text, version }, added, trial);
    }
    problems.addUnity(uri);
    return { analyzed: views.flatMap(({ reads }) => reads), findings: problems.findings, notChecked };
  });
}

/** The names of the project that a name nothing declares may stand for. The analyses of an editor know those of the file and its includes alone. */
async function namesInstead(opened: OpenedProject, context: DocumentContext, text: string, { code, line, column }: Finding): Promise<Omit<Fix, "verified">[]> {
  const scope = opened.analyses.indexScope(opened.project.root);
  if (code !== "HLSL_UNRESOLVED" || !scope?.signal) return [];
  const [name] = /^\w+/.exec(new SourceFile(context.fileId, normalizedSource(text)!).lineText(line).slice(column - 1)) ?? [];
  const help = name === undefined ? null : await opened.analyses.searchIndex(scope, { kind: "symbolHelp", name }, NEVER);
  return help?.kind !== "symbolHelp" ? [] : [...help.instead, ...help.similar].map((other) =>
    ({ title: `Write '${other}'`, edits: [{ line, column, endLine: line, endColumn: column + name!.length, text: other }] }));
}

const editsOf = ({ edit }: CodeAction): Edit[] => (edit?.documentChanges ?? []).flatMap((change) => ("edits" in change ? change.edits.flatMap((each) => ("newText" in each ? [editOf(each)] : [])) : []));
