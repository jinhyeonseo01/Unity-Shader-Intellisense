// What the server publishes for an open document after each analysis: its
// diagnostics and its inactive code. A client that declares the capability
// draws the inactive code from `unityShader/fileView`; others get it as Hint
// diagnostics tagged Unnecessary, which editors fade.
import { DiagnosticSeverity, DiagnosticTag, type Diagnostic, type Range } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { FileViewAnswer } from "@clerin/shader-engine/language-service/language-service";
import type { InactiveSpan } from "@clerin/shader-engine/services/file-view";
import type { FileViewParams } from "../protocol";
import type { DocumentContext } from "../project/project-analyses";
import { fileUri, lspSpan } from "./positions";

/** The name editors show beside these diagnostics. */
const SOURCE = "unity-shader";

const SEVERITIES = { error: DiagnosticSeverity.Error, warning: DiagnosticSeverity.Warning, info: DiagnosticSeverity.Information };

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

/** The document's diagnostics; none for a file Unity keeps, which its user cannot fix. */
export function documentDiagnostics(context: DocumentContext, view: FileViewAnswer | null, unresolved: UnresolvedSeverity): Diagnostic[] {
  if (!view?.diagnostics || context.files.readOnly(context.fileId)) return [];
  return view.diagnostics.flatMap((found) => {
    const severity = found.code === "HLSL_UNRESOLVED" ? UNRESOLVED_SEVERITIES[unresolved] : SEVERITIES[found.severity];
    if (severity === null) return [];
    const related = (found.related ?? []).flatMap((at) => {
      const uri = fileUri(context.files, at.fileId);
      return uri ? [{ location: { uri, range: lspSpan(at) }, message: at.message }] : [];
    });
    return [{
      range: lspSpan(found),
      severity,
      code: found.code,
      source: SOURCE,
      message: found.message,
      ...(related.length > 0 ? { relatedInformation: related } : {}),
    }];
  });
}

/** The inactive code of the document's view, for `unityShader/fileView`. */
export function inactiveCode(view: FileViewAnswer | null): Pick<FileViewParams, "inactiveLines" | "inactiveSpans"> {
  return {
    inactiveLines: (view?.inactive ?? []).map((range): [number, number] => [range.startLine - 1, range.endLine - 1]),
    inactiveSpans: (view?.inactiveSpans ?? []).map(spanRange),
  };
}

/** The inactive code as Hint diagnostics tagged Unnecessary, for a client that does not draw it itself. */
export function inactiveDiagnostics(view: FileViewAnswer | null, document: TextDocument): Diagnostic[] {
  const hint = (range: Range, message: string): Diagnostic => ({
    range,
    severity: DiagnosticSeverity.Hint,
    tags: [DiagnosticTag.Unnecessary],
    code: "INACTIVE_CODE",
    source: SOURCE,
    message,
  });
  const lineEnd = (line: number) => {
    const text = document.getText({ start: { line, character: 0 }, end: { line: line + 1, character: 0 } });
    return { line, character: text.replace(/\r?\n$/, "").length };
  };
  return [
    ...(view?.inactive ?? []).map((range) =>
      hint({ start: { line: range.startLine - 1, character: 0 }, end: lineEnd(range.endLine - 1) }, "Inactive: the preprocessor skips this branch."),
    ),
    ...(view?.inactiveSpans ?? []).map((span) => hint(spanRange(span), `Inactive: the expansion of ${span.macro} drops this argument.`)),
  ];
}
