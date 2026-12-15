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

const TS_IMPORT_RE = /(from\s+|import\s*\(\s*)"(\.{1,2}\/[^"]+)\.ts"/g;
const ENGINE_PACKAGE = "@clerin/shader-engine";
const ENGINE_SRC = "libs/engine/src";
const ENGINE_IMPORT_RE = /(from\s+|import\s*\(\s*)"@clerin\/shader-engine\/([^"]+)"/g;
const ENGINE_REQUIRE_RE = /require\("@clerin\/shader-engine\/([^"]+)"\)/g;

const relativeSpecifier = (fromDir, toPath) => {
  const relative = path.relative(fromDir, toPath).split(path.sep).join("/");
  return relative.startsWith(".") ? relative : `./${relative}`;
};

// Copies a helper as it is. The helpers are ES modules, but the out folder is
// CommonJS (see below), so an engine module a helper imports is copied as .mts,
// which Node always loads as an ES module (stripping its types).
function copyRuntimeHelper(repoRoot, outDir, relPath, copied) {
  if (copied.has(relPath)) return;
  copied.add(relPath);
  const sourcePath = path.join(repoRoot, relPath);
  if (!fsSync.existsSync(sourcePath)) return;
  const text = fsSync.readFileSync(sourcePath, "utf8")
    .replace(TS_IMPORT_RE, (_, lead, specifier) => {
      copyRuntimeHelper(repoRoot, outDir, path.posix.join(path.posix.dirname(relPath), `${specifier}.ts`), copied);
      return `${lead}"${specifier}.mts"`;
    })
    .replace(ENGINE_IMPORT_RE, (_, lead, subpath) => {
      const engineRelPath = `${ENGINE_SRC}/${subpath}.ts`;
      copyRuntimeHelper(repoRoot, outDir, engineRelPath, copied);
      const target = path.join(outDir, engineRelPath.replace(/\.ts$/, ".mts"));
      return `${lead}"${relativeSpecifier(path.join(outDir, path.dirname(relPath)), target)}"`;
    });
  const outPath = path.join(outDir, relPath.replace(/\.ts$/, ".mts"));
  fsSync.mkdirSync(path.dirname(outPath), { recursive: true });
  fsSync.writeFileSync(outPath, text, "utf8");
}

function copyRuntimeHelpers(repoRoot, outDir, runtimeHelperRelPaths) {
  const helperRelPaths = [
    "apps/site/src/lib/locale-codes.mjs",
    "apps/site/src/lib/ide-route-config.mjs",
    "apps/site/src/lib/ide-file-routes.mjs",
    "apps/site/src/lib/package-order.mjs",
    "apps/site/src/lib/source-list-format.mjs",
    ...runtimeHelperRelPaths,
  ];
  const copied = new Set();
  for (const helperRelPath of helperRelPaths) copyRuntimeHelper(repoRoot, outDir, helperRelPath, copied);
}

export async function compileAndRunTsFixture(params) {
  const {
    repoRoot,
    fixtureRelPath,
    tempPrefix,
    runtimeHelperRelPaths = [],
  } = params;

  // Under apps/site, so the compiled site modules find the site's dependencies
  // in apps/site/node_modules, as they do in the repository.
  const tempRoot = await fs.mkdtemp(path.join(repoRoot, "apps", "site", tempPrefix));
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
        // The engine package's modules are compiled with the fixture.
        paths: { [`${ENGINE_PACKAGE}/*`]: [`${ENGINE_SRC}/*`] },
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
    // TypeScript keeps the package name in `require()`; point it at the
    // compiled engine module next to the other emitted files.
    const emitResult = program.emit(undefined, (fileName, data) => {
      emittedFiles.push(fileName);
      const text = data.replace(ENGINE_REQUIRE_RE, (_, subpath) =>
        `require("${relativeSpecifier(path.dirname(fileName), path.join(outDir, ENGINE_SRC, `${subpath}.js`))}")`);
      fsSync.mkdirSync(path.dirname(fileName), { recursive: true });
      fsSync.writeFileSync(fileName, text, "utf8");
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
