// Adapter for the VS Code extension's language server on the packages of the
// oracle's Unity project: the rendering environment is read from files, each
// case's settings, platform and keywords are previewed over it, and every
// header is viewed as an open document hosted by the case's pass. Only for
// environment-oracle.json, with `--filter stage=fragment`, the stage a view
// analyzes. Requires running with --import ./tools/_lib/ts-register.mjs.

import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CASES, SETTING_VARIATIONS } from "../../../oracle/environment-cases.mjs";

const engineOf = new Map(SETTING_VARIATIONS);

/** The lines that reach the compiler and are not drawn as skipped. */
async function compiledLines({ service, profile }, view, fileId) {
  // The unit is not part of the service's interface; its lines are what a view cannot tell.
  const unit = await service.unitAt(fileId, 1, profile);
  const lines = new Set(unit?.unit.result.evidenceLines.get(fileId));
  for (const { startLine, endLine } of view?.inactive ?? []) for (let line = startLine; line <= endLine; line += 1) lines.delete(line);
  return lines;
}

const LIT = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";

export async function createAdapter({ repoRoot, readSource }) {
  const load = (...parts) => import(pathToFileURL(path.join(repoRoot, ...parts)).href);
  const server = (rel) => load("libs", "language-server", "src", "project", rel);
  const { ProjectAnalyses } = await server("project-analyses.ts");
  const { PreviewStore } = await server("preview-store.ts");
  const { readUnityProject } = await server("unity-project.ts");
  const { keywordsOf } = await load("libs", "language-server", "src", "protocol.ts");
  const { shaderContext } = await load("libs", "language-server", "src", "features", "shader-context.ts");
  const { RENDERING_QUALITY_PRESETS, createDefaultRenderingEnvironment } =
    await load("apps", "site", "src", "scripts", "shader-ide", "bootstrap", "rendering-environment-state.ts");
  const { resolveHighlightPresetMacros } = await load("apps", "site", "src", "scripts", "shader-ide", "highlight-macro-controls.ts");

  const { readProjectRendering } = await server("rendering-settings.ts");
  const read = readUnityProject(path.join(repoRoot, "tools", "oracle", "unity-project"), { editorPath: null, platform: "auto" },
    { platform: process.platform, env: process.env, home: os.homedir() });
  // The oracle's project has the packages but no URP asset: the settings come
  // from the one of the server's tests, the Player settings from its own.
  const settings = path.join(repoRoot, "libs", "language-server", "tests", "fixtures", "urp-settings");
  const rendering = readProjectRendering(settings, read.packages, { setting: "auto", os: process.platform });
  const project = { ...read, rendering: { ...rendering, player: read.rendering.player } };
  const preview = new PreviewStore(process.platform);
  const analyses = new ProjectAnalyses([project], process.platform, undefined, undefined, preview);
  const uriOf = (fileId) => {
    const folder = project.packages.find(({ name }) => fileId.startsWith(`Packages/${name}/`));
    return pathToFileURL(path.join(folder.path, ...fileId.split("/").slice(2))).href;
  };
  const lit = uriOf(LIT);
  const at = { projectRoot: project.root, shader: LIT };
  const opened = new Set();
  let previewed = null;

  const open = (uri, fileId) => {
    if (opened.has(uri)) return;
    opened.add(uri);
    analyses.setDocument(uri, readSource(fileId), 1);
  };
  const change = (value) => {
    if (!preview.apply({ ...at, ...value })) throw new Error(`The preview refuses ${JSON.stringify(value)}`);
  };

  return {
    async predictCase(entry, fileIds) {
      const [caseId, platform, variation] = entry.profile.split("|");
      // No pass declares STEREO_INSTANCING_ON, which Unity adds for XR.
      if (caseId === "lit-xr-single-pass") return null;
      const spec = CASES[caseId];
      if (previewed !== entry.profile) {
        previewed = entry.profile;
        preview.apply({ kind: "resetAll" });
        change({
          kind: "environment",
          set: {
            platform,
            settings: { ...RENDERING_QUALITY_PRESETS[spec.environment], ...spec.settings },
            scene: { ...createDefaultRenderingEnvironment().scene, ...spec.scene },
            ...(variation === "default" ? {} : { engine: engineOf.get(variation) }),
          },
        });
      }
      const host = { shader: LIT, subShader: entry.subshader, pass: entry.pass, name: entry.passName };
      change({ kind: "host", file: LIT, host });
      const root = await analyses.documentContext(lit);
      open(lit, LIT);
      const wanted = new Set(resolveHighlightPresetMacros(spec.keywords));
      const { lines } = (await root.service.programPasses(LIT)).find(({ subShader, pass }) => subShader === entry.subshader && pass === entry.pass);
      const { keywords } = await shaderContext(await analyses.documentContext(lit), lines[0] - 1);
      const selections = keywords.flatMap((group) => {
        const value = keywordsOf(group).find((name) => wanted.has(name));
        return value && group.applied.value !== value ? [{ options: keywordsOf(group), value }] : [];
      });
      if (selections.length) change({ kind: "keywords", selections, follow: [] });

      const out = new Map();
      for (const fileId of fileIds) {
        const uri = uriOf(fileId);
        open(uri, fileId);
        change({ kind: "host", file: fileId, host });
        const { context, view } = await analyses.documentView(uri);
        out.set(fileId, await compiledLines(context, view, fileId));
      }
      return { lines: out };
    },
  };
}
