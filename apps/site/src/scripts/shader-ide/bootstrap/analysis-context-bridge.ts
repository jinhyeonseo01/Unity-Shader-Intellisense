// Host setting of the current file for the analyzer panel. A package header
// is analyzed inside a pass of a host `.shader`; the analysis core (in the
// worker) says which passes of that shader include the header, which one the
// index rule picks and which one is in use. A `.shader` is its own host: its
// pass setting is the pass its shared code (HLSLINCLUDE) shows as. This module only lists the host
// shaders and turns that answer into the panel's state; the profile provider
// (bootstrap.ts) sends the stored choice with every analysis request.

import { hasPassChoice } from "@clerin/shader-engine/unit/file-kind";
import {
  getVirtualFileById,
  isVirtualFileId,
  listVirtualWorkspaceFiles,
} from "../state/virtual-workspace-state";
import { analysisHostChoice, type PassId } from "./index-v6-bridge";
import { resolveAnalysisBridgeSettings } from "./analysis-bridge-settings";
import type {
  AnalysisBridgeOption,
  AnalysisBridgeResolvedState,
  RuntimeState,
} from "./runtime-state-types";

const ANALYSIS_BRIDGE_HLSL_EXTENSIONS = [".hlsl", ".hlsli", ".cginc"];

/** Select value of a pass: `subShader.pass`. */
export const passOptionValue = (pass: PassId): string => `${pass.subShader}.${pass.pass}`;

export function parsePassOptionValue(value: string): PassId | null {
  const match = /^(\d+)\.(\d+)$/.exec(value);
  return match ? { subShader: Number(match[1]), pass: Number(match[2]) } : null;
}

function displayPathOf(state: RuntimeState, fileId: string): string {
  if (isVirtualFileId(fileId)) {
    return getVirtualFileById(state.virtualWorkspace, fileId)?.path || fileId;
  }
  return state.documentState.filesById.get(fileId)?.displayPath || fileId;
}

function collectHostCandidates(state: RuntimeState, ownerFileId: string): AnalysisBridgeOption[] {
  const out = new Map<string, AnalysisBridgeOption>();
  for (const entry of state.documentState.filesById.values()) {
    if (entry.language !== "shaderlab") continue;
    out.set(entry.fileId, { fileId: entry.fileId, displayPath: entry.displayPath });
  }
  for (const file of listVirtualWorkspaceFiles(state.virtualWorkspace)) {
    if (file.language !== "shaderlab") continue;
    out.set(file.fileId, { fileId: file.fileId, displayPath: file.path });
  }
  out.delete(ownerFileId);
  return [...out.values()].sort((left, right) => left.displayPath.localeCompare(right.displayPath, "en", { sensitivity: "base" }));
}

export function getResolvedAnalysisBridgeState(
  state: RuntimeState,
  fileId: string,
): AnalysisBridgeResolvedState | null {
  return state.analysisBridgeResolvedStateByFileId.get(fileId) || null;
}

/** The host shader and pass the file is analyzed in, as last resolved; another key means another analysis. */
export function analysisBridgeContextKey(state: RuntimeState, fileId: string): string {
  const resolved = getResolvedAnalysisBridgeState(state, fileId);
  return resolved?.applicable ? `${resolved.hostShaderFileId}@${resolved.activePass ?? ""}` : "none";
}

export function doesAnalysisBridgeDependOnFile(
  state: RuntimeState,
  ownerFileId: string,
  dependencyFileId: string,
): boolean {
  return getResolvedAnalysisBridgeState(state, ownerFileId)?.hostShaderFileId === dependencyFileId;
}

export async function refreshAnalysisBridgeState(
  state: RuntimeState,
  fileId: string,
): Promise<AnalysisBridgeResolvedState | null> {
  const ownerFileId = String(fileId || "").trim();
  if (!ownerFileId) {
    return null;
  }
  const settings = resolveAnalysisBridgeSettings(state, ownerFileId);
  const hostCandidates = collectHostCandidates(state, ownerFileId);
  const readOnly = (readOnlyReason: AnalysisBridgeResolvedState["readOnlyReason"]): AnalysisBridgeResolvedState => ({
    ownerFileId,
    applicable: false,
    readOnlyReason,
    ownPasses: false,
    settings,
    hostCandidates,
    hostShaderFileId: null,
    hostShaderDisplayPath: null,
    passOptions: [],
    autoPass: null,
    activePass: null,
  });
  const store = (resolved: AnalysisBridgeResolvedState) => {
    state.analysisBridgeResolvedStateByFileId.set(ownerFileId, resolved);
    return resolved;
  };

  const currentFile = state.documentState.filesById.get(ownerFileId)
    || getVirtualFileById(state.virtualWorkspace, ownerFileId);
  if (!currentFile) return store(readOnly("missing"));
  const lowerPath = displayPathOf(state, ownerFileId).toLowerCase();
  const shaderLab = (currentFile as { language?: string }).language === "shaderlab";
  // The kernels of a compute shader are chosen like the passes of a .shader.
  const ownPasses = hasPassChoice(lowerPath);
  if (!ownPasses && !ANALYSIS_BRIDGE_HLSL_EXTENSIONS.some((ext) => lowerPath.endsWith(ext))) return store(readOnly("unsupported"));

  const choice = await analysisHostChoice(ownerFileId);
  if (choice === false) return store(readOnly(shaderLab ? "shaderlab" : "standalone"));
  if (!choice) return store(readOnly("missing"));
  // The index host may be a built-in analysis host, which is not a listed file.
  // A .shader or a compute shader lists only itself.
  const candidates = ownPasses
    ? [{ fileId: ownerFileId, displayPath: displayPathOf(state, ownerFileId) }]
    : hostCandidates.some((option) => option.fileId === choice.shader)
      ? hostCandidates
      : [{ fileId: choice.shader, displayPath: choice.shader }, ...hostCandidates];
  return store({
    ownerFileId,
    applicable: true,
    readOnlyReason: null,
    ownPasses,
    settings,
    hostCandidates: candidates,
    hostShaderFileId: choice.shader,
    hostShaderDisplayPath: displayPathOf(state, choice.shader),
    passOptions: choice.choices.map((pass) => ({ value: passOptionValue(pass), label: pass.label })),
    autoPass: choice.auto ? passOptionValue(choice.auto) : null,
    activePass: choice.active ? passOptionValue(choice.active) : null,
  });
}
