// Messages of this server beyond LSP. Only names and types: the VS Code client
// imports this module too, and must not bundle the server's code with it.

/** Request: the open documents the server holds, each with the version it last received. */
export const SERVER_STATUS_REQUEST = "unityShader/serverStatus";

export type ServerStatus = { documents: { uri: string; version: number }[] };

/** Request: what the analysis of an open document read. The e2e tests ask it; the analysis state dump will show it. */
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

/** Request: the Unity projects in the workspace folders, each once. */
export const PROJECTS_REQUEST = "unityShader/projects";

export type UnityProject = {
  /** The folder that holds Assets/, Packages/ and ProjectSettings/. */
  root: string;
  /** `m_EditorVersion` in ProjectSettings/ProjectVersion.txt, or null when it has none. */
  editorVersion: string | null;
  /** The install folder of that editor, or null when none was found. */
  editorPath: string | null;
  /** The packages of Packages/packages-lock.json, or null when there is no readable lock. */
  packages: UnityPackage[] | null;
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
