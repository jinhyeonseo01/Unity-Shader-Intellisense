// The project's declarations of a name that the document's analysis cannot
// explain: its #include is in the shader or the graph that includes this file,
// or nothing turns its line on. They only share the name, so the hover says so
// and nothing that has to be right about the name asks for them: references,
// rename and diagnostics do without.
import { MarkupKind, type Hover, type Location, type Position } from "vscode-languageserver/node";
import type { IndexedDefinition } from "../indexing/symbol-search";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import { codeBlock, commentMarkdown, declaredAt, symbolDetails } from "./markdown";
import { enginePosition, lspLocations } from "./positions";

/** More would push what else the hover says out of sight. */
const MAX_HOVER_DECLARATIONS = 5;

const CALLED = new Set(["function", "macro"]);

async function candidates(analyses: ProjectAnalyses, context: DocumentContext, position: Position, signal: AbortSignal, current: () => boolean): Promise<{ name: string; definitions: IndexedDefinition[] } | null> {
  // The last index, while a new one is made: a name being typed is asked for between two.
  const scope = analyses.indexScope(context.project.root, true);
  if (!scope?.signal) return null;
  const written = await context.service.unresolvedName(context.fileId, enginePosition(position), context.profile, current);
  if (!written || !current()) return null;
  const found = await analyses.searchIndex(scope, { kind: "symbol", name: written.name }, signal);
  if (found?.kind !== "symbol" || !current()) return null;
  const definitions = found.definitions.filter(({ kind }) => (written.called ? CALLED.has(kind) : kind !== "function" && kind !== "keyword"));
  return definitions.length ? { name: written.name, definitions } : null;
}

export async function candidateLocations(analyses: ProjectAnalyses, context: DocumentContext, position: Position, signal: AbortSignal, current: () => boolean): Promise<Location[]> {
  return lspLocations(context.files, (await candidates(analyses, context, position, signal, current))?.definitions ?? []);
}

/** `note`: what says that these only share the name. */
export async function candidateHover(analyses: ProjectAnalyses, context: DocumentContext, position: Position,
  { candidatesNote = "Not declared in what this file reads here. The project has these with the same name:", symbolLink }: { candidatesNote?: string; symbolLink?: string },
  signal: AbortSignal, current: () => boolean,
): Promise<Hover | null> {
  const found = await candidates(analyses, context, position, signal, current);
  if (!found) return null;
  const titles = new Map<string, IndexedDefinition[]>();
  for (const definition of found.definitions) titles.set(definition.title, [...titles.get(definition.title) ?? [], definition]);
  const shown = [...titles].slice(0, MAX_HOVER_DECLARATIONS).map(([title, [{ kind, fileId, line, about }, ...others]]) => [
    codeBlock([title]),
    ...(about && titles.size === 1 ? [commentMarkdown(about)] : []),
    `${kind} · ${declaredAt(context, fileId, line)}${others.length ? ` · +${others.length}` : ""}`,
  ].join("\n\n"));
  const more = titles.size - shown.length;
  const details = symbolDetails(symbolLink, context.project.root, found.name, found.definitions[0].kind);
  if (more || details) shown.push([...(more ? [`+${more}`] : []), ...(details ? [details.slice(" · ".length)] : [])].join(" · "));
  return { contents: { kind: MarkupKind.Markdown, value: [commentMarkdown(candidatesNote), ...shown].join("\n\n") } };
}
