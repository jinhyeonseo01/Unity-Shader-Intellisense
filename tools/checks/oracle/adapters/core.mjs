// Adapter for the engine's preprocessor: builds the same per-pass
// translation unit Unity compiles and reports the lines that produced output
// tokens, and the text that the extension shows of it. Requires running with --import ./tools/_lib/ts-register.mjs.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function createAdapter({ repoRoot, readSource, packageDirs }) {
  const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
  const { SourceFile } = await core("text/source-file.ts");
  const { createIncludeResolver } = await core("preprocess/include-resolver.ts");
  const { parseShaderLab } = await core("shaderlab/shaderlab-parser.ts");
  const { preprocessedText } = await core("language-service/preprocessed.ts");
  const { preprocessUnityPass, splitProfileKeywords, unityPlatformDefines } = await core("unit/unity-pass-unit.ts");

  const files = new Map();
  const loadFile = (fileId) => {
    if (files.has(fileId)) return files.get(fileId);
    const text = readSource(fileId);
    const file = text === null ? null : new SourceFile(fileId, text);
    files.set(fileId, file);
    return file;
  };
  const resolveInclude = createIncludeResolver({ exists: (fileId) => loadFile(fileId) !== null });

  // A URP fallback can itself fall back to a shader in Core. Discover both
  // from the same package roots as readSource, including with --sources.
  const shaderByName = new Map();
  for (const [root, dir] of Object.entries(packageDirs)) {
    if (!fs.existsSync(dir)) continue;
    for (const relative of fs.readdirSync(dir, { recursive: true })) {
      if (!relative.endsWith(".shader")) continue;
      const file = loadFile(`${root}/${relative.replace(/\\/g, "/")}`);
      const structure = parseShaderLab(file);
      if (structure.name) shaderByName.set(structure.name, { file, structure });
    }
  }

  // Unity appends the fallback shader's subshaders (recursively) after the shader's own.
  const subShaderChain = (name, seen = new Set()) => {
    const shader = shaderByName.get(name);
    if (!shader || seen.has(name)) return [];
    seen.add(name);
    const own = shader.structure.subShaders.map((_, index) => ({ shader, index }));
    const fallback = [...shader.structure.fallbacks].reverse().map((f) => f.name).find((name) => name !== null && shaderByName.has(name));
    return fallback ? [...own, ...subShaderChain(fallback, seen)] : own;
  };

  return {
    async predictCase(entry) {
      const lines = new Map();
      let text = "";
      const target = subShaderChain(entry.shader)[entry.subshader];
      if (!target) return { lines, text };
      const shader = target.shader;
      // Rendering-environment cases carry the viewer's profile tokens: read
      // them the way the workspace analyzer does (platform, settings, keywords
      // of this pass kind) instead of the keyword list Unity was given. The
      // tokens leave out the viewer's default platform of the day they were
      // made; the case records the platform Unity was measured on.
      const profile = entry.profileTokens ? splitProfileKeywords(entry.profileTokens, entry.passName) : null;
      const platform = profile?.platform ?? entry.platform;
      // Unity's Vulkan output for a vertex program holds the fragment program
      // too (two preprocessed copies, measured): compare with both stages.
      const stages = entry.stage === "vertex" && unityPlatformDefines(platform, "SHADER_API_VULKAN") ? ["vertex", "fragment"] : [entry.stage];
      for (const stage of stages) {
        const unit = preprocessUnityPass({
          file: shader.file,
          structure: shader.structure,
          subShaderIndex: target.index,
          passIndex: entry.pass,
          platform,
          settings: profile?.settings,
          stage,
          keywords: profile ? profile.keywords : entry.keywords || [],
          resolveInclude,
          loadFile,
        });
        if (!unit) continue;
        if (entry.program) text = preprocessedText(unit.result).text;
        for (const [fileId, evidence] of unit.result.evidenceLines) {
          const known = lines.get(fileId);
          if (known) for (const line of evidence) known.add(line);
          else lines.set(fileId, new Set(evidence));
        }
      }
      return { lines, text };
    },
  };
}
