// Labels shared by the source list pages (folder pages, /ide/files/, /symbols/).

import { BUILTIN_INCLUDE_ROOT, fileIdRoot, PACKAGES_PREFIX } from "@clerin/shader-engine/preprocess/include-resolver";

const TYPE_LABELS = {
  shader: "ShaderLab",
  hlsl: "HLSL",
  compute: "Compute shader",
  cginc: "CG include",
};

/** Unity package (or built-in shader set) name of a file or folder id (`Packages/com.unity.render-pipelines.universal/...`), or "". */
export function packageNameOf(folderId) {
  const root = fileIdRoot(String(folderId || ""));
  if (root === BUILTIN_INCLUDE_ROOT) return "Unity built-in CGIncludes";
  return root.startsWith(PACKAGES_PREFIX) ? root.slice(PACKAGES_PREFIX.length) : "";
}

/** Type column text of a source file, from its extension. */
export function sourceTypeLabel(fileName) {
  const extension = /\.([a-z]+)$/i.exec(String(fileName || ""))?.[1]?.toLowerCase() ?? "";
  return TYPE_LABELS[extension] ?? "HLSL";
}

export function formatCount(value) {
  return Number(value || 0).toLocaleString("en-US");
}

const PACKAGE_LABELS = {
  "Packages/com.unity.render-pipelines.universal": "URP",
  "Packages/com.unity.render-pipelines.core": "SRP Core",
  "Packages/com.unity.render-pipelines.universal-config": "URP Config",
  [BUILTIN_INCLUDE_ROOT]: "Built-in",
};

/** Short package label (URP, SRP Core) of a file or folder id. */
export function packageLabelOf(id) {
  return PACKAGE_LABELS[fileIdRoot(String(id || ""))] ?? "Unity";
}

/** "1 file", "12 files". */
export function countOf(value, noun) {
  return `${formatCount(value)} ${noun}${Number(value) === 1 ? "" : "s"}`;
}
