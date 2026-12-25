// What the property and keyword strings of a C# file can name in the
// project's shaders. A missing name is said only for a shader the file shows
// the material to have, after everything that could declare it was read.
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import { TEXTURE_HELPERS } from "@clerin/shader-engine/shaderlab/material-properties";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { UnityProject } from "../protocol";
import { declaresUnityName, hiddenTypes, readTypeRows, scanMaterialNames, type CSharpTypeRows, type MaterialNameUse } from "./csharp-material-names";
import type { ProjectIndex } from "./project-index";
import { nameKey } from "./shader-links";
import { hasCompletePackages } from "./shader-name-query";
import { declaresKeyword, namesOf, programFiles, reachOf, shaderChain, sourceOf, type ShaderNames } from "./shader-reach";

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

const MAX_CANDIDATES = 200;
const typesOf = new WeakMap<ProjectIndex, [string, CSharpTypeRows][]>();

/** The names in the strings of a C# file, as the types of the project's other files leave them. */
export function usesOf(index: ProjectIndex, fileId: string, text: string): MaterialNameUse[] {
  const others = typesOf.get(index) ?? [...index.observations.assets].flatMap(([id, source]): [string, CSharpTypeRows][] =>
    /\.cs$/i.test(id) && source && declaresUnityName(source) ? [[id, readTypeRows(source)]] : []);
  typesOf.set(index, others);
  const rows = readTypeRows(text);
  return scanMaterialNames(text, rows, hiddenTypes(rows, others.flatMap(([id, other]) => (id === fileId ? [] : [other]))));
}

/** Whether the shader takes a value or a keyword by the name. */
export function takes(index: ProjectIndex, { fileId, properties }: ShaderNames, { kind, name }: MaterialNameUse): boolean {
  if (kind !== "property") return declaresKeyword(index, fileId, name);
  if (properties.some((property) => name === property.name || TEXTURE_HELPERS.some((end) => name === property.name + end))) return true;
  // A material can set a variable that Properties does not have.
  const word = new RegExp(`\\b${name}\\b`);
  return [...reachOf(index, fileId).files].some((id) => word.test(sourceOf(index, id) ?? ""));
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
  const found = new Map<string, NameCandidate>();
  for (const id of own && own.length === 1 ? [own[0].fileId] : programFiles(index)) {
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
