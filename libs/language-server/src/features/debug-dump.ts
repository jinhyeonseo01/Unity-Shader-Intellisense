// The analysis state of one document as text, to attach to a bug report: the
// project and how its packages resolved, where the document is analyzed (host
// pass, keywords, the macros the pass starts with), the files it read and
// where they are on disk, the includes that found no file, its outline and its
// diagnostics. Plain English lines, like a log.
import type { UnityProject } from "../protocol";
import type { ProjectAnalyses } from "../project/project-analyses";

export async function debugDump(analyses: ProjectAnalyses, projects: UnityProject[], uri: string): Promise<string> {
  const lines = [`Document: ${uri}`, `Server: Node ${process.version}, ${process.platform} ${process.arch}`, ""];
  const context = await analyses.documentContext(uri);
  if (!context) {
    lines.push("No Unity project holds this document.", `Projects (${projects.length}):`, ...projects.map((project) => `  ${project.root}`));
    return lines.join("\n");
  }
  const { project, files, service, fileId, profile } = context;
  lines.push(
    `Project: ${project.root}`,
    `  Editor: ${project.editorVersion ?? "no version"} at ${project.editorPath ?? "no install found"}`,
    `  Packages: ${project.packages === null ? "no readable packages-lock.json" : project.packages.length}`,
    ...(project.packages ?? []).map((unityPackage) =>
      `    ${unityPackage.name} ${unityPackage.version} (${unityPackage.source}${unityPackage.readOnly ? ", read-only" : ""}): ${unityPackage.path ?? "not on disk"}`),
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
    ...listed("Diagnostics", (await service.fileView(fileId, profile))?.diagnostics ?? [], (d) => `${d.line}:${d.col} ${d.severity} ${d.code} ${d.message}`),
  );
  return lines.join("\n");
}
