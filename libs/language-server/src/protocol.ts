// Messages of this server beyond LSP. Only names and types: the VS Code client
// imports this module too, and must not bundle the server's code with it.

/** Request: the open documents the server holds, each with the version it last received. */
export const SERVER_STATUS_REQUEST = "unityShader/serverStatus";

export type ServerStatus = { documents: { uri: string; version: number }[] };

/** Request: what the analysis of an open document read, for the e2e tests; the analysis state dump shows it too. */
export const DOCUMENT_ANALYSIS_REQUEST = "unityShader/documentAnalysis";

export type DocumentAnalysisParams = { uri: string };

export type DocumentAnalysis = {
  /** The document's file id (Unity's logical path), or null when it is in no Unity project. */
  fileId: string | null;
  /** The file ids its analysis read, the document first. */
  files: string[];
  /** Include literals that found no file. */
  unresolved: string[];
};

/**
 * Request: the analysis state of a document as text, for a bug report. The
 * extension's command "Show Analysis State" opens it in an untitled editor.
 */
export const DEBUG_DUMP_REQUEST = "unityShader/debugDump";

export type DebugDumpParams = { uri: string };

/**
 * Client capability `experimental.unityShaderFileView`: the client draws the
 * inactive code of `FILE_VIEW_NOTIFICATION` itself. A client without it gets
 * the same code as Hint diagnostics tagged Unnecessary.
 */
export const FILE_VIEW_CAPABILITY = "unityShaderFileView";

/** Notification, server to client: the inactive code of an open document's version, after each analysis of it. */
export const FILE_VIEW_NOTIFICATION = "unityShader/fileView";

/** An LSP range, written out: the client and the server each have their own LSP types. */
export type Range = { start: { line: number; character: number }; end: { line: number; character: number } };

export type FileViewParams = {
  uri: string;
  version: number;
  /** `#if` branches the preprocessor skips, as their first and last line (0-based). */
  inactiveLines: [number, number][];
  /** Macro arguments an expansion drops, inside active lines. */
  inactiveSpans: Range[];
  /** Macro names a directive tests (`#if defined(_NORMALMAP)`) that the current keywords leave undefined. */
  disabledNames: Range[];
};

/**
 * Request: where a document is analyzed, for the extension's status bar: its
 * project, the shader and pass, the platform and the settings its keywords
 * come from. Null for a document in no Unity project.
 */
export const CONTEXT_REQUEST = "unityShader/context";

export type ContextParams = {
  uri: string;
  /** The cursor's line (0-based): in a .shader, the pass whose program holds it. */
  line: number;
};

export type ShaderContext = {
  project: {
    root: string;
    editorVersion: string | null;
    /** Whether the install folder of that editor was found. */
    editorFound: boolean;
    /** The version of the URP package as the lock records it, or null when the project has none. */
    urpVersion: string | null;
  };
  /**
   * The .shader the document is analyzed in, as a file id: the document
   * itself, the shader picked to host a header, or null for a header
   * analyzed alone.
   */
  shader: string | null;
  /** The pass of that shader, as the pass list labels it; null when it has no program pass. */
  pass: string | null;
  /** Keywords added only for cursor queries on this line. */
  cursorKeywords?: string[];
  platform: ProjectPlatform;
  rendering: {
    source: ProjectRendering["source"];
    /** The name of the quality level the editor uses, or null when the project has none. */
    quality: string | null;
    pipelineAsset: string | null;
    notice: RenderingNotice | null;
  };
};

/** Request: the Unity projects in the workspace folders, each once. */
export const PROJECTS_REQUEST = "unityShader/projects";

/** Request: inspect a fresh index of one Unity project, by absolute project root. */
export const PROJECT_INDEX_REQUEST = "unityShader/projectIndex";

export type ProjectIndexParams = { projectRoot: string };

export type ProjectIndexSummary = {
  projectRoot: string;
  fileIds: string[];
  unitCount: number;
  unreadableFiles: readonly string[];
};

/** Resolve a material and its recorded ancestry in one approved project snapshot. */
export const PROJECT_MATERIAL_REQUEST = "unityShader/projectMaterial";
export type ProjectMaterialParams = ProjectIndexParams & { guid: string; fileId?: string };
export type UnityAssetReference = { guid: string | null; fileId: string };
export type ProjectMaterial = {
  path: string;
  fileId: string;
  guid: string;
  name: string | null;
  /** `m_ValidKeywords` and `m_InvalidKeywords` as saved; null when the file does not have the list. */
  validKeywords: string[] | null;
  invalidKeywords: string[] | null;
  shader: UnityAssetReference | null;
  shaderPath: string | null;
  parent: UnityAssetReference | null;
};
/**
 * `chain`: the material, then its parents as far as they were found. Only a
 * resolved chain has `keywords`, the set the material turns on (which can be
 * empty); another status says why the set is not known.
 */
export type ProjectMaterialResult = { chain: ProjectMaterial[] } & (
  | { status: "resolved"; keywords: string[] }
  | { status: "missing" | "ambiguous" | "cycle" | "unsupported" | "incomplete" | "shaderMismatch" }
);
export const PROJECT_SHADER_MATERIALS_REQUEST = "unityShader/projectShaderMaterials";
export type ProjectShaderMaterialsParams = ProjectIndexParams & { shaderGuid: string };
export type ProjectShaderMaterials = { materials: ProjectMaterial[]; complete: boolean };

export const INDEX_STATUS_NOTIFICATION = "unityShader/indexStatus";

/** The worker reports only ongoing work. Counts include reused shader sources. */
export type IndexProgress = {
  state: "indexing" | "recovering";
  done: number;
  total: number | null;
};

/** The project owner publishes terminal states. Off also withdraws a removed root. */
export type IndexStatus = ProjectIndexParams & Omit<IndexProgress, "state"> & {
  state: IndexProgress["state"] | "off" | "ready" | "failed";
};

export const SEARCH_SCOPE_NOTIFICATION = "unityShader/searchScope";

export type SearchScope = {
  state: IndexStatus["state"] | "partial";
  checked: number;
} & ({ kind: "references"; total: number | null } | { kind: "symbols"; total: number });

export type ServerInitialization = { indexStoragePath?: string; indexStatus?: boolean; searchScope?: boolean };

export type UnityProject = {
  /** The folder that holds Assets/, Packages/ and ProjectSettings/. */
  root: string;
  /** `m_EditorVersion` in ProjectSettings/ProjectVersion.txt, or null when it has none. */
  editorVersion: string | null;
  /** The install folder of that editor, or null when none was found. */
  editorPath: string | null;
  /** The packages of Packages/packages-lock.json, or null when there is no readable lock. */
  packages: UnityPackage[] | null;
  /** The rendering environment the project sets, which its shaders are analyzed under. */
  rendering: ProjectRendering;
  /** The selected Unified Ray Tracing program. An absent setting uses compute. */
  unifiedRayTracingBackend?: "compute" | "hardware";
  /** Whether to build the project index in the background. Defaults to true. */
  indexEnabled?: boolean;
  /** Whether to propose validated includes for unresolved names. Defaults to true. */
  autoInclude?: boolean;
};

export type UnityPackage = {
  name: string;
  /** As the lock records it: a version for registry and built-in packages, else a `file:` path or a URL. */
  version: string;
  /** The lock's `source`: embedded, local, local-tarball, builtin, registry or git. */
  source: string;
  /**
   * The folder Unity compiles the package from, or null when it is not on disk:
   * for embedded and local packages the folder the lock names is missing; for
   * the others Unity has not put it in Library/PackageCache yet.
   */
  path: string | null;
  /** True for packages Unity keeps and overwrites: all but embedded and local ones. */
  readOnly: boolean;
};

export type ProjectRendering = {
  /** The quality levels of ProjectSettings/QualitySettings.asset, by name. */
  qualityLevels: string[];
  /** The level the editor uses (`m_CurrentQuality`), as an index of `qualityLevels`, or null when there is none. */
  quality: number | null;
  /** The render pipeline asset of that level as a path in the project, or null when it has none (the Built-in Render Pipeline). */
  pipelineAsset: string | null;
  /**
   * Where the environment comes from: the project's URP settings; URP's PC
   * template, in place of settings that could not be read (`notice`); or
   * nowhere, for a project that does not render with URP.
   */
  source: "project" | "preset" | "none";
  notice: RenderingNotice | null;
  platform: ProjectPlatform;
  /**
   * The analysis profile tokens of the environment: the platform
   * (`@platform:<id>`), then the keywords it turns on, `NAME`, or
   * `NAME@<pass kind>` in one kind of pass.
   */
  keywords: string[];
  /** The files read, as absolute paths: a change to one of them can change the environment. */
  files: string[];
};

/** The platform a project's shaders are analyzed for, and what chose it. */
export type ProjectPlatform = {
  /** The engine's platform id: a graphics API and a build target, such as d3d12 or metal-macos. */
  id: string;
  /**
   * setting: `unityShader.platform` names it. player-settings: the first
   * graphics API of the editor's OS in the project's Player settings, with
   * Auto Graphics API off. editor-default: the API the editor picks itself,
   * by its version and OS.
   */
  source: "setting" | "player-settings" | "editor-default";
};

/** Why a project's URP settings could not be read. */
export type RenderingNotice = {
  /**
   * binary: the file is not text-serialized (the project's Asset
   * Serialization Mode is not Force Text). missing: the file names an asset by
   * GUID that is not in Assets/ or Packages/.
   */
  reason: "binary" | "missing";
  /** The file, as a path in the project. */
  file: string;
};
