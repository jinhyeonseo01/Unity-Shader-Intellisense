// One Unity project read from disk without an editor: its analyses, its index
// and the connection to its Unity editor. The files are the only state, so
// `refresh` reads what changed since the last question.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ProjectIndexSummary, IndexStatus, UnityProject } from "../protocol";
import { fileUri } from "../features/positions";
import { IndexWorker } from "../indexing/index-worker-client";
import { pathKey } from "../project/path-key";
import { ProjectAnalyses, type DocumentContext } from "../project/project-analyses";
import { isProjectIndexFile, type ProjectFiles } from "../project/project-files";
import { UnityBridge } from "../project/unity-bridge";
import { readUnityProject } from "../project/unity-project";
import { filesBelow } from "../project/watched-files";
import { UnityMessages } from "../unity-messages";
import type { Place } from "./types";

export type OpenOptions = {
  /** The bundled index worker. */
  worker: string;
  /** Where the index is kept. Not the folder of another program: one with another worker would replace it. */
  cacheDirectory: string;
  progress?(done: number, total: number): void;
  error?(message: string): void;
};

/** While something can only come from a file that is looked for, nothing else keeps the process. */
async function keepAlive<T>(work: Promise<T>): Promise<T> {
  const timer = setInterval(() => undefined, 1000);
  try {
    return await work;
  } finally {
    clearInterval(timer);
  }
}

export class OpenedProject {
  readonly project: UnityProject;
  readonly analyses: ProjectAnalyses<ProjectIndexSummary>;
  readonly files: ProjectFiles;
  readonly unity: UnityBridge;
  readonly messages: UnityMessages;
  private readonly options: OpenOptions;
  private indexState: { state: IndexStatus["state"]; error: string | null } = { state: "indexing", error: null };
  private building: Promise<void> | undefined;
  private stamps: Map<string, string> | undefined;
  private version = 0;

  private constructor(project: UnityProject, options: OpenOptions) {
    this.project = project;
    this.options = options;
    this.unity = new UnityBridge(process.platform, { changed: () => undefined, connected: () => undefined });
    this.messages = new UnityMessages(process.platform, (root) => this.unity.compileMessages(root), (...asked) => this.analyses.lineBringing(...asked), { changed: () => undefined, log: () => undefined });
    this.analyses = new ProjectAnalyses([project], process.platform, undefined, {
      runner: new IndexWorker(options.worker, options.cacheDirectory),
      status: ({ state, done, total, error }) => {
        this.indexState = { state, error: error ?? null };
        if (state === "indexing" && total) options.progress?.(done, total);
      },
      error: options.error,
    }, undefined, this.unity);
    this.files = this.analyses.indexScope(project.root)!.files;
  }

  static async open(root: string, options: OpenOptions): Promise<OpenedProject> {
    fs.mkdirSync(options.cacheDirectory, { recursive: true });
    const project = readUnityProject(root, { editorPath: null, platform: "auto" }, { platform: process.platform, env: process.env, home: os.homedir() });
    const opened = new OpenedProject(project, options);
    await opened.unity.follow([project]);
    await opened.messages.follow([{ root, files: opened.files }]);
    return opened;
  }

  get index(): { state: IndexStatus["state"]; error: string | null } {
    return this.indexState;
  }

  /** Builds the index or reads it from the cache. False: it is not there after `limitMs`, and goes on being built. */
  async indexed(limitMs = Infinity): Promise<boolean> {
    if (this.analyses.indexScope(this.project.root)?.signal) return true;
    this.building ??= this.analyses.projectIndex(this.project.root).then(() => undefined, (error: unknown) => {
      this.options.error?.(error instanceof Error ? error.message : String(error));
    }).finally(() => {
      this.building = undefined;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = Number.isFinite(limitMs) ? [new Promise<void>((resolve) => timer = setTimeout(resolve, limitMs))] : [];
    await Promise.race([this.building, ...late]);
    clearTimeout(timer);
    return this.analyses.indexScope(this.project.root)?.signal !== undefined;
  }

  /** Has the Unity editor do something, for as long as `limitMs`. */
  ask(operation: Parameters<UnityBridge["ask"]>[1], signal: AbortSignal): ReturnType<UnityBridge["ask"]> {
    return keepAlive(this.unity.ask(this.project.root, operation, signal));
  }

  /** The file id of a path on disk; null for one outside the project. */
  fileIdOf(file: string): string | null {
    return this.files.fileIdOf(file);
  }

  /** Where a path or an id of the project is on disk, be it there or not. */
  locate(file: string): string {
    return (/^(?:Assets|Packages)[\\/]/.test(file) ? this.files.pathOf(file.replaceAll("\\", "/")) : null) ?? path.resolve(file);
  }

  uriOf(fileId: string): string {
    return fileUri(this.files, fileId)!;
  }

  /** The analyses take a text over only with another version than the last. */
  nextVersion(): number {
    return ++this.version;
  }

  text(fileId: string): string | null {
    return this.files.readSourceSync(fileId);
  }

  place(fileId: string, line: number, column: number): Place {
    return { file: fileId, path: this.files.pathOf(fileId), line, column };
  }

  /** Does the work while the file is an open document, as the analyses need it to be. Null: it is not there. */
  async withDocument<T>(fileId: string, work: (uri: string, text: string, version: number) => Promise<T>): Promise<T | null> {
    const text = this.text(fileId);
    if (text === null) return null;
    const uri = this.uriOf(fileId);
    const version = this.nextVersion();
    this.analyses.setDocument(uri, text, version);
    try {
      return await work(uri, text, version);
    } finally {
      this.analyses.closeDocument(uri);
    }
  }

  /** The same with what the document is analyzed in. Null also for a file that is no shader source. */
  withContext<T>(fileId: string, work: (context: DocumentContext, uri: string, text: string, version: number) => Promise<T>): Promise<T | null> {
    return this.withDocument(fileId, async (uri, text, version) => {
      const context = await this.analyses.documentContext(uri);
      return context && work(context, uri, text, version);
    });
  }

  /** Takes over what changed on disk since the last call. False: the project itself did, and has to be opened again. */
  async refresh(): Promise<boolean> {
    const { root, rendering } = this.project;
    const settings = [...rendering.files, ...["ProjectSettings/ProjectVersion.txt", "Packages/manifest.json", "Packages/packages-lock.json"].map((file) => path.join(root, file))];
    const folders = [path.join(root, "Assets"), ...(this.project.packages ?? []).flatMap(({ path: folder, readOnly }) => (folder && !readOnly ? [folder] : []))];
    const sources = (await Promise.all(folders.map(filesBelow))).flat().filter(isProjectIndexFile);
    const before = this.stamps;
    const now = new Map<string, string>();
    await Promise.all([...settings, ...sources].map(async (file) => {
      const stat = await fs.promises.stat(file).catch(() => null);
      if (stat) now.set(file, `${stat.mtimeMs} ${stat.size}`);
    }));
    this.stamps = now;
    if (!before) return true;
    const changed = [...new Set([...before.keys(), ...now.keys()])].filter((file) => before.get(file) !== now.get(file));
    const ofProject = new Set(settings.map((file) => pathKey(file)));
    if (changed.some((file) => ofProject.has(pathKey(file)))) return false;
    for (const file of changed) this.analyses.fileChanged(pathToFileURL(file).href);
    await this.unity.update();
    await this.messages.update({ root, files: this.files });
    return true;
  }

  dispose(): void {
    this.unity.dispose();
    this.analyses.dispose();
  }
}
