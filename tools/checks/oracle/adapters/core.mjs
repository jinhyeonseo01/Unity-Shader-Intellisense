// Adapter for the engine's preprocessor: builds the same per-pass
// translation unit Unity compiles and reports the lines that produced output
// tokens. Requires running with --import ./tools/_lib/ts-register.mjs.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function createAdapter({ repoRoot, readSource }) {
  const core = (rel) => import(pathToFileURL(path.join(repoRoot, "libs", "engine", "src", rel)).href);
  const { SourceFile } = await core("text/source-file.ts");
  const { createIncludeResolver } = await core("preprocess/include-resolver.ts");
  const { parseShaderLab } = await core("shaderlab/shaderlab-parser.ts");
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

  // Shader name -> fileId, from the .shader sources in Packages/.
  const shaderByName = new Map();
  const urpShaders = path.join(repoRoot, "Packages", "com.unity.render-pipelines.universal", "Shaders");
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith(".shader")) {
        const fileId = `Packages/com.unity.render-pipelines.universal/Shaders/${path.relative(urpShaders, abs).replace(/\\/g, "/")}`;
        const file = loadFile(fileId);
        const structure = parseShaderLab(file);
        if (structure.name) shaderByName.set(structure.name, { file, structure });
      }
    }
  };
  walk(urpShaders);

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
      const out = new Map();
      const target = subShaderChain(entry.shader)[entry.subshader];
      if (!target) return out;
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
        for (const [fileId, lines] of unit.result.evidenceLines) {
          const known = out.get(fileId);
          if (known) for (const line of lines) known.add(line);
          else out.set(fileId, new Set(lines));
        }
      }
      return out;
    },
  };
}
