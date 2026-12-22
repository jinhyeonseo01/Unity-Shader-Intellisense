// What the property and keyword strings of a C# file can name in the
// project's shaders. A missing name is said only for a shader the file shows
// the material to have, after everything that could declare it was read.
import type { FileLocation } from "@clerin/shader-engine/language-service/language-service";
import { parseShaderLab, type PropertyDecl } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { TEXTURE_HELPERS } from "@clerin/shader-engine/shaderlab/material-properties";
import { propertyKeywords } from "@clerin/shader-engine/shaderlab/property-keywords";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { UNITY_SHORTCUT_PRAGMA_KEYWORDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { UnityProject } from "../protocol";
import { declaresUnityName, hiddenTypes, readTypeRows, scanMaterialNames, type CSharpTypeRows, type MaterialNameUse } from "./csharp-material-names";
import type { ProjectIndex } from "./project-index";
import { nameKey } from "./shader-links";
import { hasCompletePackages } from "./shader-name-query";

export type CSharpNameQuery =
  | { kind: "csharpNames"; action: "diagnostics"; fileId: string }
  | { kind: "csharpNames"; action: "complete"; fileId: string; line: number; col: number; text: string };

export type NameCandidate = { name: string; kind: "property" | "keyword"; type: string | null; title: string | null; shader: string; fits: boolean };
export type CSharpNameResult = {
  kind: "csharpNames";
  site?: FileLocation;
  candidates?: NameCandidate[];
  incomplete?: boolean;
  missing?: { at: FileLocation; kind: "property" | "keyword"; name: string; shader: string }[];
};

type Keyword = { name: string; local: boolean };
type ShaderNames = { fileId: string; name: string; properties: PropertyDecl[] };
/** `whole`: no other file can declare a name for the shader. */
type ShaderReach = { files: ReadonlySet<string>; keywords: ReadonlyMap<string, Keyword>; whole: boolean };
/** What an index was asked for before. An index does not change. */
type Known = { shaders: Map<string, ShaderNames | null>; reach: Map<string, ShaderReach>; pragmas: Map<string, Keyword[]>; types?: [string, CSharpTypeRows][] };

const MAX_CANDIDATES = 200;
const KEYWORD_PRAGMA = /^[ \t]*#[ \t]*pragma[ \t]+(\w+)((?:\\\r?\n|[^\n])*)/gm;

const knownOf = new WeakMap<ProjectIndex, Known>();
function known(index: ProjectIndex): Known {
  const found = knownOf.get(index) ?? { shaders: new Map(), reach: new Map(), pragmas: new Map() };
  knownOf.set(index, found);
  return found;
}
/** The value the map has for the key, made once. */
function once<T>(map: Map<string, T>, key: string, make: () => T): T {
  if (!map.has(key)) map.set(key, make());
  return map.get(key)!;
}

const sourceOf = ({ observations: { inventory, sources } }: ProjectIndex, id: string) => sources.get(id) ?? inventory.get(id) ?? null;

function pragmaKeywords(text: string): Keyword[] {
  if (!text.includes("pragma")) return [];
  return [...text.matchAll(KEYWORD_PRAGMA)].flatMap(([, directive, rest]) => {
    const shortcut = UNITY_SHORTCUT_PRAGMA_KEYWORDS[directive];
    if (shortcut) return shortcut.map((name) => ({ name, local: false }));
    if (!/^(?:multi_compile|shader_feature|dynamic_branch)(?:_|$)/.test(directive)) return [];
    const words = rest.replace(/\/\/.*|\\\r?\n/g, " ").split(/\s+/).filter((word) => /^\w*[A-Za-z]\w*$/.test(word));
    return words.map((name) => ({ name, local: directive.includes("_local") }));
  });
}

const namesOf = (index: ProjectIndex, fileId: string) => once(known(index).shaders, fileId, (): ShaderNames | null => {
  const text = sourceOf(index, fileId);
  const doc = text === null ? null : parseShaderLab(new SourceFile(fileId, text));
  return doc?.name && !doc.errors.length ? { fileId, name: doc.name, properties: doc.properties } : null;
});

/** The files a shader's passes can read in any variant, with the keywords they declare. */
const reachOf = (index: ProjectIndex, fileId: string) => once(known(index).reach, fileId, (): ShaderReach => {
  const units = index.units.filter((unit) => unit.fileId === fileId);
  const files = new Set([fileId, ...units.flatMap((unit) => [...unit.files.keys()])].filter((id) => !id.startsWith("<unity>/")));
  let whole = !index.names.shaders.get(fileId)?.generatedPasses;
  // A Set visits what is added while it is iterated.
  for (const id of files) {
    if (index.unmodeledIncludes.has(id)) whole = false;
    for (const { targetFileId } of index.files.get(id) ?? []) {
      if (targetFileId === null) continue;
      if (index.files.has(targetFileId)) files.add(targetFileId);
      else whole = false;
    }
  }
  const declared = [...files].flatMap((id) => once(known(index).pragmas, id, () => pragmaKeywords(sourceOf(index, id) ?? "")));
  return { files, keywords: new Map(declared.map((keyword) => [keyword.name, keyword])), whole };
});

/** The shader of the name with those its Fallback and UsePass lead to; null when one is not known. */
function shaderChain(index: ProjectIndex, shader: string): ShaderNames[] | null {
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

function usesOf(index: ProjectIndex, fileId: string, text: string): MaterialNameUse[] {
  const others = known(index).types ??= [...index.observations.assets].flatMap(([id, source]): [string, CSharpTypeRows][] =>
    /\.cs$/i.test(id) && source && declaresUnityName(source) ? [[id, readTypeRows(source)]] : []);
  const rows = readTypeRows(text);
  return scanMaterialNames(text, rows, hiddenTypes(rows, others.flatMap(([id, other]) => (id === fileId ? [] : [other]))));
}

/** Whether the shader takes a value or a keyword by the name. */
function takes(index: ProjectIndex, { fileId, properties }: ShaderNames, { kind, name }: MaterialNameUse): boolean {
  const { files, keywords } = reachOf(index, fileId);
  if (kind !== "property") return keywords.has(name) || properties.some((property) => propertyKeywords(property)?.keywords.includes(name));
  if (properties.some((property) => name === property.name || TEXTURE_HELPERS.some((end) => name === property.name + end))) return true;
  // A material can set a variable that Properties does not have.
  const word = new RegExp(`\\b${name}\\b`);
  return [...files].some((id) => word.test(sourceOf(index, id) ?? ""));
}

function missingNames(index: ProjectIndex, project: UnityProject, fileId: string): CSharpNameResult["missing"] {
  const text = index.observations.assets.get(fileId);
  if (!text || !index.names.complete || !hasCompletePackages(project)) return [];
  const file = new SourceFile(fileId, text);
  return usesOf(index, fileId, text).flatMap((use) => {
    // Unity adds properties of its own.
    if (!use.shader || !/^[A-Za-z_]\w*$/.test(use.name) || use.name.startsWith("unity_")) return [];
    const chain = shaderChain(index, use.shader);
    if (!chain || chain.some((names) => takes(index, names, use))) return [];
    return [{ at: { fileId, ...file.positionOf(use.start), length: use.end - use.start }, kind: use.kind === "property" ? "property" as const : "keyword" as const,
      name: use.name, shader: use.shader }];
  });
}

function candidatesFor(index: ProjectIndex, { kind, types, shader }: MaterialNameUse): NameCandidate[] {
  const own = shader && index.names.declarations.get(nameKey({ shader }));
  const ids = own && own.length === 1 ? [own[0].fileId] : [...index.names.shaders.keys()];
  const found = new Map<string, NameCandidate>();
  // The project's own shaders come before those of packages.
  for (const id of ids.sort((a, b) => Number(!a.startsWith("Assets/")) - Number(!b.startsWith("Assets/")) || a.localeCompare(b))) {
    const names = namesOf(index, id);
    if (!names) continue;
    const add = (candidate: Omit<NameCandidate, "shader">) => {
      const old = found.get(candidate.name);
      if (!old || (!old.fits && candidate.fits)) found.set(candidate.name, { ...candidate, shader: names.name });
    };
    if (kind === "property") for (const { name, type, displayName } of names.properties) add({ name, kind, type, title: displayName, fits: !types || types.includes(type) });
    else for (const { name, local } of reachOf(index, id).keywords.values()) if (kind === "keyword" || !local) add({ name, kind: "keyword", type: null, title: null, fits: true });
  }
  return [...found.values()];
}

export function csharpNameQuery(index: ProjectIndex, project: UnityProject, query: CSharpNameQuery): CSharpNameResult {
  if (query.action === "diagnostics") return { kind: "csharpNames", missing: missingNames(index, project, query.fileId) };
  const file = new SourceFile(query.fileId, query.text);
  const offset = file.offsetOf(query);
  const use = usesOf(index, query.fileId, file.text).find(({ start, end }) => start <= offset && offset <= end);
  if (!use) return { kind: "csharpNames" };
  const typed = file.text.slice(use.start, offset).toLowerCase();
  const matching = candidatesFor(index, use).filter(({ name }) => name.toLowerCase().includes(typed));
  const candidates = matching.map((candidate, i) => ({ candidate, i }))
    .sort((a, b) => Number(b.candidate.fits) - Number(a.candidate.fits) || a.i - b.i).map(({ candidate }) => candidate);
  return { kind: "csharpNames", site: { fileId: query.fileId, ...file.positionOf(use.start), length: use.end - use.start },
    candidates: candidates.slice(0, MAX_CANDIDATES), incomplete: candidates.length > MAX_CANDIDATES };
}
