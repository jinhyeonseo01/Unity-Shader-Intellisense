// Host bridge: a header (.hlsl/.cginc) is never compiled alone, so it is
// analyzed inside a pass unit that includes it. This module indexes which
// pass units include each file and picks a default host.
//
// Default host rule: an analysis host of the built-in headers
// (builtin-hosts.ts) first; else prefer the Lit ForwardLit pass, then any
// other "Forward" pass, then the pass with the smallest unit (fewest files)
// for a stable, focused context; ties break on shader path and pass index.

import type { PreprocessInput, PragmaRecord } from "../preprocess/preprocessor";
import type { SourceFile } from "../text/source-file";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { analysisHostRank } from "./builtin-hosts";
import { DEFAULT_UNITY_PLATFORM, preprocessUnityPass, type UnityPlatformId } from "./unity-pass-unit";

export type HostPass = {
  shaderFileId: string;
  subShaderIndex: number;
  passIndex: number;
  passName: string | null;
  fileCount: number; // files in the unit
};

export type HostIndex = Map<string, HostPass[]>; // header fileId -> pass units that include it

export function buildHostIndex(params: {
  shaderFileIds: readonly string[];
  loadFile: (fileId: string) => SourceFile | null;
  resolveInclude: PreprocessInput["resolveInclude"];
  platform?: UnityPlatformId;
  indexedFile?: (fileId: string) => boolean;
  onPass?: (host: HostPass, pragmas: readonly PragmaRecord[]) => void;
}): HostIndex {
  const index: HostIndex = new Map();
  const indexedFile = params.indexedFile ?? ((id) => !id.startsWith("<unity>"));
  for (const shaderFileId of params.shaderFileIds) {
    const file = params.loadFile(shaderFileId);
    if (!file) continue;
    const structure = parseShaderLab(file);
    for (const sub of structure.subShaders) {
      for (const pass of sub.passes) {
        if (!pass.program) continue;
        const unit = preprocessUnityPass({
          file, structure, subShaderIndex: sub.index, passIndex: pass.index,
          platform: params.platform ?? DEFAULT_UNITY_PLATFORM, stage: "fragment", keywords: [],
          resolveInclude: params.resolveInclude, loadFile: params.loadFile,
        });
        if (!unit) continue;
        const files = [...unit.result.files.keys()].filter((id) => id !== shaderFileId && indexedFile(id));
        const host: HostPass = { shaderFileId, subShaderIndex: sub.index, passIndex: pass.index, passName: pass.name, fileCount: files.length };
        params.onPass?.(host, unit.result.pragmas);
        for (const id of files) {
          const list = index.get(id) ?? [];
          list.push(host);
          index.set(id, list);
        }
      }
    }
  }
  return index;
}

export function defaultHost<T extends HostPass>(hosts: readonly T[] | undefined): T | null {
  return rankHosts(hosts ?? [])[0] ?? null;
}

export function rankHosts<T extends HostPass>(hosts: readonly T[]): T[] {
  const score = (h: HostPass) => {
    const rank = analysisHostRank(h.shaderFileId);
    if (rank !== null) return [0, rank, h.passIndex];
    return [
      1,
      h.shaderFileId.endsWith("/Lit.shader") && h.passName === "ForwardLit" ? 0 : 1,
      /forward/i.test(h.passName ?? "") ? 0 : 1,
      h.fileCount,
    ];
  };
  return [...hosts].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i += 1) if (sa[i] !== sb[i]) return sa[i] - sb[i];
    return a.shaderFileId.localeCompare(b.shaderFileId) || a.subShaderIndex - b.subShaderIndex || a.passIndex - b.passIndex;
  });
}
