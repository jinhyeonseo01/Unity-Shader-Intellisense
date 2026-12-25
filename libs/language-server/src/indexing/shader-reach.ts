// What a shader of the project can read in any variant, and the property and
// keyword names it declares there. It follows the includes as they are
// written, whatever their conditions, so nothing has to be compiled.
import { parseShaderLab, type PropertyDecl } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { propertyKeywords } from "@clerin/shader-engine/shaderlab/property-keywords";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { UNITY_SHORTCUT_PRAGMA_KEYWORDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { ProjectIndex } from "./project-index";
import { nameKey } from "./shader-links";

/** `start` and `end`: where the `#pragma` writes the name, or the directive that stands for it. */
export type Keyword = { name: string; local: boolean; start: number; end: number };
export type ShaderNames = { file: SourceFile; fileId: string; name: string; properties: PropertyDecl[]; editors: string[] };
/** `missing`: the files with an include that leads to no file. `whole`: no other file can declare a name for the shader. */
export type ShaderReach = { files: ReadonlySet<string>; keywords: ReadonlyMap<string, Keyword>; missing: string[]; whole: boolean };
/** What an index was asked for before. An index does not change. */
type Known = { files: Map<string, SourceFile | null>; shaders: Map<string, ShaderNames | null>; reach: Map<string, ShaderReach>; pragmas: Map<string, Keyword[]> };

const KEYWORD_PRAGMA = /^[ \t]*#[ \t]*pragma[ \t]+(\w+)((?:\\\r?\n|[^\n])*)/gm;

const knownOf = new WeakMap<ProjectIndex, Known>();
function known(index: ProjectIndex): Known {
  const found = knownOf.get(index) ?? { files: new Map(), shaders: new Map(), reach: new Map(), pragmas: new Map() };
  knownOf.set(index, found);
  return found;
}
/** The value the map has for the key, made once. */
function once<T>(map: Map<string, T>, key: string, make: () => T): T {
  if (!map.has(key)) map.set(key, make());
  return map.get(key)!;
}

export const sourceOf = ({ observations: { inventory, sources } }: ProjectIndex, id: string) => sources.get(id) ?? inventory.get(id) ?? null;

export const fileOf = (index: ProjectIndex, fileId: string) => once(known(index).files, fileId, (): SourceFile | null => {
  const text = sourceOf(index, fileId);
  return text === null ? null : new SourceFile(fileId, text);
});

function pragmaKeywords(text: string): Keyword[] {
  if (!text.includes("pragma")) return [];
  return [...text.matchAll(KEYWORD_PRAGMA)].flatMap(({ 0: line, 1: directive, 2: rest, index }) => {
    const end = index + line.length - rest.length;
    const shortcut = UNITY_SHORTCUT_PRAGMA_KEYWORDS[directive];
    if (shortcut) return shortcut.map((name) => ({ name, local: false, start: end - directive.length, end }));
    if (!/^(?:multi_compile|shader_feature|dynamic_branch)(?:_|$)/.test(directive)) return [];
    const words = rest.replace(/\/\/.*|\\\r?\n/g, (left) => " ".repeat(left.length)).matchAll(/\S+/g);
    return [...words].filter(([word]) => /^\w*[A-Za-z]\w*$/.test(word))
      .map(({ 0: name, index: at }) => ({ name, local: directive.includes("_local"), start: end + at, end: end + at + name.length }));
  });
}

export const namesOf = (index: ProjectIndex, fileId: string) => once(known(index).shaders, fileId, (): ShaderNames | null => {
  const file = fileOf(index, fileId);
  if (!file) return null;
  const doc = parseShaderLab(file);
  return doc.name && !doc.errors.length ? { file, fileId, name: doc.name, properties: doc.properties, editors: doc.customEditors.map(({ className }) => className) } : null;
});

/** The keywords the `#pragma` lines of a file declare. */
export const declaredKeywords = (index: ProjectIndex, fileId: string) =>
  once(known(index).pragmas, fileId, () => pragmaKeywords(sourceOf(index, fileId) ?? ""));

/** The files a shader's passes can read in any variant, with the keywords they declare. */
export const reachOf = (index: ProjectIndex, fileId: string) => once(known(index).reach, fileId, (): ShaderReach => {
  const units = index.units.filter((unit) => unit.fileId === fileId);
  const files = new Set([fileId, ...units.flatMap((unit) => [...unit.files.keys()])].filter((id) => !id.startsWith("<unity>/")));
  const missing = new Set<string>();
  let whole = !index.names.shaders.get(fileId)?.generatedPasses;
  // A Set visits what is added while it is iterated.
  for (const id of files) {
    if (index.unmodeledIncludes.has(id)) whole = false;
    for (const { targetFileId } of index.files.get(id) ?? []) {
      if (targetFileId === null) missing.add(id);
      else if (index.files.has(targetFileId)) files.add(targetFileId);
      else whole = false;
    }
  }
  const declared = [...files].flatMap((id) => declaredKeywords(index, id));
  return { files, keywords: new Map(declared.map((keyword) => [keyword.name, keyword])), missing: [...missing], whole };
});

/** The shader of the name with those its Fallback and UsePass lead to; null when one is not known. */
export function shaderChain(index: ProjectIndex, shader: string): ShaderNames[] | null {
  const pending = new Set([shader]);
  const found: ShaderNames[] = [];
  for (const name of pending) {
    const declared = index.names.declarations.get(nameKey({ shader: name }));
    const names = declared?.length === 1 ? namesOf(index, declared[0].fileId) : null;
    if (!names || !reachOf(index, names.fileId).whole) return null;
    found.push(names);
    for (const { shader: next } of index.names.shaders.get(declared![0].fileId)?.indirect ?? []) pending.add(next);
  }
  return found;
}

/** Whether a pass of the shader or a drawer of its properties declares the keyword. */
export function declaresKeyword(index: ProjectIndex, fileId: string, name: string): boolean {
  return reachOf(index, fileId).keywords.has(name) ||
    namesOf(index, fileId)?.properties.some((property) => propertyKeywords(property)?.keywords.includes(name)) === true;
}

/** The shaders and the compute and ray tracing programs of the project, those of its own folders first. */
export function programFiles(index: ProjectIndex): string[] {
  return [...new Set([...index.names.shaders.keys(), ...index.units.map(({ fileId }) => fileId)])]
    .sort((a, b) => Number(!a.startsWith("Assets/")) - Number(!b.startsWith("Assets/")) || a.localeCompare(b));
}
