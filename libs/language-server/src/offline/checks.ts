// Checks a file as an editor would show it, in every program Unity makes of
// it: all the passes of a .shader, all the kernels of a compute shader, both
// kinds a .urtshader is compiled as, and for a header the shaders that
// include it.
import { DiagnosticSeverity, type CodeAction, type Diagnostic, type Range } from "vscode-languageserver/node";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isComputeShader, isProgram, isUnifiedRayTracingShader } from "@clerin/shader-engine/unit/file-kind";
import { wholeFilePasses } from "@clerin/shader-engine/unit/file-unit";
import { kernelsOf, sameMacros } from "@clerin/shader-engine/unit/kernels";
import { HARDWARE_RAY_TRACING_PROFILE } from "@clerin/shader-engine/unit/unified-ray-tracing";
import { diagnosticsOf } from "../document-diagnostics";
import { includeActions } from "../features/include-actions";
import { groupContext, previewOwner } from "../features/keywords";
import { quickFixes } from "../features/quick-fixes";
import { messageText } from "../messages";
import type { DocumentContext } from "../project/project-analyses";
import { documentPath } from "../project/graph-shaders";
import { isCSharpFile, isSourceFile, normalizedSource } from "../project/project-files";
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
const keyOf = ({ code, message, line, column }: Pick<Finding, "code" | "message" | "line" | "column">) => JSON.stringify([code, message, line, column]);

/** One program the file is read in. */
type View = { context: DocumentContext; reads: Read[] };

async function keywordsOn(context: DocumentContext, line: number): Promise<string[]> {
  const declared = await context.service.passKeywords(context.fileId, line, context.profile);
  return (declared?.groups ?? []).map(groupContext(context, previewOwner(context), declared!.passName)).flatMap(({ applied: { value } }) => (value ? [value] : []));
}

async function viewsOf(opened: OpenedProject, context: DocumentContext, text: string, hosts: readonly { shader: string; pass: { subShader: number; pass: number } | null }[]): Promise<View[]> {
  const { fileId, service, profile } = context;
  const as = (changed: Partial<DocumentContext["profile"]>): DocumentContext => ({ ...context, profile: { ...profile, ...changed } });
  if (isShaderFile(fileId)) {
    const passes = await service.programPasses(fileId);
    return [{ context, reads: await Promise.all(passes.map(async ({ label, lines }) => ({ file: fileId, pass: label, keywords: await keywordsOn(context, lines[0]) }))) }];
  }
  if (isUnifiedRayTracingShader(fileId)) {
    const others = profile.keywords.filter((keyword) => keyword !== HARDWARE_RAY_TRACING_PROFILE);
    return Promise.all((["compute", "hardware"] as const).map(async (backend) => {
      const chosen = as({ keywords: backend === "hardware" ? [...others, HARDWARE_RAY_TRACING_PROFILE] : others });
      return { context: chosen, reads: [{ file: fileId, backend, keywords: await keywordsOn(chosen, 1) }] };
    }));
  }
  if (isComputeShader(fileId)) {
    const file = new SourceFile(fileId, normalizedSource(text)!);
    const kernels = kernelsOf(file);
    return Promise.all(wholeFilePasses(file).map(async (pass) => {
      const chosen = as({ host: pass && { shader: fileId, pass } });
      const same = pass ? kernels.filter((kernel) => sameMacros(kernel, kernels[pass.pass])).map(({ name }) => name) : [];
      return { context: chosen, reads: [{ file: fileId, ...(same.length ? { kernels: same } : {}), keywords: await keywordsOn(chosen, 1) }] };
    }));
  }
  const views: View[] = [];
  for (const { shader, pass } of hosts.length ? hosts : [profile.host ?? { shader: undefined, pass: null }]) {
    const host = shader === undefined ? null : { shader, pass };
    const chosen = host ? as({ keywords: context.profiles.keywords(host.shader), host }) : context;
    const label = pass && (await service.programPasses(shader!)).find((choice) => choice.subShader === pass.subShader && choice.pass === pass.pass)?.label;
    views.push({ context: chosen, reads: [{ file: fileId, ...(shader ? { shader } : {}), ...(label ? isComputeShader(shader!) ? { kernels: [label] } : { pass: label } : {}), keywords: host ? await keywordsOn(chosen, 1) : [] }] });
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
    const counts = async () => {
      const count = new Map<string, number>();
      for (const { code, severity, message } of (await service.fileView(fileId, profile, always))?.diagnostics ?? []) {
        if (severity === "info") continue;
        const key = JSON.stringify([code, messageText(message)]);
        count.set(key, (count.get(key) ?? 0) + 1);
      }
      return count;
    };
    const before = await service.fileView(fileId, profile, always);
    const { start } = problem.range;
    const found = before?.diagnostics?.filter(({ line, col }) => line === start.line + 1 && col === start.character + 1) ?? [];
    if (!found.length) return false;
    const had = await counts();
    const file = new SourceFile(fileId, normalizedSource(text)!);
    let fixed = file.text;
    for (const { line, column, endLine, endColumn, text: added } of [...edits].sort((a, b) => b.line - a.line || b.column - a.column)) {
      fixed = fixed.slice(0, file.offsetOf({ line, col: column })) + added + fixed.slice(file.offsetOf({ line: endLine, col: endColumn }));
    }
    // The service alone gets the text: the project's index stays that of the files.
    service.setDocument(fileId, fixed, this.nextVersion());
    const has = await counts();
    service.setDocument(fileId, text, version);
    return found.some(({ code, message }) => {
      const key = JSON.stringify([code, messageText(message)]);
      return (has.get(key) ?? 0) < (had.get(key) ?? 0);
    }) && [...has].every(([key, count]) => count <= (had.get(key) ?? 0));
  }
}

/** `fixes`: whether to look for fixes and to try them. */
export async function checkFile(opened: OpenedProject, fileId: string, { fixes = true } = {}): Promise<FileCheck | null> {
  const { analyses, files } = opened;
  if (files.readOnly(fileId)) return { analyzed: [], findings: [], notChecked: [{ what: fileId, why: "Unity keeps this file, and changes to it are lost" }] };
  return opened.withDocument(fileId, async (uri, text, version) => {
    const notChecked: Gap[] = [];
    const findings = new Map<string, Finding>();
    const toFinding = (found: Diagnostic): Finding => {
      const { range: { start }, severity, code, source, message, relatedInformation = [] } = found;
      const related = relatedInformation.flatMap(({ location, message: about }) => {
        const id = files.fileIdOf(documentPath(location.uri) ?? "");
        return id ? [{ ...opened.place(id, location.range.start.line + 1, location.range.start.character + 1), message: about }] : [];
      });
      return { ...opened.place(fileId, start.line + 1, start.character + 1), by: source === "unity" ? "unity" as const : "analyzer" as const,
        severity: severityOf(severity), code: String(code ?? "UNITY"), message: String(message), related, members: [], fixes: [], under: null };
    };
    const add = (found: Diagnostic): Finding | null => {
      const finding = toFinding(found);
      const key = keyOf(finding);
      if (findings.has(key)) return null;
      findings.set(key, finding);
      return finding;
    };
    const indexed = analyses.indexScope(opened.project.root)?.signal !== undefined;
    if (!isSourceFile(fileId)) {
      if (!indexed) return { analyzed: [], findings: [], notChecked: [{ what: `the names in ${fileId}`, why: "the project index is not ready" }] };
      for (const found of await diagnosticsOf(analyses, uri, null, UNRESOLVED, always) ?? []) add(found);
      return { analyzed: [{ file: fileId, keywords: [] }], findings: [...findings.values()], notChecked };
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
    for (const { context: shown } of views) {
      const answer = await shown.service.fileViewWithDependencies(fileId, shown.profile);
      const view = { context: shown, view: answer?.view ?? null, incomplete: !!answer?.read?.unresolved.length };
      const diagnostics = await diagnosticsOf(analyses, uri, view, UNRESOLVED, always) ?? [];
      const added = diagnostics.flatMap((found) => {
        const finding = add(found);
        return finding ? [{ found, finding }] : [];
      });
      for (const { finding } of added) finding.members = await membersInstead(shown, finding);
      if (!fixes || !added.length) continue;
      const shownNow = added.map(({ found }) => found);
      const actions = [...await quickFixes(shown, uri, version, shownNow, always), ...await includeActions(analyses, shown, uri, version, shownNow, NEVER, always)];
      const tried = new Map<string, Finding>();
      for (const { found, finding } of added) {
        // The same problem in another line has the same fix.
        const same = JSON.stringify([finding.code, finding.message]);
        const known = tried.get(same);
        if (known) continue;
        tried.set(same, finding);
        const offered = actions.filter((candidate) => candidate.diagnostics?.includes(found)).map((action) => ({ title: action.title, edits: editsOf(action) })).filter(({ edits }) => edits.length);
        for (const fix of offered.length ? offered : await namesInstead(opened, shown, text, finding)) {
          finding.fixes.push({ ...fix, verified: await trial.verified(shown, text, version, found, fix.edits) });
        }
      }
    }
    // What Unity said when it imported the text that is on disk now.
    const known = [...findings.values()];
    opened.messages.merged(uri, known.map(asDiagnostic), null).forEach((found, i) => {
      if (known[i]) known[i].severity = severityOf(found.severity);
      else add(found);
    });
    return { analyzed: views.flatMap(({ reads }) => reads), findings: [...findings.values()], notChecked };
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

const SEVERITIES: Record<Severity, DiagnosticSeverity> = { error: DiagnosticSeverity.Error, warning: DiagnosticSeverity.Warning, info: DiagnosticSeverity.Information };
/** For `UnityMessages`, where a problem that the analyzer found too stays once, as severe as Unity found it. */
const asDiagnostic = ({ line, column, severity, code, message }: Finding): Diagnostic => {
  const at = { line: line - 1, character: column - 1 };
  return { range: { start: at, end: at }, severity: SEVERITIES[severity], code, message, source: "unity-shader" };
};
