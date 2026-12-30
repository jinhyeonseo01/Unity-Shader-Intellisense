// The profile a file's queries are answered under, and who answers them. The
// index holds precomputed answers for one profile of each package file (no
// keywords, in the context its unit names); it answers a query only when the
// query's profile is exactly that one. Every other profile, and every
// document, is analyzed.

import { isShaderFile } from "../shaderlab/shaderlab-parser";
import type { PassId } from "../unit/unity-pass-unit";
import { isWholeFileProgram } from "../unit/file-unit";
import type { AnalysisHost, PackageContext } from "../unit/package-units";

/** What the user selected for a file: keywords, and a host `.shader` (and one of its passes). */
export type ProfileInput = { keywords: readonly string[]; hostShader: string | null; hostPass: PassId | null };

/** The profile a query runs under, and whether the index or an analysis answers it. */
export type ResolvedProfile = { keywords: string[]; host: AnalysisHost | null; source: "index" | "analysis" };

const ANALYZED_CONTEXTS = new Set(["host", "own-passes", "standalone"]);

/**
 * `index`: null for a file the index does not hold (a document), else the
 * analysis context of its index unit (null when the unit gave none). A
 * package file the index analyzed in no context (a .shader without program
 * passes) has only the index. The host setting matters only for a header
 * analyzed in a host pass, and only when it names another shader or a pass; a
 * .shader names itself as host with the pass its shared code shows as, and a
 * compute shader with the kernel it is read as.
 */
export function resolveProfile(fileId: string, input: ProfileInput, index: { context: PackageContext | null } | null): ResolvedProfile {
  const keywords = [...new Set(input.keywords)].sort();
  // The index is built for the auto pass of a .shader and the first kernel of a compute shader, so only a chosen one is a host.
  const viewHost = (isShaderFile(fileId) || isWholeFileProgram(fileId)) && input.hostShader === fileId && input.hostPass ? { shader: fileId, pass: input.hostPass } : null;
  if (index === null) return { keywords, host: viewHost, source: "analysis" };
  const context = index.context;
  if (!context || !ANALYZED_CONTEXTS.has(context.kind)) return { keywords, host: null, source: "index" };
  // The auto pass of the index's own shader is the index context (the same rule), so it needs no host.
  const host = context.kind === "host" && input.hostShader && (input.hostShader !== context.shader || input.hostPass !== null)
    ? { shader: input.hostShader, pass: input.hostPass }
    : viewHost;
  return { keywords, host, source: keywords.length === 0 && !host ? "index" : "analysis" };
}
