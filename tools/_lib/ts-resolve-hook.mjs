// Lets Node (>= 22.18, native type stripping) import the repo's TypeScript
// sources directly: extensionless relative specifiers resolve to `.ts`
// (or `/index.ts`), and JSON needs no import attribute: Vite's dev server
// serves it as a script, which a browser refuses with one. Use with:
//
//   node --import ./tools/_lib/ts-register.mjs <script>
//
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

function tryFile(url) {
  try {
    const filePath = fileURLToPath(url);
    return existsSync(filePath) && statSync(filePath).isFile();
  } catch {
    return false;
  }
}

export async function resolve(specifier, context, nextResolve) {
  const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
  if (isRelative && context.parentURL && !/\.[cm]?[jt]s$/.test(specifier)) {
    for (const suffix of [".ts", "/index.ts", ".js", ".mjs"]) {
      const candidate = new URL(specifier + suffix, context.parentURL);
      if (tryFile(candidate)) {
        return nextResolve(candidate.href, context);
      }
    }
  }
  const resolved = await nextResolve(specifier, context);
  return resolved.url.endsWith(".json") ? { ...resolved, importAttributes: { type: "json" } } : resolved;
}

export { pathToFileURL };
