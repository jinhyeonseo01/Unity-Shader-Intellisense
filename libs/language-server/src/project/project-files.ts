// Where a Unity project's files are on disk, by file id (Unity's logical path,
// as the engine's include-resolver.ts names them), and the host that serves
// them to the engine. Each file id root is a folder: the project's Assets/,
// each package at the folder Unity resolved (Packages/<name>), and the
// editor's built-in CGIncludes (<BUILTIN>).
import fs from "node:fs";
import path from "node:path";
import type { LanguageServiceHost } from "@clerin/shader-engine/language-service/language-service";
import { BUILTIN_INCLUDE_ROOT, fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import type { UnityProject } from "../protocol";
import { isFile } from "./files";
import { graphOfShader } from "./graph-shaders";
import { builtInIncludesFolder } from "./unity-editor";

/**
 * The shader sources Unity compiles and includes, the files the server
 * analyzes. Effect files (`.fx`) have only editor grammar support.
 */
export const SOURCE_EXTENSIONS = ["shader", "compute", "hlsl", "hlsli", "hlslinc", "cginc", "urtshader", "raytrace"];

/** Whether a path or URI names a shader source (`SOURCE_EXTENSIONS`). */
export const isSourceFile = (uriOrPath: string) => SOURCE_EXTENSIONS.includes(path.extname(uriOrPath).slice(1).toLowerCase());
export const isUnityAssetInput = (uriOrPath: string) => /\.(?:cs|mat|shader(?:sub)?graph|(?:mat|shader|shader(?:sub)?graph|hlsl|cginc)\.meta)$/i.test(uriOrPath);
export const isProjectIndexFile = (uriOrPath: string) => isSourceFile(uriOrPath) || isUnityAssetInput(uriOrPath);

export const isShaderHeader = (fileId: string) => /\.(?:hlsl|hlsli|hlslinc|cginc)$/i.test(fileId);
export const normalizedSource = (text: string | null) => text?.replace(/\r\n?/g, "\n") ?? null;

// The editor shows a file without its byte order mark; positions must agree.
export const withoutByteOrderMark = (text: string) => text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

export class ProjectFiles {
  // Deepest folder first: a root inside another root's folder answers for its files.
  private readonly roots: { id: string; folder: string; readOnly: boolean }[];
  /** The text of files that are not on disk: the shaders Unity made of graphs (`GraphShaders`). */
  readonly generated = new Map<string, string>();

  constructor(project: UnityProject, platform: NodeJS.Platform) {
    const roots = [project.standalone ? { id: project.standalone.fileRoot, folder: project.root, readOnly: false }
      : { id: "Assets", folder: path.join(project.root, "Assets"), readOnly: false }];
    for (const unityPackage of project.packages ?? []) {
      if (unityPackage.path) roots.push({ id: `Packages/${unityPackage.name}`, folder: unityPackage.path, readOnly: unityPackage.readOnly });
    }
    if (project.editorPath) roots.push({ id: BUILTIN_INCLUDE_ROOT, folder: builtInIncludesFolder(project.editorPath, platform), readOnly: true });
    this.roots = roots.sort((a, b) => b.folder.length - a.folder.length);
  }

  /** Whether Unity keeps the file and overwrites it: in a package of the cache or the editor, the editor's CGIncludes, or the shader of a graph. */
  readOnly(fileId: string): boolean {
    return graphOfShader(fileId) !== null || (this.rootOf(fileId)?.readOnly ?? false);
  }

  async writableSource(fileId: string): Promise<boolean> {
    const file = this.pathOf(fileId);
    if (!file || this.readOnly(fileId)) return false;
    try {
      const stat = await fs.promises.stat(file);
      if (!stat.isFile() || (stat.mode & 0o222) === 0) return false;
      await fs.promises.access(file, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }

  /** The disk path of a file id; null when its root is no folder of the project (a package not on disk, no editor). */
  pathOf(fileId: string): string | null {
    const root = this.rootOf(fileId);
    return root ? path.join(root.folder, ...fileId.slice(root.id.length + 1).split("/")) : null;
  }

  /** The text on disk; null when it cannot be read or is longer than `maxBytes`. */
  async readText(fileId: string, maxBytes: number): Promise<string | null> {
    const file = this.pathOf(fileId);
    try {
      return file && (await fs.promises.stat(file)).size <= maxBytes ? await fs.promises.readFile(file, "utf8") : null;
    } catch {
      return null;
    }
  }

  /** The time and size of the file on disk; null when there is none. */
  async stamp(fileId: string): Promise<string | null> {
    const file = this.pathOf(fileId);
    try {
      const stat = file && await fs.promises.stat(file);
      return stat ? `${stat.mtimeMs} ${stat.size}` : null;
    } catch {
      return null;
    }
  }

  /** The text on disk now, for a comparison that has to finish within the change that asks for it. */
  readSourceSync(fileId: string): string | null {
    const generated = this.generated.get(fileId);
    if (generated !== undefined) return generated;
    const file = this.pathOf(fileId);
    if (!file) return null;
    try {
      return withoutByteOrderMark(fs.readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  }

  async listDirectory(directory: string, strict = false) {
    if (directory === "Packages") return this.roots.filter(({ id }) => id.startsWith("Packages/"))
      .map(({ id }) => ({ name: id.slice("Packages/".length), directory: true }));
    if (/[\\:]|(?:^|\/)\.{1,2}(?:\/|$)/.test(directory)) return [];
    const folder = this.pathOf(directory);
    if (!folder) return [];
    try {
      const entries = await fs.promises.readdir(folder, { withFileTypes: true });
      return entries.filter((entry) => entry.isDirectory() || entry.isFile())
        .map((entry) => ({ name: entry.name, directory: entry.isDirectory() }));
    } catch (error) {
      if (strict && (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return [];
    }
  }

  /**
   * Shader sources under Unity's resolved roots, in logical path order. With
   * `strict` a folder that cannot be read is an error, or is added to
   * `unreadable` if that is given.
   */
  async sourceFileIds(current: () => boolean, strict = false, accepts = isSourceFile, unreadable?: string[]): Promise<string[]> {
    const pending = this.roots.map(({ id }) => id);
    const files: string[] = [];
    while (pending.length && current()) {
      const directory = pending.pop()!;
      const entries = await this.listDirectory(directory, strict).catch((error: unknown) => {
        if (!unreadable) throw error;
        unreadable.push(directory);
        return [];
      });
      for (const entry of entries) {
        const id = `${directory}/${entry.name}`;
        if (entry.directory) pending.push(id);
        else if (accepts(id)) files.push(id);
      }
    }
    return files.sort();
  }

  /** The file id of a disk path; null when no root folder holds it. */
  fileIdOf(filePath: string): string | null {
    for (const root of this.roots) {
      const relative = path.relative(root.folder, filePath);
      if (relative !== "" && !path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..") {
        return `${root.id}/${relative.split(path.sep).join("/")}`;
      }
    }
    return null;
  }

  private rootOf(fileId: string) {
    const id = fileIdRoot(fileId);
    return this.roots.find((root) => root.id === id);
  }
}

/**
 * The project's files as the engine reads them, from the disk at each call:
 * the language service keeps what it read until the server reports the file
 * changed. Without a project index there are no macro declaration sites, and
 * no package file has an index unit, so an open package file is analyzed alone.
 */
export function diskProjectHost(files: ProjectFiles): LanguageServiceHost {
  return {
    listDirectory: (directory) => files.listDirectory(directory),
    yieldAnalysis: () => new Promise((resolve) => setImmediate(resolve)),
    async fetchSource(fileId) {
      const generated = files.generated.get(fileId);
      if (generated !== undefined) return generated;
      const file = files.pathOf(fileId);
      if (!file) return null;
      try {
        return withoutByteOrderMark(await fs.promises.readFile(file, "utf8"));
      } catch {
        return null;
      }
    },
    exists(fileId) {
      const file = files.pathOf(fileId);
      return files.generated.has(fileId) || (file !== null && isFile(file));
    },
    declarations: () => null,
    packageContext: async () => null,
    ready: async () => undefined,
  };
}
