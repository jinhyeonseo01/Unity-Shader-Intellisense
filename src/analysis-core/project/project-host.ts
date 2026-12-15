// The files of a Unity project as the engine reads them, by file id (Unity's
// logical path, preprocess/include-resolver.ts). The site's host serves its
// index and the browser workspace; the language server's will serve the
// project folder and the packages Unity resolved. Open documents are not the
// host's: the language service keeps them.

export type ProjectHost = {
  /** Text of a file; null when there is none. */
  fetchSource(fileId: string): Promise<string | null>;
  /** Whether a file exists. */
  exists(fileId: string): boolean;
};
