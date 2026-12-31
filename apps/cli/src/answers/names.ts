// The answers about a name: what it is, where it is used, what a rename takes.
import type { NameUse, ProjectState, RenameAnswer, RenameEdit, SymbolAnswer, SymbolDefinition, UsesAnswer } from "@clerin/shader-language-server/offline";
import { base, NO_INDEX, shortPlace, unanswered, type Answer, type ShortPlace, type Told } from "./answer";
import { fitting, gapLines, indent, lines, plural } from "./text";

type Definition = Omit<SymbolDefinition, keyof ShortPlace | "path"> & Partial<ShortPlace>;
type SymbolTold = Answer & Partial<Omit<SymbolAnswer, "definitions" | "instead" | "similar"> & Record<"definitions" | "instead" | "similar", Definition[]>>;
type UsesTold = Answer & { name: string; kind: string | null; uses: (ShortPlace & Pick<NameUse, "text" | "declaration" | "sure">)[] };
type RenameTold = Answer & Pick<RenameAnswer, "name" | "newName" | "kind" | "complete"> & { edits: (ShortPlace & Pick<RenameEdit, "endColumn" | "text" | "newText" | "sure">)[] };

const MAX_DEFINITIONS = 6;
const MAX_SIMILAR = 5;
const MAX_NEEDS = 6;

// A function of the language is in no file.
const definitionOf = ({ file, path, line, column, ...rest }: SymbolDefinition): Definition => ({ ...rest, ...(file ? shortPlace({ file, path, line, column }) : {}) });
const placeText = ({ file, line, path }: Definition) => (file ? ` — ${file}:${line}${path ? `\n  on disk: ${path}` : ""}` : "");
const briefly = (definition: Definition) => `  ${definition.title}${definition.file ? ` — ${definition.file}:${definition.line}` : " (HLSL)"}`;

/** Overloads in one file say their place and what they are for once. */
function definitionsText(definitions: readonly Definition[]): string[] {
  const groups = new Map<string, Definition[]>();
  for (const definition of definitions) {
    const key = JSON.stringify([definition.file, definition.about]);
    groups.set(key, [...groups.get(key) ?? [], definition]);
  }
  return [...groups.values()].map((group) => lines(
    group.map(({ kind, title, line }, i) => `${title.startsWith(kind) ? "" : `${kind} `}${title}${i ? ` (line ${line})` : placeText(group[0])}`),
    group[0].about && indent(group[0].about), group.map(({ code }) => code && indent(code)).filter((code) => code !== null),
  ));
}

/** The lines as a pass writes them, in their order. */
function includeText({ headers, needs, verified }: NonNullable<SymbolAnswer["include"]>): string {
  const left = needs.length - MAX_NEEDS;
  const why = needs.length ? `Declare what it uses before it: ${needs.slice(0, MAX_NEEDS).join(", ")}${left > 0 ? ` and ${left} more` : ""}`
    : !verified && "Not known to work alone: the name may need a keyword or other code before it";
  return lines("To use it:", headers.map((header) => `  #include "${header}"`), why && `  ${why}`);
}

export function tellSymbol(state: ProjectState, name: string, found: SymbolAnswer | null): Told<SymbolTold> {
  if (!found) return { answer: base(state, "incomplete", [NO_INDEX]), text: gapLines([NO_INDEX])[0] };
  const { definitions, builtin, include } = found;
  const [defined, instead, similar] = [definitions, found.instead, found.similar].map((list) => list.map(definitionOf));
  const known = definitions.length > 0 || builtin !== null;
  const answer = { ...base(state, unanswered(known, []), []), name, builtin, include, definitions: defined, instead, similar };
  const { shown, omitted } = fitting(definitionsText(defined.slice(0, MAX_DEFINITIONS)), 1600);
  const left = omitted + Math.max(0, defined.length - MAX_DEFINITIONS);
  return { answer, text: lines(
    !known && `${name}: not in this project (URP ${state.urp ?? "not installed"}) and not in HLSL`,
    builtin && lines(`${builtin.titles.slice(0, MAX_DEFINITIONS).join("\n")} (HLSL)`, builtin.about && indent(builtin.about), builtin.page && `  ${builtin.page}`),
    shown, left > 0 && `${plural(left, "more definition")} (--json gives all)`,
    include && includeText(include),
    instead.length > 0 && lines("Here it is written:", instead.map(briefly)),
    !known && similar.length > 0 && lines("Similar names:", similar.slice(0, MAX_SIMILAR).map(briefly)),
  ) };
}

const byFile = <T extends ShortPlace>(places: readonly T[]): [string, T[]][] =>
  [...places.reduce((files, place) => files.set(place.file, [...files.get(place.file) ?? [], place]), new Map<string, T[]>())];

export function tellUses(state: ProjectState, name: string, found: UsesAnswer | null): Told<UsesTold> {
  const notChecked = found ? found.notChecked : [NO_INDEX];
  const uses = (found?.uses ?? []).map(({ text, declaration, sure, ...place }) => ({ ...shortPlace(place), text, declaration, sure }));
  const answer = { ...base(state, unanswered(uses.length > 0, notChecked), notChecked), name, kind: found?.kind ?? null, uses };
  const { shown, omitted } = fitting(byFile(uses).map(([file, places]) => lines(file, places.map(({ line, column, text, declaration, sure }) =>
    `  ${line}:${column} ${text}${declaration ? "  [declared]" : ""}${sure ? "" : "  [maybe: the file does not show which shader it is for]"}`))));
  return { answer, text: lines(
    uses.length ? `${name} (${answer.kind}): ${plural(uses.length, "place")} in ${plural(byFile(uses).length, "file")}` : `${name}: the project does not declare it`,
    shown, omitted > 0 && `${plural(omitted, "more file")} (--json gives all)`, gapLines(notChecked),
  ) };
}

export function tellRename(state: ProjectState, name: string, newName: string, found: RenameAnswer | null): Told<RenameTold> {
  const why = found ? found.why : [NO_INDEX.why];
  const edits = (found?.edits ?? []).map(({ endColumn, text, newText, sure, ...place }) => ({ ...shortPlace(place), endColumn, text, newText, sure }));
  const complete = found?.complete ?? false;
  const notChecked = why.map((reason) => ({ what: complete ? `a part of renaming ${name}` : `whether these are all places of ${name}`, why: reason }));
  const answer = { ...base(state, complete ? "clean" : "incomplete", notChecked), name, newName, kind: found?.kind ?? null, complete, edits };
  const { shown, omitted } = fitting(byFile(edits).map(([file, places]) => lines(file, places.map(({ line, column, endColumn, text, newText, sure }) =>
    `  ${line}:${column}-${endColumn} → ${newText}  in: ${text}${sure ? "" : "  [maybe: look before you change it]"}`))));
  return { answer, text: lines(
    `${name} → ${newName}: ${plural(edits.length, "place")}, ${complete ? "which is all of them" : "NOT complete"}. Nothing was changed.`,
    why.map((reason) => `Why: ${reason}`), shown, omitted > 0 && `${plural(omitted, "more file")} (--json gives all)`,
  ) };
}
