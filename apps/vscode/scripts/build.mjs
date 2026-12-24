// Bundles the extension, the language server and the e2e tests with esbuild,
// and writes the TextMate grammars (textmate-grammars.ts). The VSIX carries
// only what this makes (package.json `files`), never node_modules: pnpm links
// packages from outside the folder, so nothing may be loaded from there at
// run time.
import * as esbuild from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("..", import.meta.url));

const common = {
  absWorkingDir: appDir,
  bundle: true,
  platform: "node",
  format: "cjs",
  // VS Code 1.106, the oldest the extension supports (engines.vscode), runs
  // extensions and their servers on Node 22, and pages on Chromium 138.
  target: "node22",
  logLevel: "warning",
};

await Promise.all([
  esbuild.build({ ...common, entryPoints: ["src/extension.ts"], outfile: "dist/extension.js", external: ["vscode"] }),
  esbuild.build({
    ...common,
    entryPoints: [fileURLToPath(import.meta.resolve("@clerin/shader-language-server/server"))],
    outfile: "dist/server.js",
  }),
  esbuild.build({
    ...common,
    entryPoints: [fileURLToPath(import.meta.resolve("@clerin/shader-language-server/index-worker"))],
    outfile: "dist/index-worker.js",
  }),
  esbuild.build({ ...common, entryPoints: { e2e: "tests/e2e/index.ts", "e2e-reopened": "tests/e2e/reopened.ts" }, outdir: "dist/tests", external: ["vscode"] }),
  writeGrammars(),
  buildGraph(),
]);

// The include graph's page. Its layout runs in a worker, which a page of VS
// Code can only start from text it holds: the worker is bundled into the page.
async function buildGraph() {
  const page = { ...common, platform: "browser", format: "iife", target: "chrome138", minify: true };
  const { outputFiles } = await esbuild.build({
    ...page, stdin: { contents: 'import "@clerin/shader-include-graph/structure-layout.worker";', resolveDir: appDir }, write: false,
  });
  await esbuild.build({
    ...page, entryPoints: ["webview/graph.ts"], outfile: "dist/graph.js", loader: { ".css": "text" }, define: { STRUCTURE_WORKER: JSON.stringify(outputFiles[0].text) },
  });
}

// The generator reads the engine's TypeScript and JSON, so esbuild bundles it
// first and the bundle runs here.
async function writeGrammars() {
  const { outputFiles } = await esbuild.build({ ...common, format: "esm", entryPoints: ["scripts/textmate-grammars.ts"], write: false });
  const { hlslGrammar, shaderlabGrammar } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
  const folder = path.join(appDir, "dist", "syntaxes");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "hlsl.tmLanguage.json"), `${JSON.stringify(hlslGrammar(), null, 2)}\n`);
  writeFileSync(path.join(folder, "shaderlab.tmLanguage.json"), `${JSON.stringify(shaderlabGrammar(), null, 2)}\n`);
}
