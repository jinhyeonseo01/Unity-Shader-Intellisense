// What the file list and the symbol index filter Unity's sources by: the source
// root (a package or the built-in CGIncludes) and the file type.
import { BUILTIN_INCLUDE_ROOT } from "@clerin/shader-engine/preprocess/include-resolver";

/** Short names of the source roots (`fileIdRoot`). */
export const SOURCE_ROOT_LABELS: Record<string, string> = {
  "Packages/com.unity.render-pipelines.universal": "URP",
  "Packages/com.unity.render-pipelines.universal-config": "URP Config",
  "Packages/com.unity.render-pipelines.core": "Core",
  [BUILTIN_INCLUDE_ROOT]: "Built-in",
};

export const SOURCE_FILE_TYPES = [".shader", ".hlsl", ".cginc", ".compute"];

/** One of `SOURCE_FILE_TYPES`, or the file's own extension. */
export function sourceFileType(fileId: string): string {
  const ext = /\.[a-z]+$/i.exec(fileId)?.[0].toLowerCase() ?? "";
  return ext === ".hlsli" ? ".hlsl" : ext;
}
