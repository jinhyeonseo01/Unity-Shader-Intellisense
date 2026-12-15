import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
export { resolveRepoRootFromTool } from "./tool-paths.mjs";

function formatTypescriptDiagnostics(repoRoot, diagnostics) {
  const host = {
    getCanonicalFileName: (fileName) => fileName,
    getCurrentDirectory: () => repoRoot,
    getNewLine: () => "\n",
  };
  return ts.formatDiagnosticsWithColorAndContext(diagnostics, host);
}

function copyRuntimeHelpers(repoRoot, outDir, runtimeHelperRelPaths) {
  const helperRelPaths = [
    "src/lib/locale-codes.mjs",
    "src/lib/ide-route-config.mjs",
    "src/lib/ide-file-routes.mjs",
    "src/lib/package-order.mjs",
    "src/lib/source-list-format.mjs",
    ...runtimeHelperRelPaths,
  ];
  for (const helperRelPath of helperRelPaths) {
    const helperSourcePath = path.join(repoRoot, helperRelPath);
    const helperOutPath = path.join(outDir, helperRelPath);
    if (!fsSync.existsSync(helperSourcePath)) continue;
    fsSync.mkdirSync(path.dirname(helperOutPath), { recursive: true });
    fsSync.copyFileSync(helperSourcePath, helperOutPath);
  }
}

export async function compileAndRunTsFixture(params) {
  const {
    repoRoot,
    fixtureRelPath,
    tempPrefix,
    runtimeHelperRelPaths = [],
  } = params;

  const tempRoot = await fs.mkdtemp(path.join(repoRoot, tempPrefix));
  const outDir = path.join(tempRoot, "out");
  const fixturePath = path.join(repoRoot, fixtureRelPath);
  const tempTsconfigPath = path.join(tempRoot, "tsconfig.json");

  try {
    const tempTsconfig = {
      compilerOptions: {
        target: "ES2022",
        module: "CommonJS",
        moduleResolution: "Node",
        lib: ["ES2022", "DOM"],
        noEmit: false,
        rootDir: repoRoot,
        outDir,
        baseUrl: repoRoot,
        skipLibCheck: true,
        esModuleInterop: true,
        allowSyntheticDefaultImports: true,
        resolveJsonModule: true,
        types: ["node"],
      },
      include: [fixturePath],
    };
    await fs.writeFile(tempTsconfigPath, JSON.stringify(tempTsconfig, null, 2), "utf8");

    const parsed = ts.parseJsonConfigFileContent(tempTsconfig, ts.sys, repoRoot, undefined, tempTsconfigPath);
    const program = ts.createProgram({
      rootNames: parsed.fileNames,
      options: parsed.options,
    });
    const emittedFiles = [];
    const emitResult = program.emit(undefined, (fileName, data) => {
      emittedFiles.push(fileName);
      fsSync.mkdirSync(path.dirname(fileName), { recursive: true });
      fsSync.writeFileSync(fileName, data, "utf8");
    });
    const diagnostics = ts.getPreEmitDiagnostics(program).concat(emitResult.diagnostics);
    if (emitResult.emitSkipped) {
      throw new Error(`typescript emit failed\n${formatTypescriptDiagnostics(repoRoot, diagnostics)}`);
    }

    const emittedFixtureFileName = `${path.basename(fixtureRelPath, ".ts")}.js`;
    const emittedFixturePath = emittedFiles.find((fileName) => fileName.endsWith(emittedFixtureFileName));
    if (!emittedFixturePath) {
      throw new Error(`typescript emit did not produce fixture output\n${emittedFiles.join("\n")}`);
    }

    copyRuntimeHelpers(repoRoot, outDir, runtimeHelperRelPaths);
    // The emitted `.js` files are CommonJS; the repo's package.json says "type": "module".
    fsSync.writeFileSync(path.join(outDir, "package.json"), `${JSON.stringify({ type: "commonjs" })}\n`, "utf8");
    await import(pathToFileURL(emittedFixturePath).href);
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}
