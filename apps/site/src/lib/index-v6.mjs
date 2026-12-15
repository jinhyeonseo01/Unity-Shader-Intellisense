// Build-time reader for the active Index v6 output (public/generated/v6):
// `current.json` names the output folder; files are read from there.
// Shared by the site pages (ide-source-index, symbol-pages) and the SEO check.

import fs from "node:fs";
import path from "node:path";

// Astro builds and serves the site from apps/site; tools that run from the
// repository root pass their own root.
export const DEFAULT_GENERATED_ROOT = path.join(process.cwd(), "public", "generated");

/**
 * `packageVersion`: the URP package version from the manifest (e.g. "17.6.0"). The
 * folder name (`root`) is only an address; nothing parses it.
 * @returns {{ root: string, dir: string, manifest: any, packageVersion: string, readJson: (rel: string) => any,
 *   sourcePath: (key: string) => string } | null} null when the index is not generated
 */
export function readIndexV6(generatedRoot = DEFAULT_GENERATED_ROOT) {
  try {
    const v6Root = path.join(generatedRoot, "v6");
    const current = JSON.parse(fs.readFileSync(path.join(v6Root, "current.json"), "utf8"));
    const dir = path.join(v6Root, current.root);
    const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), "utf8"));
    const manifest = readJson("manifest.json");
    return {
      root: current.root,
      dir,
      manifest,
      packageVersion: manifest.packages?.find((p) => p.name === "com.unity.render-pipelines.universal")?.version ?? "",
      readJson,
      sourcePath: (key) => path.join(dir, "sources", `${key}.txt`),
    };
  } catch {
    return null;
  }
}
