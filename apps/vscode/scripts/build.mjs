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
  // VS Code 1.91, the oldest the extension supports (engines.vscode), runs
  // extensions and their servers on Node 20.
  target: "node20",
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
]);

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
