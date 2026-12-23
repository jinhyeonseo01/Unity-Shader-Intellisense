// Hints about code the document writes elsewhere: the condition an #endif
// closes and the type a macro stands for. They hold only code, no sentences.
import type { InlayHint, Range } from "vscode-languageserver/node";
import type { DocumentContext } from "../project/project-analyses";

/** `settings`: the section `unityShader.inlayHints` as the client gives it. */
export async function inlayHints(context: DocumentContext, { start, end }: Range, settings: unknown, current?: () => boolean): Promise<InlayHint[]> {
  const { endif, macroTypes } = (settings ?? {}) as { endif?: unknown; macroTypes?: unknown };
  const wanted = { endif: endif !== false, macroTypes: macroTypes === true };
  if (!wanted.endif && !wanted.macroTypes) return [];
  const found = await context.service.inlayHints(context.fileId, start.line + 1, end.line + 1, wanted, context.profile, current);
  return [...found.endif, ...found.macroTypes].map(({ line, col, text }) =>
    ({ position: { line: line - 1, character: col - 1 }, label: text, paddingLeft: true }));
}
