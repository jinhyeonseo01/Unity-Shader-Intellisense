// Where a project writes the name of a material property or a keyword:
// in the shaders that have it, in C# strings and in materials.
import { locationIn, type FileLocation } from "@clerin/shader-engine/language-service/locations";
import { renameSpellings } from "@clerin/shader-engine/language-service/rename";
import { propertySites, propertySiteAt, propertyTitle, TEXTURE_HELPERS } from "@clerin/shader-engine/shaderlab/material-properties";
import { isShaderFile, parseShaderLab, type PropertyDecl } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { propertyKeywords } from "@clerin/shader-engine/shaderlab/property-keywords";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isCSharpFile, isSourceFile, type ProjectFiles } from "../project/project-files";
import { tokenizeCSharp } from "./csharp-lexer";
import { usesOf } from "./csharp-name-query";
import type { ProjectIndex } from "./project-index";
import { nameKey } from "./shader-links";
import { declaredKeywords, declaresKeyword, fileOf, namesOf, programFiles, reachOf, shaderChain, sourceOf } from "./shader-reach";

/** `named` asks for the uses of a name without a place where it is written. */
export type NameUsesQuery = { kind: "nameUses" } & ({ action: "definition" | "references" | "hover"; fileId: string; line: number; col: number } | { action: "named"; name: string });
/** `text`: the declaration as the shader writes it. */
export type NameDeclaration = { at: FileLocation; text: string; shader: string };
export type NameUsesResult = {
  kind: "nameUses";
  site?: FileLocation;
  of?: "property" | "keyword";
  declarations?: NameDeclaration[];
  /** From a shader only the places outside shader code, which the search for references does not know. */
  places?: NamePlace[];
};

/** `unsure`: a C# string of a file that does not show which shader it is for. */
export type NamePlace = FileLocation & { declaration?: boolean; unsure?: true };
/** `programs`: the shaders and programs that have the name, those of the project's own folders first. */
export type NameTarget = { kind: "property" | "keyword"; name: string; programs: string[] };
/** The name as written at `site`, where it was asked for. */
type NameSubject = NameTarget & { site: FileLocation };

const placeKey = ({ fileId, line, col }: Pick<FileLocation, "fileId" | "line" | "col">) => JSON.stringify([fileId, line, col]);

const propertyOf = (index: ProjectIndex, program: string, name: string): PropertyDecl | undefined =>
  namesOf(index, program)?.properties.find((property) => property.name === name);

/** The property or keyword a shader source names at the position. */
export function nameInShader(index: ProjectIndex, fileId: string, line: number, col: number): NameSubject | null {
  const file = fileOf(index, fileId);
  if (!file) return null;
  const offset = file.offsetOf({ line, col });
  const start = offset - /\w*$/.exec(file.text.slice(Math.max(0, offset - 256), offset))![0].length;
  const name = /^\w+/.exec(file.text.slice(start, start + 256))?.[0];
  if (!name) return null;
  const site = locationIn(file, start, start + name.length);
  if (isShaderFile(fileId) && propertySiteAt(parseShaderLab(file), offset)) return { kind: "property", name, site, programs: [fileId] };
  if (!nameSpellings(file, "keyword", name).some((at) => at.start === start)) return null;
  const users = programFiles(index).filter((program) => reachOf(index, program).files.has(fileId));
  const declaring = users.filter((program) => declaresKeyword(index, program, name));
  if (declaring.length) return { kind: "keyword", name, site, programs: declaring };
  const having = users.filter((program) => propertyOf(index, program, name));
  return having.length ? { kind: "property", name, site, programs: having } : null;
}

/** The shaders of the project by the name, with those that lend it passes. */
function shadersNamed(index: ProjectIndex, shader: string): string[] {
  return shaderChain(index, shader)?.map(({ fileId }) => fileId)
    ?? index.names.declarations.get(nameKey({ shader }))?.map(({ fileId }) => fileId) ?? [];
}

function nameInCSharp(index: ProjectIndex, fileId: string, line: number, col: number): NameSubject | null {
  const text = index.observations.assets.get(fileId);
  if (!text) return null;
  const file = new SourceFile(fileId, text);
  const offset = file.offsetOf({ line, col });
  const use = usesOf(index, fileId, text).find(({ start, end }) => start <= offset && offset <= end);
  if (!use) return null;
  const site = locationIn(file, use.start, use.end);
  const programs = use.shader ? shadersNamed(index, use.shader) : programFiles(index);
  if (use.kind !== "property") return { kind: "keyword", name: use.name, site, programs: programs.filter((id) => declaresKeyword(index, id, use.name)) };
  const helper = TEXTURE_HELPERS.find((end) => use.name.endsWith(end));
  for (const name of helper ? [use.name, use.name.slice(0, -helper.length)] : [use.name]) {
    const having = programs.filter((id) => propertyOf(index, id, name));
    if (having.length) return { kind: "property", name, site, programs: having };
  }
  return { kind: "property", name: use.name, site, programs: use.shader ? programs : [] };
}

/** The attribute that gives a property the keyword, and where it writes the name; null `written` where the name is made of the property's. */
export function keywordDrawer(file: SourceFile, property: PropertyDecl, name: string) {
  const drawn = propertyKeywords(property);
  if (!drawn?.keywords.includes(name)) return null;
  const { attribute } = drawn;
  if (attribute.args?.trim() !== name) return { attribute, written: null };
  const start = file.text.indexOf(name, attribute.start + "[".length + attribute.name.length);
  return { attribute, written: { start, end: start + name.length } };
}

/** Where the file writes the name for the property or the keyword: in HLSL, in any branch, and in ShaderLab. */
export function nameSpellings(file: SourceFile, kind: NameTarget["kind"], name: string): { start: number; end: number }[] {
  const code = renameSpellings(file, [name]).filter(({ start }) => file.text[start - 1] !== ".");
  if (!isShaderFile(file.fileId)) return code;
  const doc = parseShaderLab(file);
  const inShaderLab = kind === "property" ? propertySites(doc).filter((site) => site.name === name)
    : doc.properties.flatMap((property) => keywordDrawer(file, property, name)?.written ?? []);
  return [...inShaderLab, ...code];
}

function declarations(index: ProjectIndex, { kind, name, programs }: NameTarget): NameDeclaration[] {
  const found = new Map<string, NameDeclaration>();
  const add = (file: SourceFile, start: number, end: number, text: string, shader: string) => {
    const at = locationIn(file, start, end);
    const key = placeKey(at);
    if (!found.has(key)) found.set(key, { at, text, shader });
  };
  for (const id of programs) {
    const names = namesOf(index, id);
    const shader = names?.name ?? id;
    if (kind === "property") {
      const property = propertyOf(index, id, name);
      if (names && property) add(names.file, property.nameStart, property.nameEnd, propertyTitle(names.file, property), shader);
      continue;
    }
    for (const fileId of reachOf(index, id).files) for (const { name: declared, start, end } of declaredKeywords(index, fileId)) {
      const file = declared === name ? fileOf(index, fileId) : null;
      if (file) add(file, start, end, file.lineText(file.lineOf(start)).trim(), shader);
    }
    for (const property of names?.properties ?? []) {
      const drawer = keywordDrawer(names!.file, property, name);
      const at = drawer && (drawer.written ?? drawer.attribute);
      if (at) add(names!.file, at.start, at.end, propertyTitle(names!.file, property), shader);
    }
  }
  if (found.size || kind === "keyword") return [...found.values()];
  // A script can set a variable that Properties does not have.
  for (const unit of index.units) {
    if (programs.length && !programs.includes(unit.fileId)) continue;
    for (const rows of unit.files.values()) for (const row of rows) {
      if (row.name !== name || row.kind !== "variable") continue;
      const key = placeKey(row);
      if (!found.has(key)) found.set(key, { at: { fileId: row.fileId, line: row.line, col: row.col, length: row.length }, text: row.title, shader: "" });
    }
  }
  return [...found.values()];
}

/** Where the files the programs read in any variant write the name. */
function shaderSpellings(index: ProjectIndex, { kind, name, programs }: NameTarget) {
  const reached = new Set(programs.flatMap((id) => [...reachOf(index, id).files]));
  return [...reached].flatMap((id) => {
    const file = sourceOf(index, id)?.includes(name) ? fileOf(index, id) : null;
    const sites = file ? nameSpellings(file, kind, name) : [];
    return file && sites.length ? [{ file, sites }] : [];
  });
}

/** `sure`: the file shows that the string is for one of the programs. */
type CSharpPlace = { at: FileLocation; sure: boolean };

/**
 * The C# strings that are the name. A string whose shader the file does not
 * show counts in the project's own files, and not in packages, where it is
 * for the package's shaders.
 */
export function csharpPlaces(index: ProjectIndex, files: ProjectFiles, { kind, name, programs }: NameTarget): CSharpPlace[] {
  const own = new Set(programs);
  return [...index.observations.assets].flatMap(([id, text]) => {
    if (!isCSharpFile(id) || !text?.includes(`"${name}"`)) return [];
    const uses = new Map(usesOf(index, id, text).map((use) => [use.start, use]));
    const file = new SourceFile(id, text);
    return tokenizeCSharp(text).flatMap(({ literal }) => {
      if (literal?.name !== name) return [];
      const use = uses.get(literal.start);
      if (use && (use.kind === "property") !== (kind === "property")) return [];
      const sure = !!use?.shader;
      if (sure ? !shadersNamed(index, use.shader!).some((shader) => own.has(shader)) : files.readOnly(id)) return [];
      return [{ at: locationIn(file, literal.start, literal.end), sure }];
    });
  });
}

export const shaderGuids = ({ materials: { guids } }: ProjectIndex, programs: readonly string[]): string[] =>
  [...guids].flatMap(([guid, paths]) => (paths.some((path) => programs.includes(path)) ? [guid] : []));

const MATERIAL = /^--- !u!21 [^\n]*\n(?:(?!--- )[^\n]*(?:\n|$))*/gm;
const KEYWORD_LIST = /^  m_(?:Valid|Invalid)Keywords:[ \t]*\n((?:  - [^\n]*(?:\n|$))*)/gm;

/** The materials in a Unity file that have one of the shaders, and where each starts. */
const materialsIn = (text: string, guids: readonly string[]) => [...text.matchAll(MATERIAL)].flatMap(({ 0: material, index: from }) => {
  const shader = /^  m_Shader: \{[^}]*guid: (\w+)/m.exec(material)?.[1];
  return shader && guids.includes(shader) ? [{ material, from }] : [];
});

/** Where those materials keep a value of the property. */
function savedValues(fileId: string, text: string, guids: readonly string[], name: string): FileLocation[] {
  if (!text.includes(`- ${name}:`)) return [];
  const file = new SourceFile(fileId, text);
  return materialsIn(text, guids).flatMap(({ material, from }) => [...material.matchAll(new RegExp(`^ *- (?=${name}:)`, "gm"))].map(({ 0: before, index }) =>
    locationIn(file, from + index + before.length, from + index + before.length + name.length)));
}

/** Where the materials in a Unity file that have one of the shaders list the keyword. */
export function savedKeywords(fileId: string, text: string, guids: readonly string[], name: string): FileLocation[] {
  if (!text.includes(`- ${name}`)) return [];
  const file = new SourceFile(fileId, text);
  return materialsIn(text, guids).flatMap(({ material, from }) => {
    return [...material.matchAll(KEYWORD_LIST)].flatMap((list) => {
      let at = from + list.index + list[0].length - list[1].length;
      return list[1].split("\n").flatMap((line) => {
        const start = at + "  - ".length;
        at += line.length + 1;
        return line.trimEnd() === `  - ${name}` ? [locationIn(file, start, start + name.length)] : [];
      });
    });
  });
}

/** Where the `.mat` files list the keyword, or keep a value of the property. */
export function materialPlaces(index: ProjectIndex, { kind, name, programs }: NameTarget): FileLocation[] {
  const guids = shaderGuids(index, programs);
  const saved = kind === "keyword" ? savedKeywords : savedValues;
  return guids.length ? [...index.observations.assets].flatMap(([id, text]) => (/\.mat$/i.test(id) && text ? saved(id, text, guids, name) : [])) : [];
}

/** What the name is in the project's own shaders, or in those of packages when none of the project's has it. */
function nameInProject(index: ProjectIndex, files: ProjectFiles, name: string): NameTarget | null {
  const all = programFiles(index);
  for (const programs of [all.filter((id) => !files.readOnly(id)), all]) {
    const declaring = programs.filter((id) => declaresKeyword(index, id, name));
    if (declaring.length) return { kind: "keyword", name, programs: declaring };
    const having = programs.filter((id) => propertyOf(index, id, name));
    if (having.length) return { kind: "property", name, programs: having };
  }
  return null;
}

/** The places of the name, each once: those of `declared` and in scripts, and in shader code and materials if asked for. */
function placesOf(index: ProjectIndex, files: ProjectFiles, target: NameTarget, declared: readonly NameDeclaration[], wanted: { shaders: boolean; materials: boolean }): NamePlace[] {
  const places = new Map<string, NamePlace>();
  const add = (at: NamePlace) => {
    const key = placeKey(at);
    if (!places.has(key)) places.set(key, at);
  };
  for (const { at } of declared) add({ ...at, declaration: true });
  if (wanted.shaders) for (const { file, sites } of shaderSpellings(index, target)) for (const { start, end } of sites) add(locationIn(file, start, end));
  for (const { at, sure } of csharpPlaces(index, files, target)) add(sure ? at : { ...at, unsure: true });
  if (wanted.materials) for (const at of materialPlaces(index, target)) add(at);
  return [...places.values()];
}

export function nameUsesQuery(index: ProjectIndex, files: ProjectFiles, query: NameUsesQuery): NameUsesResult {
  if (query.action === "named") {
    const target = nameInProject(index, files, query.name);
    if (!target) return { kind: "nameUses" };
    const declared = declarations(index, target);
    return { kind: "nameUses", of: target.kind, declarations: declared, places: placesOf(index, files, target, declared, { shaders: true, materials: true }) };
  }
  const { action, fileId, line, col } = query;
  const fromShader = isSourceFile(fileId);
  const subject = fromShader ? nameInShader(index, fileId, line, col) : nameInCSharp(index, fileId, line, col);
  if (!subject) return { kind: "nameUses" };
  const result: NameUsesResult = { kind: "nameUses", site: subject.site, of: subject.kind };
  const declared = action === "references" && fromShader && subject.kind === "property" ? [] : declarations(index, subject);
  if (action !== "references") return { ...result, declarations: declared };
  return { ...result, places: placesOf(index, files, subject, declared, { shaders: !fromShader, materials: subject.kind === "keyword" }) };
}
