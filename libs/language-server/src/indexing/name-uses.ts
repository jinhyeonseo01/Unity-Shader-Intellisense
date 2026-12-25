// Where a project writes the name of a material property or a keyword:
// in the shaders that have it, in C# strings and in materials.
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import { renameSpellings } from "@clerin/shader-engine/language-service/rename";
import { propertySites, propertySiteAt, propertyTitle, TEXTURE_HELPERS } from "@clerin/shader-engine/shaderlab/material-properties";
import { isShaderFile, parseShaderLab, type PropertyDecl } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { propertyKeywords } from "@clerin/shader-engine/shaderlab/property-keywords";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isSourceFile, type ProjectFiles } from "../project/project-files";
import { tokenizeCSharp } from "./csharp-lexer";
import { usesOf } from "./csharp-name-query";
import type { ProjectIndex } from "./project-index";
import { nameKey } from "./shader-links";
import { declaredKeywords, declaresKeyword, fileOf, namesOf, programFiles, reachOf, shaderChain, sourceOf } from "./shader-reach";

export type NameUsesQuery = { kind: "nameUses"; action: "definition" | "references" | "hover"; fileId: string; line: number; col: number };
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

export type NamePlace = FileLocation & { declaration?: boolean };
/** `programs`: the shaders and programs that have the name, those of the project's own folders first. */
export type NameSubject = { kind: "property" | "keyword"; name: string; site: FileLocation; programs: string[] };

const placeOf = (file: SourceFile, start: number, end: number): FileLocation =>
  ({ fileId: file.fileId, ...file.positionOf(start), length: end - start });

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
  const site = placeOf(file, start, start + name.length);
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
  const site = placeOf(file, use.start, use.end);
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
export function nameSpellings(file: SourceFile, kind: NameSubject["kind"], name: string): { start: number; end: number }[] {
  const code = renameSpellings(file, name).filter(({ start }) => file.text[start - 1] !== ".");
  if (!isShaderFile(file.fileId)) return code;
  const doc = parseShaderLab(file);
  const inShaderLab = kind === "property" ? propertySites(doc).filter((site) => site.name === name)
    : doc.properties.flatMap((property) => keywordDrawer(file, property, name)?.written ?? []);
  return [...inShaderLab, ...code];
}

function declarations(index: ProjectIndex, { kind, name, programs }: NameSubject): NameDeclaration[] {
  const found = new Map<string, NameDeclaration>();
  const add = (file: SourceFile, start: number, end: number, text: string, shader: string) => {
    const at = placeOf(file, start, end);
    const key = JSON.stringify([at.fileId, at.line, at.col]);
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
      const key = JSON.stringify([row.fileId, row.line, row.col]);
      if (!found.has(key)) found.set(key, { at: { fileId: row.fileId, line: row.line, col: row.col, length: row.length }, text: row.title, shader: "" });
    }
  }
  return [...found.values()];
}

/** Where the files the programs read in any variant write the name. */
export function shaderSpellings(index: ProjectIndex, { kind, name, programs }: Pick<NameSubject, "kind" | "name" | "programs">) {
  const reached = new Set(programs.flatMap((id) => [...reachOf(index, id).files]));
  return [...reached].flatMap((id) => {
    const file = sourceOf(index, id)?.includes(name) ? fileOf(index, id) : null;
    const sites = file ? nameSpellings(file, kind, name) : [];
    return file && sites.length ? [{ file, sites }] : [];
  });
}

/** `sure`: the file shows that the string is for one of the programs. */
export type CSharpPlace = { at: FileLocation; sure: boolean };

/**
 * The C# strings that are the name. A string whose shader the file does not
 * show counts in the project's own files, and not in packages, where it is
 * for the package's shaders.
 */
export function csharpPlaces(index: ProjectIndex, files: ProjectFiles, { kind, name, programs }: Pick<NameSubject, "kind" | "name" | "programs">): CSharpPlace[] {
  const own = new Set(programs);
  return [...index.observations.assets].flatMap(([id, text]) => {
    if (!/\.cs$/i.test(id) || !text?.includes(`"${name}"`)) return [];
    const uses = new Map(usesOf(index, id, text).map((use) => [use.start, use]));
    const file = new SourceFile(id, text);
    return tokenizeCSharp(text).flatMap(({ literal }) => {
      if (literal?.name !== name) return [];
      const use = uses.get(literal.start);
      if (use && (use.kind === "property") !== (kind === "property")) return [];
      const sure = !!use?.shader;
      if (sure ? !shadersNamed(index, use.shader!).some((shader) => own.has(shader)) : files.readOnly(id)) return [];
      return [{ at: placeOf(file, literal.start, literal.end), sure }];
    });
  });
}

export const shaderGuids = ({ materials: { guids } }: ProjectIndex, programs: readonly string[]): string[] =>
  [...guids].flatMap(([guid, paths]) => (paths.some((path) => programs.includes(path)) ? [guid] : []));

const MATERIAL = /^--- !u!21 [^\n]*\n(?:(?!--- )[^\n]*(?:\n|$))*/gm;
const KEYWORD_LIST = /^  m_(?:Valid|Invalid)Keywords:[ \t]*\n((?:  - [^\n]*(?:\n|$))*)/gm;

/** Where the materials in a Unity file that have one of the shaders list the keyword. */
export function savedKeywords(fileId: string, text: string, guids: readonly string[], name: string): FileLocation[] {
  if (!text.includes(`- ${name}`)) return [];
  const file = new SourceFile(fileId, text);
  return [...text.matchAll(MATERIAL)].flatMap(({ 0: material, index: from }) => {
    const shader = /^  m_Shader: \{[^}]*guid: (\w+)/m.exec(material)?.[1];
    if (!shader || !guids.includes(shader)) return [];
    return [...material.matchAll(KEYWORD_LIST)].flatMap((list) => {
      let at = from + list.index + list[0].length - list[1].length;
      return list[1].split("\n").flatMap((line) => {
        const start = at + "  - ".length;
        at += line.length + 1;
        return line.trimEnd() === `  - ${name}` ? [placeOf(file, start, start + name.length)] : [];
      });
    });
  });
}

/** Where the `.mat` files list the keyword. */
export function materialPlaces(index: ProjectIndex, { name, programs }: Pick<NameSubject, "name" | "programs">): FileLocation[] {
  const guids = shaderGuids(index, programs);
  return guids.length ? [...index.observations.assets].flatMap(([id, text]) => (/\.mat$/i.test(id) && text ? savedKeywords(id, text, guids, name) : [])) : [];
}

export function nameUsesQuery(index: ProjectIndex, files: ProjectFiles, { action, fileId, line, col }: NameUsesQuery): NameUsesResult {
  const fromShader = isSourceFile(fileId);
  const subject = fromShader ? nameInShader(index, fileId, line, col) : nameInCSharp(index, fileId, line, col);
  if (!subject) return { kind: "nameUses" };
  const result: NameUsesResult = { kind: "nameUses", site: subject.site, of: subject.kind };
  const declared = action === "references" && fromShader && subject.kind === "property" ? [] : declarations(index, subject);
  if (action !== "references") return { ...result, declarations: declared };
  const places = new Map<string, NamePlace>();
  const add = (at: NamePlace) => {
    const key = JSON.stringify([at.fileId, at.line, at.col]);
    if (!places.has(key)) places.set(key, at);
  };
  for (const { at } of declared) add({ ...at, declaration: true });
  if (!fromShader) for (const { file, sites } of shaderSpellings(index, subject)) for (const { start, end } of sites) add(placeOf(file, start, end));
  for (const { at } of csharpPlaces(index, files, subject)) add(at);
  if (subject.kind === "keyword") for (const at of materialPlaces(index, subject)) add(at);
  return { ...result, places: [...places.values()] };
}
