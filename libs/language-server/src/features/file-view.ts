// What the server publishes for an open document after each analysis: its
// diagnostics and its inactive code. A client that declares the capability
// draws the inactive code from `unityShader/fileView`, with the disabled macro
// names; others get the inactive code as Hint diagnostics tagged Unnecessary,
// which editors fade, and the names by their semantic token modifier.
import { DiagnosticSeverity, DiagnosticTag, type Diagnostic, type DiagnosticRelatedInformation, type Range } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { Diagnostic as EngineDiagnostic } from "@clerin/shader-engine/language-service/diagnostics";
import type { FileViewAnswer } from "@clerin/shader-engine/language-service/language-service";
import type { InactiveSpan } from "@clerin/shader-engine/services/file-view";
import { SEMANTIC_TOKEN_MODIFIERS, type SemanticToken } from "@clerin/shader-engine/services/semantic-tokens";
import { message, type Message } from "@clerin/shader-engine/text/message";
import { isComputeShader } from "@clerin/shader-engine/unit/file-kind";
import { messageText } from "../messages";
import type { VariantFinding } from "../indexing/variant-check";
import { isShaderHeader, type FileViewParams, type VariantProblem } from "../protocol";
import type { DocumentContext } from "../project/project-analyses";
import type { IncludeSuggestion } from "../indexing/auto-include";
import { fileUri, lspRange, lspSpan } from "./positions";

/** The name editors show beside these diagnostics. */
export const SOURCE = "unity-shader";
/** The name beside those that are not in what the document is shown under. */
const VARIANT_SOURCE = "unity-shader variant";

const SEVERITIES = { error: DiagnosticSeverity.Error, warning: DiagnosticSeverity.Warning, info: DiagnosticSeverity.Information };

const DISABLED = 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf("disabled");

/** How `HLSL_UNRESOLVED` is reported, as the setting `unityShader.diagnostics.unresolved` says; `off` drops it. */
export type UnresolvedSeverity = "error" | "warning" | "information" | "hint" | "off";

const UNRESOLVED_SEVERITIES: Record<UnresolvedSeverity, DiagnosticSeverity | null> = {
  error: DiagnosticSeverity.Error,
  warning: DiagnosticSeverity.Warning,
  information: DiagnosticSeverity.Information,
  hint: DiagnosticSeverity.Hint,
  off: null,
};

/** The setting's value, or its default for a value it does not have. */
export function unresolvedSeverity(value: unknown): UnresolvedSeverity {
  return typeof value === "string" && Object.hasOwn(UNRESOLVED_SEVERITIES, value) ? (value as UnresolvedSeverity) : "warning";
}

const spanRange = (span: InactiveSpan): Range => lspSpan({ line: span.startLine, col: span.startCol, endLine: span.endLine, endCol: span.endCol });
const tokenRange = (token: SemanticToken): Range => lspSpan({ line: token.line, col: token.col, endLine: token.line, endCol: token.col + token.length });

/** What a missing include can explain. */
export const NOT_DECLARED: ReadonlySet<string> = new Set(["HLSL_UNRESOLVED", "HLSL_UNKNOWN_TYPE"]);

// What a header without its shader reports for every name and macro the shader declares before it.
const NEED_SHADER = new Set(["HLSL_UNKNOWN_TYPE", "HLSL_UNRESOLVED", "HLSL_PARSE"]);

/** The document's diagnostics; none for a file Unity keeps, which its user cannot fix. `incomplete`: an include of its analysis was not found. */
export function documentDiagnostics(context: DocumentContext, view: FileViewAnswer | null, unresolved: UnresolvedSeverity,
  includes: readonly IncludeSuggestion[] = [], incomplete = false,
): Diagnostic[] {
  if (!view?.diagnostics || context.files.readOnly(context.fileId)) return [];
  const { standalone, unopened, packages } = context.project;
  // Without Unity's packages, or a header that only another engine or build
  // finds, their names and macros are unknown, so nothing the HLSL parser or
  // binder finds is certain.
  const alone = standalone !== undefined && !packages;
  const uncertain = alone || (incomplete && (standalone !== undefined || unopened === true));
  const hostless = isShaderHeader(context.fileId) && !context.profile.host;
  return view.diagnostics.flatMap((found) => {
    const ofCode = found.code.startsWith("HLSL_");
    // No index of an unopened project can find the shader that would tell.
    const untold = hostless && unopened && NEED_SHADER.has(found.code);
    // The macros and overloads of a shader that includes the header can change what any of its code means.
    const severity = (uncertain && ofCode) || untold ? null
      : alone && isMissingPackage(found) ? DiagnosticSeverity.Information : weakened(severityOf(found, unresolved), hostless && ofCode);
    if (severity === null) return [];
    const include = NOT_DECLARED.has(found.code) ? includes.find((item) => item.line === found.line &&
      item.startCol === found.col && item.endCol === found.endCol) : undefined;
    const related = relatedInformation(context, found);
    return [{
      range: lspSpan(found),
      severity,
      code: include ? "HLSL_NOT_INCLUDED" : found.code,
      source: SOURCE,
      message: messageText(include ? message("hlsl.availableThrough", { name: include.name, headers: include.headers.map((header) => `'${header}'`).join(", ") })
        : found.message),
      ...(related.length > 0 ? { relatedInformation: related } : {}),
    }];
  });
}

/** At most a warning, when the file alone cannot tell whether it is wrong. */
const weakened = (severity: DiagnosticSeverity | null, uncertain: boolean) =>
  severity !== null && uncertain && severity < DiagnosticSeverity.Warning ? DiagnosticSeverity.Warning : severity;

// Unity's own includes: a package's file, or a .cginc, which the editor has.
const isMissingPackage = ({ message: { key, args } }: EngineDiagnostic) =>
  key === "pp.includeNotFound" && /^Packages\/|\.cginc$/i.test(String(args?.path));

const severityOf = ({ code, severity }: EngineDiagnostic, unresolved: UnresolvedSeverity) =>
  code === "HLSL_UNRESOLVED" ? UNRESOLVED_SEVERITIES[unresolved] : SEVERITIES[severity];

function relatedInformation({ files }: DocumentContext, { related = [] }: EngineDiagnostic): DiagnosticRelatedInformation[] {
  return related.flatMap((at) => {
    const uri = fileUri(files, at.fileId);
    return uri ? [{ location: { uri, range: lspSpan(at) }, message: messageText(at.message) }] : [];
  });
}

/** A diagnostic found under other keywords or in another pass, with where that is; null when the setting drops it. */
export function variantDiagnostic(context: DocumentContext, { found, shader, pass, line, changes, material }: VariantFinding, unresolved: UnresolvedSeverity): Diagnostic | null {
  const severity = severityOf(found, unresolved);
  if (severity === null) return null;
  const at = (fileId: string, line: number, text: Message): DiagnosticRelatedInformation[] => {
    const uri = fileUri(context.files, fileId);
    return uri ? [{ location: { uri, range: lspRange({ line, col: 1, length: 0 }) }, message: messageText(text) }] : [];
  };
  const keywords = changes.map(({ keyword, on }) => (on ? keyword : `!${keyword}`)).join(", ");
  const passName = pass === null ? shader : `${pass} (${shader})`;
  const kernel = isComputeShader(shader);
  const seen = !changes.length ? (kernel ? message("variant.kernel", { kernel: passName }) : message("variant.pass", { pass: passName }))
    : material ? message("variant.material", { keywords, material }) : message("variant.keywords", { keywords });
  const related = [
    ...relatedInformation(context, found),
    ...changes.flatMap(({ keyword, pragma }) => (pragma ? at(pragma.fileId, pragma.line, message("variant.declared", { keyword })) : [])),
    ...(line === null ? [] : at(shader, line, kernel ? message("variant.kernelHost", { kernel: passName }) : message("variant.host", { pass: passName }))),
  ];
  return {
    range: lspSpan(found), severity, code: found.code, source: VARIANT_SOURCE,
    message: `${messageText(found.message).replace(/[^.!?。]$/, "$&.")} ${messageText(seen)}`,
    ...(related.length ? { relatedInformation: related } : {}),
  };
}

/** A diagnostic as a variant report tells it; null when the setting drops it. */
export function variantProblem({ files }: DocumentContext, fileId: string, found: EngineDiagnostic, unresolved: UnresolvedSeverity): VariantProblem | null {
  const severity = severityOf(found, unresolved);
  if (severity === null) return null;
  const { start } = lspSpan(found);
  return {
    fileId, uri: fileUri(files, fileId) ?? null, line: start.line, character: start.character, code: found.code, message: messageText(found.message),
    severity: severity === DiagnosticSeverity.Error ? "error" : severity === DiagnosticSeverity.Warning ? "warning" : "info",
  };
}

/** The inactive code and the disabled macro names of the document's view, for `unityShader/fileView`. */
export function inactiveCode(view: FileViewAnswer | null): Pick<FileViewParams, "inactiveLines" | "inactiveSpans" | "disabledNames"> {
  const inactive = view?.inactive ?? [];
  // A name on a skipped line (an `#elif` after a branch that is off) is dimmed with its line.
  const active = (token: SemanticToken) => !inactive.some((range) => token.line >= range.startLine && token.line <= range.endLine);
  return {
    inactiveLines: inactive.map((range): [number, number] => [range.startLine - 1, range.endLine - 1]),
    inactiveSpans: (view?.inactiveSpans ?? []).map(spanRange),
    disabledNames: (view?.tokens ?? []).filter((token) => (token.modifiers & DISABLED) !== 0 && active(token)).map(tokenRange),
  };
}

/** The inactive code as Hint diagnostics tagged Unnecessary, for a client that does not draw it itself. */
export function inactiveDiagnostics(view: FileViewAnswer | null, document: TextDocument): Diagnostic[] {
  const hint = (range: Range, text: Message): Diagnostic => ({
    range,
    severity: DiagnosticSeverity.Hint,
    tags: [DiagnosticTag.Unnecessary],
    code: "INACTIVE_CODE",
    source: SOURCE,
    message: messageText(text),
  });
  const lineEnd = (line: number) => {
    const text = document.getText({ start: { line, character: 0 }, end: { line: line + 1, character: 0 } });
    return { line, character: text.replace(/\r?\n$/, "").length };
  };
  return [
    ...(view?.inactive ?? []).map((range) =>
      hint({ start: { line: range.startLine - 1, character: 0 }, end: lineEnd(range.endLine - 1) }, message("inactive.branch")),
    ),
    ...(view?.inactiveSpans ?? []).map((span) => hint(spanRange(span), message("inactive.argument", { macro: span.macro }))),
  ];
}
