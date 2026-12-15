// Macro expansion for the symbol pages.
// Each macro is invoked with its own parameter names after its definition
// file, preprocessed the way the index analyzes the file alone
// (`standaloneSegments`, d3d fragment, no keywords). The result shows what a
// use of the macro turns into once the macros in its body are expanded too.

import path from "node:path";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { preprocess } from "@clerin/shader-engine/preprocess/preprocessor";
import { standaloneDefines, standaloneSegments } from "@clerin/shader-engine/unit/unity-pass-unit";
import { createPackageSourceFiles } from "../../../../tools/_lib/package-source-files.mjs";

const SYNTHETIC_ID = "<symbol-page>/macro-expansion.hlsl";
const EXPANSION_CHAR_LIMIT = 1200;
const { load, resolveInclude } = createPackageSourceFiles(path.resolve("../..")); // the site builds in apps/site

const NO_SPACE_BEFORE = new Set([",", ";", ")", "]", ".", "##"]);
const NO_SPACE_AFTER = new Set(["(", "[", ".", "!", "~", "##"]);

/** Tokens as source text: spaces between tokens except around brackets, `.` and `,`. */
export function joinTokens(tokens) {
  let out = "";
  let prev = null;
  for (const token of tokens) {
    if (prev !== null && !NO_SPACE_BEFORE.has(token.text) && !NO_SPACE_AFTER.has(prev.text)
      && !(token.text === "(" && prev.kind === "identifier")) out += " ";
    out += token.text;
    prev = token;
  }
  return out;
}

const invocationOf = (definition) => {
  if (definition.params === null) return definition.name;
  const args = [...definition.params, ...(definition.variadic && !definition.params.includes("__VA_ARGS__") ? ["..."] : [])];
  return `${definition.name}(${args.join(", ")})`;
};

/**
 * Expansions of the named macros defined in `fileId`: name -> { line, text },
 * `line` (1-based) being the definition in effect at the end of the file. A macro is
 * left out when it is not defined at the end of the file in this context, or
 * when expanding it changes nothing beyond its own body (the definition code
 * already shows that).
 */
export function expandMacrosOfFile(fileId, names) {
  const file = load(fileId);
  if (!file || names.length === 0) return new Map();
  const base = preprocess({
    segments: standaloneSegments(file),
    predefined: standaloneDefines(),
    resolveInclude,
    loadFile: load,
  });
  const invoked = names
    .map((name) => base.finalMacros.get(name))
    .filter((definition) => definition && definition.location.fileId === fileId);
  if (invoked.length === 0) return new Map();
  const synthetic = new SourceFile(SYNTHETIC_ID, invoked.map(invocationOf).join("\n") + "\n");
  const result = preprocess({
    segments: [...standaloneSegments(file), { file: synthetic }],
    predefined: standaloneDefines(),
    resolveInclude,
    loadFile: load,
  });
  const byLine = invoked.map(() => []);
  for (const token of result.tokens) {
    if (token.kind === "eof") continue;
    const at = token.expansion?.fileId === SYNTHETIC_ID ? token.expansion.start : token.fileId === SYNTHETIC_ID ? token.start : -1;
    if (at >= 0) byLine[synthetic.lineOf(at) - 1]?.push(token); // lineOf is 1-based
  }
  const expansions = new Map();
  invoked.forEach((definition, i) => {
    let text = joinTokens(byLine[i]);
    if (!text || text === invocationOf(definition) || text === joinTokens(definition.body)) return;
    if (text.length > EXPANSION_CHAR_LIMIT) text = `${text.slice(0, EXPANSION_CHAR_LIMIT)} …`;
    expansions.set(definition.name, { line: file.lineOf(definition.location.start), text });
  });
  return expansions;
}
