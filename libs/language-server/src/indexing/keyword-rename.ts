// Renaming a keyword of the user's own shaders. A keyword is a name that
// shaders, materials and scripts share as text, so the rename follows the
// name through the files the shaders read. It stops where the name reaches
// code of a package or of Unity, which would keep the old one.
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import { validRenameName } from "@clerin/shader-engine/language-service/rename";
import { fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import { KEYWORD_SECTIONS } from "@clerin/shader-engine/profile/keyword-catalog";
import type { PropertyDecl } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { message, type Message } from "@clerin/shader-engine/text/message";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { UNITY_IMPLICIT_KEYWORDS, UNITY_SHORTCUT_PRAGMA_KEYWORDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import { isShaderHeader, normalizedSource, withoutByteOrderMark, type ProjectFiles } from "../project/project-files";
import { graphsUsing } from "./graph-links";
import { csharpPlaces, keywordDrawer, materialPlaces, nameInShader, nameSpellings, savedKeywords, shaderGuids } from "./name-uses";
import type { ProjectIndex } from "./project-index";
import { MAX_HOLDER_BYTES } from "./project-properties";
import { nameKey } from "./shader-links";
import { declaresKeyword, fileOf, namesOf, programFiles, reachOf, sourceOf } from "./shader-reach";

/** Without `newName` it is asked whether the name can change at all. */
export type KeywordRenameQuery = { kind: "keywordRename"; fileId: string; line: number; col: number; newName?: string };

/**
 * What an edit belongs to, which says how sure it is: `otherScripts` are C#
 * strings that do not show their shader, `embedded` materials in scenes,
 * prefabs and other assets.
 */
export type KeywordEditGroup = "shaders" | "scripts" | "otherScripts" | "variants" | "materials" | "embedded";
type KeywordEdit = { at: FileLocation; newText: string; group: KeywordEditGroup };
export type KeywordRenameFile = { fileId: string; text: string; edits: KeywordEdit[] };
/** Without a `site` there is no keyword at the place. `heldBy`: why it cannot be renamed. */
export type KeywordRename = { site?: FileLocation; name?: string; heldBy?: Message; files?: KeywordRenameFile[]; warnings?: Message[] };

const SECTIONS_UNITY_SETS = new Set(["urp-lighting", "gi-probe", "renderer-features", "engine-platform"]);
/** Unity and URP turn these on by name, whatever shader declares them. */
const UNITY_KEYWORDS: ReadonlySet<string> = new Set([
  ...KEYWORD_SECTIONS.flatMap(({ id, names }) => (SECTIONS_UNITY_SETS.has(id) ? names : [])),
  ...Object.values(UNITY_SHORTCUT_PRAGMA_KEYWORDS).flat(), ...UNITY_IMPLICIT_KEYWORDS,
]);

/** The shaders the keyword joins, and the files that write it. */
type Joined = { programs: Set<string>; written: Map<string, SourceFile> };

/**
 * Follows the name from the first shaders: a header they share takes in every
 * other program that reads it, and Fallback and UsePass the shader whose
 * material sets the keyword for the pass.
 */
function joinedPrograms(index: ProjectIndex, files: ProjectFiles, name: string, first: readonly string[], newName?: string): Joined | Message {
  const all = programFiles(index);
  const lent = new Map(all.map((id) => [id, (index.names.shaders.get(id)?.indirect ?? [])
    .flatMap(({ shader }) => index.names.declarations.get(nameKey({ shader }))?.map(({ fileId }) => fileId) ?? [])]));
  const programs = new Set(first);
  const written = new Map<string, SourceFile>();
  // A Set visits what is added while it is iterated.
  for (const program of programs) {
    const properties = namesOf(index, program)?.properties ?? [];
    for (const id of [...reachOf(index, program).files]) {
      const text = sourceOf(index, id);
      const names = [name, ...(newName === undefined ? [] : [newName])].filter((word) => text?.includes(word));
      const file = names.length ? fileOf(index, id) : null;
      for (const word of file ? names : []) {
        if (!nameSpellings(file!, "keyword", word).length) continue;
        if (files.readOnly(id)) return message("rename.keywordInPackage", { name: word, file: id });
        if (word === newName) return message("rename.nameInUse", { name: word });
        if (written.has(id)) continue;
        written.set(id, file!);
        if (isShaderHeader(id)) for (const other of all) if (reachOf(index, other).files.has(id)) programs.add(other);
      }
    }
    const file = fileOf(index, program);
    if (file && properties.some((property) => keywordDrawer(file, property, name)) && files.readOnly(program)) {
      return message("rename.keywordInPackage", { name, file: program });
    }
    if (file && newName !== undefined && properties.some((property) => property.name === newName || keywordDrawer(file, property, newName))) {
      return message("rename.nameInUse", { name: newName });
    }
    for (const id of lent.get(program) ?? []) if (declaresKeyword(index, id, name)) programs.add(id);
    for (const [id, passes] of lent) if (passes.includes(program)) programs.add(id);
  }
  return { programs, written };
}

/** The C# files that declare a class and those it derives from. `complete`: up to Unity's own `ShaderGUI`. */
function inspectorFiles(index: ProjectIndex, className: string): { files: string[]; complete: boolean } {
  const found = new Set<string>();
  const visited = new Set<string>();
  for (let name: string | undefined = className.split(".").at(-1)!; name; ) {
    if (name === "ShaderGUI") return { files: [...found], complete: true };
    if (visited.has(name)) break;
    visited.add(name);
    const declared: RegExp = new RegExp(`\\bclass\\s+${name}\\b(?:\\s*:\\s*(?:global::)?([\\w.]+))?`);
    let base: string | undefined;
    for (const [id, text] of index.observations.assets) {
      const match = /\.cs$/i.test(id) && text?.includes(name) ? declared.exec(text) : null;
      if (!match) continue;
      found.add(id);
      base ??= match[1];
    }
    name = base?.split(".").at(-1);
  }
  return { files: [...found], complete: false };
}

/** What a package's inspector says against the rename, and the project's own inspectors of these shaders alone. */
function inspectors(index: ProjectIndex, files: ProjectFiles, name: string, newName: string | undefined, programs: ReadonlySet<string>) {
  const own = new Set<string>();
  const warnings: Message[] = [];
  for (const program of programs) {
    const { editors = [], name: shader = program } = namesOf(index, program) ?? {};
    for (const editor of editors) {
      const { files: sources, complete } = inspectorFiles(index, editor);
      if (!complete) warnings.push(message("rename.inspectorUnknown", { editor, shader, name }));
      const roots = new Set(sources.filter((id) => files.readOnly(id)).map((id) => `${fileIdRoot(id)}/`));
      for (const [id, text] of roots.size ? index.observations.assets : []) {
        if (!/\.cs$/i.test(id) || !text || ![...roots].some((root) => id.startsWith(root))) continue;
        const word = [name, newName].find((word) => word !== undefined && text.includes(`"${word}"`));
        if (word) return { heldBy: message("rename.keywordInspector", { name: word, editor, shader }) };
      }
      const alone = programFiles(index).every((id) => programs.has(id) || !namesOf(index, id)?.editors.includes(editor) || !declaresKeyword(index, id, name));
      if (alone) for (const id of sources) if (!files.readOnly(id)) own.add(id);
    }
  }
  return { own, warnings };
}

/** `Plus More` for `PLUS_MORE`, in the style of the item it takes the place of. */
function enumItem(old: string, name: string): string {
  if (old === old.toUpperCase()) return name;
  const words = name.toLowerCase().split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return words.join(old.includes(" ") ? " " : "_");
}

/** The edit that gives the property's drawer the new keyword, where the drawer makes the name itself. */
function drawerEdit(file: SourceFile, property: PropertyDecl, name: string, newName: string): Omit<KeywordEdit, "group"> | Message | null {
  const drawer = keywordDrawer(file, property, name);
  if (!drawer || drawer.written) return null;
  const { attribute: { start, end, name: attribute, args } } = drawer;
  const open = file.text.indexOf(attribute, start) + attribute.length;
  const edit = (from: number, to: number, newText: string) => ({ at: { fileId: file.fileId, ...file.positionOf(from), length: to - from }, newText });
  if (attribute !== "KeywordEnum") return edit(open, end - "]".length, `(${newName})`);
  const prefix = `${property.name}_`.toUpperCase();
  if (!newName.startsWith(prefix) || newName === prefix || newName !== newName.toUpperCase()) {
    return message("rename.keywordOfProperty", { name, property: property.name, prefix });
  }
  let at = file.text.indexOf("(", open) + 1;
  for (const arg of args!.split(",")) {
    const item = arg.trim();
    const from = at + arg.indexOf(item);
    if (prefix + item.replaceAll(" ", "_").toUpperCase() === name) return edit(from, from + item.length, enumItem(item, newName.slice(prefix.length)));
    at += arg.length + 1;
  }
  return null;
}

const VARIANTS_OF_SHADER = /^[ \t]*- first: \{[^}]*guid: (\w+)[^}]*\}\n((?:(?![ \t]*- first:)[^\n]*(?:\n|$))*)/gm;

/** Where a `.shadervariants` file lists the keyword for one of the shaders. Unity breaks long lists into lines. */
function variantPlaces(fileId: string, text: string, guids: readonly string[], name: string): FileLocation[] {
  const file = new SourceFile(fileId, text);
  return [...text.matchAll(VARIANTS_OF_SHADER)].filter(([, guid]) => guids.includes(guid)).flatMap(({ 0: block, 2: body, index }) =>
    [...body.matchAll(/keywords:([^:]*?)\s+passType:/g)].flatMap((list) =>
      [...list[1].matchAll(/\S+/g)].filter(([word]) => word === name).map((word) => {
        const start = index + block.length - body.length + list.index + "keywords:".length + word.index;
        return { fileId, ...file.positionOf(start), length: name.length };
      })));
}

/** The places in the assets the index does not read. Null where they are too large to read all. */
async function assetPlaces(files: ProjectFiles, guids: readonly string[], name: string, current: () => boolean):
  Promise<{ fileId: string; text: string; places: FileLocation[] }[] | null> {
  if (!guids.length) return [];
  const found: { fileId: string; text: string; places: FileLocation[] }[] = [];
  let left = MAX_HOLDER_BYTES;
  for (const fileId of await files.sourceFileIds(current, true, (id) => /\.(?:unity|prefab|asset|shadervariants)$/i.test(id))) {
    if (!current()) return null;
    if (files.readOnly(fileId)) continue;
    const raw = await files.readText(fileId, left);
    if (raw === null) return null;
    left -= raw.length;
    if (!raw.includes(name)) continue;
    const text = normalizedSource(withoutByteOrderMark(raw))!;
    const places = /\.shadervariants$/i.test(fileId) ? variantPlaces(fileId, text, guids, name) : savedKeywords(fileId, text, guids, name);
    if (places.length) found.push({ fileId, text, places });
  }
  return found;
}

export async function keywordRename(index: ProjectIndex, files: ProjectFiles, { fileId, line, col, newName }: KeywordRenameQuery,
  current: () => boolean,
): Promise<KeywordRename> {
  const subject = nameInShader(index, fileId, line, col);
  if (subject?.kind !== "keyword") return {};
  const { name, site } = subject;
  const held = (heldBy: Message): KeywordRename => ({ site, name, heldBy });
  if (newName !== undefined && (!validRenameName(newName) || newName === name || /^_+$/.test(newName))) return { site, name };
  const ofUnity = [name, newName].find((word) => word !== undefined && UNITY_KEYWORDS.has(word));
  if (ofUnity) return held(message("rename.keywordOfUnity", { name: ofUnity }));
  const joined = joinedPrograms(index, files, name, subject.programs, newName);
  if ("key" in joined) return held(joined);
  const { programs, written } = joined;
  const { heldBy, own = new Set<string>(), warnings = [] } = inspectors(index, files, name, newName, programs);
  if (heldBy) return held(heldBy);
  if (newName === undefined) return { site, name };

  const edits = new Map<string, KeywordRenameFile>();
  const add = (at: FileLocation, group: KeywordEditGroup, text: string, newText = newName) => {
    const file = edits.get(at.fileId) ?? { fileId: at.fileId, text, edits: [] };
    file.edits.push({ at, newText, group });
    edits.set(at.fileId, file);
  };
  for (const [id, file] of written) for (const { start, end } of nameSpellings(file, "keyword", name)) {
    add({ fileId: id, ...file.positionOf(start), length: end - start }, "shaders", file.text);
  }
  for (const program of programs) {
    const names = namesOf(index, program);
    for (const property of names?.properties ?? []) {
      const edit = drawerEdit(names!.file, property, name, newName);
      if (edit && "key" in edit) return held(edit);
      if (edit) add(edit.at, "shaders", names!.file.text, edit.newText);
    }
  }
  for (const id of edits.keys()) if (!await files.writableSource(id)) return held(message("rename.readOnly", { name, file: id }));

  const target = { kind: "keyword" as const, name, programs: [...programs] };
  const { assets } = index.observations;
  for (const { at, sure } of csharpPlaces(index, files, target)) {
    if (!files.readOnly(at.fileId)) add(at, sure || own.has(at.fileId) ? "scripts" : "otherScripts", assets.get(at.fileId)!);
  }
  for (const at of materialPlaces(index, target)) if (!files.readOnly(at.fileId)) add(at, "materials", assets.get(at.fileId)!);
  const saved = await assetPlaces(files, shaderGuids(index, target.programs), name, current);
  if (!current()) return { site, name };
  if (!saved) warnings.push(message("rename.assetsNotSearched", { name }));
  for (const { fileId: id, text, places } of saved ?? []) for (const at of places) add(at, /\.shadervariants$/i.test(id) ? "variants" : "embedded", text);
  for (const id of edits.keys()) if (!await files.writableSource(id)) {
    edits.delete(id);
    warnings.push(message("rename.leftReadOnly", { name, file: id }));
  }

  const open = new Set(target.programs.flatMap((id) => reachOf(index, id).missing));
  for (const id of open) if (!files.readOnly(id)) warnings.push(message("rename.includeMissing", { name, file: id }));
  for (const graph of graphsUsing(index.graphs, new Set(written.keys()))) warnings.push(message("rename.graphKeyword", { name, graph }));
  return { site, name, files: [...edits.values()], warnings };
}
