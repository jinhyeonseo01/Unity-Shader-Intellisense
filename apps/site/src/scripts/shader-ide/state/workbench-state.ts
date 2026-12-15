export type ViewerWorkbenchPageId = "code" | "edit" | "index" | "graph" | "docs";

export type ViewerWorkbenchSurfaceMode = "code" | "index" | "graph" | "docs";

export type ViewerWorkbenchPageMode = {
  isEditPage: boolean;
  isCodeSurface: boolean;
  isIndexSurface: boolean;
  isGraphSurface: boolean;
  isDocsSurface: boolean;
  surfaceMode: ViewerWorkbenchSurfaceMode;
};

export type ViewerWorkbenchPage = {
  pageId: ViewerWorkbenchPageId;
  label: string;
  description: string;
};

export const VIEWER_WORKBENCH_PAGE_IDS: ViewerWorkbenchPageId[] = ["code", "edit", "index", "graph", "docs"];
const WORKBENCH_PAGE_ID_SET = new Set<ViewerWorkbenchPageId>(VIEWER_WORKBENCH_PAGE_IDS);

const WORKBENCH_PAGE_ALIAS_MAP: Record<string, ViewerWorkbenchPageId> = {
  code: "code",
  viewer: "code",
  "shader-viewer": "code",
  edit: "edit",
  workspace: "edit",
  workspaces: "edit",
  index: "index",
  idx: "index",
  symbols: "index",
  "symbol-index": "index",
  graph: "graph",
  "reference-graph": "graph",
  refgraph: "graph",
  docs: "docs",
  document: "docs",
  documents: "docs",
};

export type ViewerWorkbenchState = {
  openTabFileIds: string[];
  activeTabFileId: string | null;
  activePageId: ViewerWorkbenchPageId;
};

export function parseViewerWorkbenchPageId(value: unknown): ViewerWorkbenchPageId | null {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return null;
  const aliased = WORKBENCH_PAGE_ALIAS_MAP[normalized];
  if (aliased) return aliased;
  return WORKBENCH_PAGE_ID_SET.has(normalized as ViewerWorkbenchPageId)
    ? (normalized as ViewerWorkbenchPageId)
    : null;
}

export function isEditorWorkbenchPageId(
  pageId: ViewerWorkbenchPageId,
): pageId is Extract<ViewerWorkbenchPageId, "code" | "edit"> {
  return pageId === "code" || pageId === "edit";
}

export function resolveViewerWorkbenchPageMode(pageId: ViewerWorkbenchPageId): ViewerWorkbenchPageMode {
  if (pageId === "index") {
    return {
      isEditPage: false,
      isCodeSurface: false,
      isIndexSurface: true,
      isGraphSurface: false,
      isDocsSurface: false,
      surfaceMode: "index",
    };
  }
  if (pageId === "graph") {
    return {
      isEditPage: false,
      isCodeSurface: false,
      isIndexSurface: false,
      isGraphSurface: true,
      isDocsSurface: false,
      surfaceMode: "graph",
    };
  }
  if (pageId === "docs") {
    return {
      isEditPage: false,
      isCodeSurface: false,
      isIndexSurface: false,
      isGraphSurface: false,
      isDocsSurface: true,
      surfaceMode: "docs",
    };
  }
  return {
    isEditPage: pageId === "edit",
    isCodeSurface: true,
    isIndexSurface: false,
    isGraphSurface: false,
    isDocsSurface: false,
    surfaceMode: "code",
  };
}

export function createInitialWorkbenchState(): ViewerWorkbenchState {
  return {
    openTabFileIds: [],
    activeTabFileId: null,
    activePageId: "code",
  };
}
