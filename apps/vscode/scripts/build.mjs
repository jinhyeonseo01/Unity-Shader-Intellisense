// Bundles the extension, the language server and the e2e tests with esbuild.
// The VSIX carries only the bundles (package.json `files`), never node_modules:
// pnpm links packages from outside the folder, so nothing may be loaded from
// there at run time.
import * as esbuild from "esbuild";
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
  esbuild.build({ ...common, entryPoints: ["tests/e2e/index.ts"], outfile: "dist/tests/e2e.js", external: ["vscode"] }),
]);
