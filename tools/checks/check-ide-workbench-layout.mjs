import fs from "node:fs/promises";
import path from "node:path";
import { resolveRepoRootFromTool } from "../_lib/tool-paths.mjs";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function readUtf8(filePath) {
  return fs.readFile(filePath, "utf8");
}

async function main() {
  const repoRoot = resolveRepoRootFromTool(import.meta.url);

  const cssPath = path.join(repoRoot, "apps", "site", "src", "styles", "shader-ide.css");
  const ideLayoutPath = path.join(repoRoot, "apps", "site", "src", "layouts", "IdeLayout.astro");
  const idePageConfigPath = path.join(repoRoot, "apps", "site", "src", "lib", "ide-page-config.ts");
  const layoutFacadePath = path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "ui", "layout.ts");
  const layoutMarkupPath = path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "ui", "layout-markup.ts");
  const layoutQueryPath = path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "ui", "layout-query.ts");
  const layoutTypesPath = path.join(repoRoot, "apps", "site", "src", "scripts", "shader-ide", "ui", "layout-types.ts");
  const editorDocumentControllerPath = path.join(
    repoRoot,
    "apps",
    "site",
    "src",
    "scripts",
    "shader-ide",
    "bootstrap",
    "editor-document-controller.ts",
  );
  const workbenchPagesActionsPath = path.join(
    repoRoot,
    "apps",
    "site",
    "src",
    "scripts",
    "shader-ide",
    "bootstrap",
    "workbench-pages-actions.ts",
  );
  const workbenchPagesSurfacePath = path.join(
    repoRoot,
    "apps",
    "site",
    "src",
    "scripts",
    "shader-ide",
    "bootstrap",
    "workbench-pages-surface.ts",
  );
  const workbenchStatePath = path.join(
    repoRoot,
    "apps",
    "site",
    "src",
    "scripts",
    "shader-ide",
    "state",
    "workbench-state.ts",
  );

  const [
    cssSource,
    ideLayoutSource,
    idePageConfigSource,
    layoutFacadeSource,
    layoutMarkupSource,
    layoutQuerySource,
    layoutTypesSource,
    editorDocumentControllerSource,
    workbenchPagesActionsSource,
    workbenchPagesSurfaceSource,
    workbenchStateSource,
  ] = await Promise.all([
    readUtf8(cssPath),
    readUtf8(ideLayoutPath),
    readUtf8(idePageConfigPath),
    readUtf8(layoutFacadePath),
    readUtf8(layoutMarkupPath),
    readUtf8(layoutQueryPath),
    readUtf8(layoutTypesPath),
    readUtf8(editorDocumentControllerPath),
    readUtf8(workbenchPagesActionsPath),
    readUtf8(workbenchPagesSurfacePath),
    readUtf8(workbenchStatePath),
  ]);

  assert(
    /grid-template-areas:\s*"toolbar"\s*"tabs"\s*"workbench"\s*"footer"/m.test(cssSource),
    "missing fixed main-grid area contract in shader-ide.css",
  );
  assert(
    /shader-ide-main\[data-ide-page-mode="graph"\]/m.test(cssSource)
      && /shader-ide-main\[data-ide-page-mode="index"\]/m.test(cssSource)
      && /shader-ide-main\[data-ide-page-mode="docs"\]/m.test(cssSource),
    "missing non-code page row-collapse selectors on .shader-ide-main",
  );
  assert(
    /grid-template-rows:\s*auto\s+0\s+minmax\(0,\s*1fr\)\s+auto/m.test(cssSource),
    "missing non-code page row-collapse grid-template-rows contract",
  );
  assert(/\.shader-ide-toolbar\s*{\s*grid-area:\s*toolbar;/m.test(cssSource), "toolbar grid-area is missing");
  assert(/\.shader-ide-workbench\s*{[\s\S]*grid-area:\s*workbench;/m.test(cssSource), "workbench grid-area is missing");
  assert(/\.shader-ide-footer\s*{[\s\S]*grid-area:\s*footer;/m.test(cssSource), "footer grid-area is missing");

  assert(
    /<main class="shader-ide-main" data-ide-main>/m.test(layoutMarkupSource),
    "layout-markup.ts must expose data-ide-main on the workbench <main> landmark",
  );
  assert(
    /mainEl:\s*root\.querySelector<HTMLElement>\("\[data-ide-main\]"\)!/m.test(layoutQuerySource),
    "layout-query.ts must bind mainEl",
  );
  assert(
    /data-ide-embed/m.test(layoutMarkupSource)
      && /embedButtonEl:\s*root\.querySelector<HTMLButtonElement>\("\[data-ide-embed\]"\)!/m.test(layoutQuerySource)
      && /embedButtonEl:\s*HTMLButtonElement;/m.test(layoutTypesSource),
    "layout embed button contract must exist across markup, query, and layout types",
  );
  assert(
    /renderViewerLayoutMarkup\(/m.test(layoutFacadeSource) && /queryViewerLayout\(/m.test(layoutFacadeSource),
    "layout.ts must remain a thin facade over layout-markup/layout-query",
  );
  assert(
    /data-ide-embed-surface=/m.test(ideLayoutSource)
      && /data-ide-embed-mode=/m.test(ideLayoutSource)
      && /data-initial-editable=\{effectiveInitialEditable \? "true" : "false"\}/m.test(ideLayoutSource)
      && /new URLSearchParams\(window\.location\.search\)/m.test(ideLayoutSource)
      && /document\.documentElement\.dataset\.ideResolvedEmbedSurface = "code"/m.test(ideLayoutSource)
      && /document\.documentElement\.dataset\.ideAutoEmbedSurface = "code"/m.test(ideLayoutSource)
      && /root\.dataset\.ideEmbedSurface = "code"/m.test(ideLayoutSource),
    "IdeLayout.astro must normalize explicit/embed query datasets, effective initial editability, and iframe auto-embed fallback before bootstrap",
  );
  assert(
    /import\("\.\.\/scripts\/shader-ide\/entry-mount"\)/m.test(ideLayoutSource),
    "IdeLayout.astro must always emit the shared IDE mount entry script",
  );
  assert(
    /IDE_EMBED_START_LINE_QUERY_PARAM/m.test(idePageConfigSource)
      && /IDE_EMBED_END_LINE_QUERY_PARAM/m.test(idePageConfigSource)
      && /normalizeIdeEmbedLineRange/m.test(idePageConfigSource),
    "ide-page-config.ts must define and normalize embed line-range query params",
  );
  assert(
    /data-ide-embed-surface="code"/m.test(cssSource)
      && /html\[data-ide-auto-embed-surface="code"\]/m.test(cssSource)
      && /\.shader-ide-topbar,\s*[\s\S]*\.shader-ide-quick-start\s*{\s*display:\s*none !important;/m.test(cssSource),
    "embed shell CSS must hide non-code chrome for both explicit embed mode and iframe auto-embed fallback",
  );
  assert(
    /@media \(max-width: 980px\)[\s\S]*data-ide-embed-surface="code"[\s\S]*\.shader-ide-shell\s*{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);\s*grid-template-rows:\s*minmax\(0,\s*1fr\);/m.test(cssSource)
      && /@media \(max-width: 980px\)[\s\S]*data-ide-embed-surface="code"[\s\S]*\.shader-ide-workbench\s*{\s*display:\s*grid;\s*grid-template-rows:\s*minmax\(0,\s*1fr\);/m.test(cssSource),
    "mobile embed CSS must keep the code-only shell/workbench in a single filling row instead of the generic stacked mobile layout",
  );
  assert(
    /resolveSelectedEmbedLineRange/m.test(workbenchPagesActionsSource)
      && /IDE_EMBED_START_LINE_QUERY_PARAM/m.test(workbenchPagesActionsSource)
      && /IDE_EMBED_END_LINE_QUERY_PARAM/m.test(workbenchPagesActionsSource)
      && /resolveEmbedIframeHeightPx/m.test(workbenchPagesActionsSource)
      && /max-height:\$\{EMBED_IFRAME_MAX_HEIGHT_PX\}px/m.test(workbenchPagesActionsSource),
    "workbench-pages-actions.ts must derive selection-based embed line ranges, compute iframe height from visible lines, and serialize them into embed URLs",
  );
  assert(
    /setHiddenAreas/m.test(editorDocumentControllerSource)
      && /resolveEmbedLineRangeForModel/m.test(editorDocumentControllerSource)
      && /applyEmbedLineRangeForModel/m.test(editorDocumentControllerSource),
    "editor-document-controller.ts must apply code-only embed line ranges by hiding lines outside the requested span",
  );

  assert(
    /resolveViewerWorkbenchPageMode/m.test(workbenchStateSource),
    "workbench-state.ts must define resolveViewerWorkbenchPageMode",
  );
  assert(
    /state\.layout\.mainEl\.dataset\.idePageMode\s*=\s*resolvedMode\.surfaceMode/m.test(workbenchPagesSurfaceSource),
    "workbench-pages-surface.ts must set main workbench page mode dataset",
  );
  assert(
    /state\.layout\.shellEl\.dataset\.idePageMode\s*=\s*resolvedMode\.surfaceMode/m.test(workbenchPagesSurfaceSource),
    "workbench-pages-surface.ts must set shell page mode dataset",
  );

  console.log("PASS check:ide-layout");
}

main().catch((error) => {
  console.error(`FAIL check:ide-layout :: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
