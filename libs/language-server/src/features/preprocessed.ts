// The preprocessed program an open document's line is analyzed in, as text for
// a read-only document, with the source of each line.
import type { DocumentContext } from "../project/project-analyses";
import type { PreprocessedOutput } from "../protocol";
import { fileUri } from "./positions";
import { shaderContext } from "./shader-context";

export async function preprocessedOutput(context: DocumentContext, line: number, current: () => boolean): Promise<PreprocessedOutput | null> {
  const { service, files, fileId, profile, project } = context;
  const found = await service.preprocessed(fileId, line + 1, profile, current, project.formatGenerated !== false);
  if (!found || !current()) return null;
  const { shader, pass, platform, keywords } = await shaderContext(context, line, current);
  // The conditions the text holds for, which tell two of them apart.
  const head = [
    `// ${[shader ?? fileId, pass].filter(Boolean).join(" · ")}`,
    `// ${[platform.id, ...keywords.flatMap(({ applied }) => (applied.value ? [applied.value] : []))].join(" ")}`,
  ];
  const read = [...new Set(found.sources.flatMap((from) => (from ? [from.fileId] : [])))];
  const at = new Map(read.map((id, index) => [id, index]));
  const own = found.first.get(fileId);
  const same = own?.get(line + 1);
  const next = same ?? own?.get(Math.min(...[...own.keys()].filter((other) => other > line + 1)));
  return {
    shader: shader ?? fileId, pass, text: [...head, found.text].join("\n"),
    files: read.map((id) => fileUri(files, id)),
    sources: [...head.map(() => null), ...found.sources.map((from) => from && [at.get(from.fileId)!, from.line - 1, from.col - 1] as [number, number, number])],
    line: next === undefined ? null : next + head.length, exact: same !== undefined,
  };
}
