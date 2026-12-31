import { MarkupKind, type Hover, type Location, type Position } from "vscode-languageserver/node";
import type { NameUsesQuery } from "../indexing/name-uses";
import type { ProjectAnalyses } from "../project/project-analyses";
import type { IndexScope } from "../project/project-indexing";
import type { UnityProject } from "../protocol";
import { codeBlock, declaredAt, shaderLabBlock } from "./markdown";
import { enginePosition, lspLocations, lspRange } from "./positions";

/** More would push what other extensions say of the string out of sight. */
const MAX_HOVER_DECLARATIONS = 5;

async function ask(analyses: ProjectAnalyses, { scope, fileId }: { scope: IndexScope; fileId: string }, position: Position,
  action: Exclude<NameUsesQuery["action"], "named">, signal: AbortSignal, current: () => boolean,
) {
  if (!scope.signal || !current()) return null;
  const answer = await analyses.searchIndex(scope, { kind: "nameUses", action, fileId, ...enginePosition(position) }, signal);
  return current() && !scope.signal.aborted && answer?.kind === "nameUses" && answer.site ? answer : null;
}

/** Where shaders declare the property or keyword a C# string names. */
export async function nameDefinition(analyses: ProjectAnalyses, context: { scope: IndexScope; fileId: string }, position: Position,
  signal: AbortSignal, current: () => boolean,
): Promise<Location[]> {
  const found = await ask(analyses, context, position, "definition", signal, current);
  return lspLocations(context.scope.files, (found?.declarations ?? []).map(({ at }) => at));
}

/** Every place of the name from a C# string; from a shader those in C# and in materials. */
export async function nameReferences(analyses: ProjectAnalyses, context: { scope: IndexScope; fileId: string }, position: Position,
  includeDeclaration: boolean, signal: AbortSignal, current: () => boolean,
): Promise<Location[]> {
  const found = await ask(analyses, context, position, "references", signal, current);
  return lspLocations(context.scope.files, (found?.places ?? []).filter(({ declaration }) => includeDeclaration || !declaration));
}

export async function nameHover(analyses: ProjectAnalyses, context: { scope: IndexScope; fileId: string; project: UnityProject }, position: Position,
  signal: AbortSignal, current: () => boolean,
): Promise<Hover | null> {
  const found = await ask(analyses, context, position, "hover", signal, current);
  if (!found?.declarations?.length) return null;
  // The shaders of a package often declare a property the same way.
  const texts = new Map<string, NonNullable<typeof found.declarations>>();
  for (const declaration of found.declarations) texts.set(declaration.text, [...texts.get(declaration.text) ?? [], declaration]);
  const shown = [...texts].slice(0, MAX_HOVER_DECLARATIONS).map(([text, [{ at, shader }, ...others]]) => {
    const block = text.startsWith("#") || !shader ? codeBlock([text]) : shaderLabBlock(text);
    const more = others.length ? ` · +${others.length}` : "";
    return `${block}\n\n${found.of} · ${declaredAt({ files: context.scope.files, project: context.project }, at.fileId, at.line)}${more}`;
  });
  if (texts.size > shown.length) shown.push(`+${texts.size - shown.length}`);
  return { range: lspRange(found.site!), contents: { kind: MarkupKind.Markdown, value: shown.join("\n\n---\n\n") } };
}
