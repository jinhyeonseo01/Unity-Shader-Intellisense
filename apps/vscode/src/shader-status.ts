// What is known of the shader being looked at, a line each: its problems with
// the keywords it is shown with, and how far others were checked.
import { DiagnosticSeverity, l10n, languages, Uri, workspace } from "vscode";
import type { ShaderContext, VariantCount } from "@clerin/shader-language-server/protocol";
import type { StatusKind } from "./controls";
import type { ContextModel } from "./shader-context";
import { variantLimit } from "./variant-report";

/** A line about the shader, which opens what it is about. */
export type StatusLine = { kind: StatusKind; label: string; description?: string; tooltip?: string; action: "problems" | "showProblems" | "variants" };

// The analyzer's diagnostics, and those of Unity's compiler.
const SOURCES = ["unity-shader", "unity"];

export const shaderStatus = (model: ContextModel, { context, uri }: { context: ShaderContext; uri: string }, shown: boolean): StatusLine[] =>
  [shown ? problems(model, context, uri) : { action: "showProblems", kind: "none", label: l10n.t("Errors and warnings are hidden"), tooltip: l10n.t("Show errors and warnings") }, ...variants(model, context, uri)];

/** The analyzer's and Unity's problems in the pass, only once they are those of the current text. */
function problems(model: ContextModel, { passLines }: ShaderContext, uri: string): StatusLine {
  const action = "problems" as const;
  if (!model.checked(uri)) return { action, kind: "busy", label: l10n.t("Checking for problems") };
  const found = languages.getDiagnostics(Uri.parse(uri)).filter(({ source = "", range, severity }) => SOURCES.includes(source) && severity <= DiagnosticSeverity.Information
    && (!passLines || (range.start.line >= passLines[0] && range.start.line <= passLines[1])));
  const count = (severity: DiagnosticSeverity) => found.filter((diagnostic) => diagnostic.severity === severity).length;
  const errors = count(DiagnosticSeverity.Error);
  const warnings = count(DiagnosticSeverity.Warning);
  const tooltip = l10n.t("with these keywords");
  if (!found.length) return { action, kind: "ok", label: l10n.t("No problems found"), tooltip };
  return { action, tooltip, kind: errors ? "error" : warnings ? "warning" : "none", label: l10n.t("Errors {0}, warnings {1}, notes {2}", errors, warnings, found.length - errors - warnings) };
}

/** How far the last save was checked under other keywords. */
function variants(model: ContextModel, { project: { standalone } }: ShaderContext, uri: string): StatusLine[] {
  // It takes the index, which a folder outside a project has not.
  if (standalone || workspace.getConfiguration("unityShader", Uri.parse(uri)).get("diagnostics.variants") === "off") return [];
  const { state = "cleared", platform = null, count = null, problems = 0 } = model.variantChecks.get(uri) ?? {};
  const line = { action: "variants" as const, tooltip: variantTooltip(count, platform) };
  if (state === "index") return [{ ...line, kind: "busy", label: l10n.t("Waiting for the index to check keyword combinations") }];
  if (state === "checking") return [{ ...line, kind: "busy", label: l10n.t("Checking keyword combinations"), description: count ? l10n.t("{0} checked", count.checked) : undefined }];
  if (state === "noIndex") return [{ ...line, kind: "none", label: l10n.t("No shader index to check keyword combinations with") }];
  if (state !== "done" || !count) return [{ ...line, kind: "none", label: l10n.t("Keyword combinations not checked"), description: l10n.t("checked when the file is saved") }];
  const { checked, total, limit } = count;
  const description = limit ? [l10n.t("{0} of {1} checked", checked, total), variantLimit(limit)].join(", ") : l10n.t("in {0} keyword combinations", checked);
  return [problems ? { ...line, description, kind: "warning", label: l10n.t("Further problems: {0}", problems) } : { ...line, description, kind: "ok", label: l10n.t("No further problems found") }];
}

function variantTooltip(count: VariantCount | null, platform: string | null): string | undefined {
  if (!count) return undefined;
  const { checked, total, passes, totalPasses, limit, materials } = count;
  return [
    [l10n.t("{0} of {1} checked", checked, total), limit && variantLimit(limit)].filter(Boolean).join(", "),
    l10n.t("Passes: {0} of {1}", passes, totalPasses),
    platform && l10n.t("Platform: {0}", platform),
    l10n.t("Materials: {0}", materials.known),
    materials.unknown && l10n.t("Materials whose keywords are not known: {0}", materials.unknown),
    !materials.complete && l10n.t("Some assets could not be read, so materials can be missing"),
    l10n.t("Checked: what is shown, the materials, a new material and that with one keyword changed. Other combinations can have problems."),
    l10n.t("The report lists the checked combinations"),
  ].filter(Boolean).join("\n");
}
