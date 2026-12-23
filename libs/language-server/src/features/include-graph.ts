// The includes of a project and of one pass, for the include graph and the
// include tree.
import type { TracedInclude } from "@clerin/shader-engine/language-service/include-trace";
import type { DocumentContext, ProjectAnalyses } from "../project/project-analyses";
import type { ProjectFiles } from "../project/project-files";
import type { IncludeFile, IncludeGraph, IncludeTrace } from "../protocol";
import { fileUri } from "./positions";

const includeFile = (files: ProjectFiles, id: string): IncludeFile => ({ id, uri: fileUri(files, id), readOnly: files.readOnly(id) });

export async function includeGraph(analyses: ProjectAnalyses, projectRoot: string, signal: AbortSignal): Promise<IncludeGraph | null> {
  const scope = analyses.indexScope(projectRoot);
  const found = scope?.signal ? await analyses.searchIndex(scope, { kind: "includes" }, signal) : null;
  if (found?.kind !== "includes" || !scope) return null;
  const at = new Map(found.files.map(({ fileId }, index) => [fileId, index]));
  return {
    files: found.files.map(({ fileId }) => includeFile(scope.files, fileId)),
    includes: found.files.flatMap(({ includes }, from) => includes.map(([line, path, target]) =>
      ({ from, line: line - 1, path, to: (target === null ? undefined : at.get(target)) ?? null }))),
  };
}

/** What the pass that the line (0-based) of the document is shown in includes; without a line, the program of the context. */
export async function includeTrace(context: DocumentContext, line: number | null, current: () => boolean): Promise<IncludeTrace | null> {
  const { project, files, service, hosts, fileId, profile, revision } = context;
  const host = profile.host ?? { shader: fileId, pass: null };
  const found = line === null ? await service.programIncludeTrace(host, profile.keywords, current) : await service.includeTrace(fileId, line + 1, profile, current);
  const { shader, pass } = (line === null ? null : await hosts.passShown(fileId, line, profile)) ?? host;
  if (!found || !current()) return null;
  const label = pass && (await hosts.shaderPasses(shader)).find((choice) => choice.subShader === pass.subShader && choice.pass === pass.pass);
  const read = new Set(found.files);
  const ids = [...new Set([...read, ...found.includes.flatMap(({ target }) => target ?? [])])];
  const at = new Map(ids.map((id, index) => [id, index]));
  const row = ({ from, line: from1, literal, target, state, condition }: TracedInclude): IncludeTrace["includes"][number] =>
    ({ from: at.get(from)!, line: from1 - 1, path: literal, to: target === null ? null : at.get(target)!, state, ...(condition === undefined ? {} : { condition }) });
  return {
    projectRoot: project.root, file: fileId, program: { shader, pass: label ?? null }, revision,
    files: ids.map((id) => ({ ...includeFile(files, id), read: read.has(id) })), includes: found.includes.map(row),
  };
}
