// Workspace ZIP path helpers are isolated here so import/export behavior stays
// consistent across runtime features and can be tested independently.

const LEGACY_WORKSPACE_ROOTS = new Set<string>(["workspace"]);

export function normalizeZipEntryPath(path: string): string {
  const normalized = String(path || "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) return "";
  const segments = normalized.split("/").filter((segment) => segment && segment !== "." && segment !== "..");
  return segments.join("/");
}

export function getPathExtension(path: string): string {
  const normalized = normalizeZipEntryPath(path);
  const index = normalized.lastIndexOf(".");
  if (index < 0) return "";
  return normalized.slice(index + 1).toLowerCase();
}

export function toWorkspaceImportPath(rootPath: string, entryPath: string): string | null {
  const normalized = normalizeZipEntryPath(entryPath);
  if (!normalized || normalized.endsWith("/")) return null;
  const root = String(rootPath || "Assets");
  const normalizedLower = normalized.toLowerCase();
  const rootLower = root.toLowerCase();
  if (normalizedLower === rootLower || normalizedLower.startsWith(`${rootLower}/`)) return normalized;
  for (const legacyRoot of LEGACY_WORKSPACE_ROOTS) {
    if (normalizedLower === legacyRoot || normalizedLower.startsWith(`${legacyRoot}/`)) {
      const suffix = normalized.slice(legacyRoot.length).replace(/^\/+/, "");
      return suffix ? `${root}/${suffix}` : root;
    }
  }
  return `${root}/${normalized}`;
}

export function toWorkspaceExportPath(rootPath: string, workspacePath: string): string {
  const normalized = normalizeZipEntryPath(workspacePath);
  const rootPrefix = `${String(rootPath || "Assets")}/`;
  if (normalized.toLowerCase().startsWith(rootPrefix.toLowerCase())) {
    const relative = normalized.slice(rootPrefix.length);
    return relative || "untitled.hlsl";
  }
  return normalized || "untitled.hlsl";
}
