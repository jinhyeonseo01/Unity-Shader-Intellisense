// The project that the questions are about. A command opens one and ends; a
// server keeps the last one it was asked about, as long as it is asked.
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { OfflineProject, projectsAt } from "@clerin/shader-language-server/offline";

/** For the one who asked: the question cannot be answered as it is. */
export class UsageError extends Error {}

export type SessionOptions = {
  /** The bundled index worker. */
  worker: string;
  cacheDirectory?: string;
  /** How long an answer waits for the index: a hook holds up the one it helps. */
  indexLimitMs?: number;
  /** After this long without a question the project is let go. An open one takes about a gigabyte. */
  idleMs?: number;
  progress?(done: number, total: number): void;
  log?(message: string): void;
};

/** Its own folder: the VS Code extension keeps an index made by another worker, and each would replace the other's. */
export function defaultCache(env = process.env, platform = process.platform, home = os.homedir()): string {
  if (env.SHADERIS_CACHE) return env.SHADERIS_CACHE;
  const caches = platform === "win32" ? env.LOCALAPPDATA ?? path.join(home, "AppData", "Local")
    : platform === "darwin" ? path.join(home, "Library", "Caches") : env.XDG_CACHE_HOME ?? path.join(home, ".cache");
  return path.join(caches, "shaderis");
}

export class Session {
  readonly cacheDirectory: string;
  private readonly options: SessionOptions;
  private opened: OfflineProject | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;

  constructor(options: SessionOptions) {
    this.options = options;
    this.cacheDirectory = options.cacheDirectory ?? defaultCache();
  }

  /** The project around `at`, as its files are now. */
  async project(at: string): Promise<OfflineProject> {
    const roots = projectsAt(at);
    if (roots.length !== 1) throw new UsageError(`${path.resolve(at)} ${roots.length ? `has ${roots.length} Unity projects: ${roots.join(", ")}` : "is not in a Unity project"}. Say which with "project"`);
    const [root] = roots;
    clearTimeout(this.idle);
    if (this.opened && (this.opened.root !== root || !await this.opened.refresh())) this.close();
    if (!this.opened) {
      const { worker, progress, log } = this.options;
      mkdirSync(this.cacheDirectory, { recursive: true });
      this.opened = await OfflineProject.open(root, { worker, cacheDirectory: this.cacheDirectory, progress, error: log });
      // What changes from here on is told by the next `refresh`.
      if (this.options.idleMs) await this.opened.refresh();
    }
    if (this.options.idleMs) this.idle = setTimeout(() => this.close(), this.options.idleMs).unref();
    return this.opened;
  }

  /** The same with its index, if that is ready in time. */
  async indexed(at: string): Promise<OfflineProject> {
    const project = await this.project(at);
    await project.indexed(this.options.indexLimitMs);
    return project;
  }

  close(): void {
    clearTimeout(this.idle);
    this.opened?.dispose();
    this.opened = undefined;
  }
}
