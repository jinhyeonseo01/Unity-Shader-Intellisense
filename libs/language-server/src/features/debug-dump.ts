// The analysis state of one document as text, to attach to a bug report: the
// project, how its packages resolved and the rendering environment its
// keywords come from (with the platform), where the document is analyzed
// (host pass, keywords, the macros the pass starts with), the files it read
// and where they are on disk, the includes that found no file, its outline and
// its diagnostics. Plain English lines, like a log.
import { formatMessage } from "@clerin/shader-engine/text/message";
import type { ProjectPlatform, ProjectRendering } from "../protocol";
import { unmeasuredVersions } from "../project/urp-source";
import type { ProjectAnalyses } from "../project/project-analyses";

export async function debugDump(analyses: ProjectAnalyses, uri: string): Promise<string> {
  const lines = [`Document: ${uri}`, `Server: Node ${process.version}, ${process.platform} ${process.arch}`, ""];
  const context = await analyses.documentContext(uri);
  if (!context) {
    const projects = analyses.unityProjects();
    lines.push(analyses.leaves(uri) ? "Left to other extensions: it is not Unity's, and unityShader.onlyUnityFiles is on." : "No Unity project holds this document.", `Projects (${projects.length}):`, ...projects.map((project) => `  ${project.root}`));
    return lines.join("\n");
  }
  const { project, profiles, files, service, fileId, profile } = context;
  lines.push(
    `${project.standalone ? "Folder outside a Unity project" : "Project"}${project.unopened ? ", not in the workspace" : ""}: ${project.root}`,
    `  Editor: ${project.editorVersion ?? "no version"} at ${project.editorPath ?? "no install found"}`,
    `  Packages: ${project.packages === null ? "no readable packages-lock.json" : project.packages.length}`,
    ...(project.packages ?? []).map((unityPackage) =>
      `    ${unityPackage.name} ${unityPackage.version ?? "of an unknown version"} (${unityPackage.source}${unityPackage.readOnly ? ", read-only" : ""}): ${unityPackage.path ?? "not on disk"}`),
    ...unmeasuredVersions(project).map(({ product, version, used }) => `  Not measured: ${product} ${version}; the rules of ${used} are used`),
    `  Unity package: ${profiles.connection}`,
    ...renderingLines(profiles.rendering),
    "",
    `File id: ${fileId}`,
    `Host: ${profile.host ? `${profile.host.shader}, SubShader ${profile.host.pass?.subShader ?? "auto"} pass ${profile.host.pass?.pass ?? "auto"}` : "none"}`,
    `Keywords: ${profile.keywords.length > 0 ? profile.keywords.join(" ") : "none"}`,
  );
  const read = await service.unitFiles(fileId, profile);
  const listed = <T>(title: string, items: T[], line: (item: T) => string) => ["", `${title} (${items.length}):`, ...items.map((item) => `  ${line(item)}`)];
  lines.push(
    ...listed("Injected macros", read?.injected ?? [], ([name, value]) => `${name} ${value}`),
    ...listed("Files read", read?.files ?? [], (id) => `${id}: ${files.pathOf(id) ?? "no file on disk"}`),
    ...listed("Includes not found", read?.unresolved ?? [], (literal) => literal),
    ...listed("Outline", await service.documentSymbols(fileId, profile), (row) => `${row.line}:${row.col} ${row.kind} ${row.name}`),
    ...listed("Diagnostics", (await service.fileView(fileId, profile))?.diagnostics ?? [], (d) => `${d.line}:${d.col} ${d.severity} ${d.code} ${formatMessage(d.message)}`),
  );
  return lines.join("\n");
}

const PLATFORM_SOURCES: Record<ProjectPlatform["source"], string> = {
  "setting": "unityShader.platform",
  "unity": "the graphics API the open editor draws with",
  "player-settings": "the editor's graphics API in Player settings",
  "editor-default": "the graphics API the editor picks itself",
  "preview": "previewed",
};

function renderingLines(rendering: ProjectRendering): string[] {
  const level = rendering.quality === null ? "no quality levels" : `quality level ${rendering.quality} "${rendering.qualityLevels[rendering.quality]}"`;
  const source = { project: "read from the project", preset: "URP's templates", none: "none (no URP)" }[rendering.source];
  return [
    `  Rendering environment: ${source}; ${level}, pipeline asset ${rendering.pipelineAsset ?? "none"}`,
    `  Platform: ${rendering.platform.id} (${PLATFORM_SOURCES[rendering.platform.source]})`,
    ...(rendering.unknownValues.length ? [`  Values of no known meaning, read as the default: ${rendering.unknownValues.join(", ")}`] : []),
    ...(rendering.notice ? [`  Not read: ${rendering.notice.file} (${rendering.notice.reason})`] : []),
  ];
}
