// Makes the plugin in dist/plugin: the files of plugin/ and, in its dist/, the
// program and the index worker, each bundled into one file. A plugin is copied
// to the user's computer without an install step, so nothing else may be
// needed at run time than Node.
import * as esbuild from "esbuild";
import { cpSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const plugin = path.join(appDir, "dist", "plugin");
rmSync(plugin, { recursive: true, force: true });
cpSync(path.join(appDir, "plugin"), plugin, { recursive: true });
cpSync(path.join(appDir, "../../LICENSE"), path.join(plugin, "LICENSE"));
await esbuild.build({
  absWorkingDir: appDir,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  logLevel: "warning",
  entryPoints: {
    shaderis: "src/main.ts",
    "index-worker": fileURLToPath(import.meta.resolve("@clerin/shader-language-server/index-worker")),
  },
  outdir: path.join(plugin, "dist"),
  // The folder above can say that .js files are modules of another kind.
  outExtension: { ".js": ".cjs" },
});
