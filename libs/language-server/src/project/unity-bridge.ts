// What the Unity editor that has a project open tells of it. The Unity package
// (unity-bridge/) writes its state as files into the project's Library folder,
// each whole and replaced at once. They count while the editor's process runs.
// What the server asks of the editor, and its answers, are files there too.
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { UnityPlatform } from "./unity-platforms";
import type { CompiledStage, UnityConnection, UnityProject, UnityRefusal } from "../protocol";
import { isRecord } from "./files";
import { pathKey } from "./path-key";
import { isUnityFileId, parseUnityJson, unityGuid, type UnityObject } from "./unity-yaml";

export const BRIDGE_PACKAGE = "com.clerin.shader-intellisense";
/** As in the package's BridgeFolder.cs. */
const FORMAT = 2;
const FOLDER = path.join("Library", "ShaderIntelliSense");
const FILES = ["editor", "selection", "compile-messages", "shaders", "opened"] as const;
export type BridgeFile = (typeof FILES)[number];

export type UnityEditor = { session: string; bridge: string; unity: string; process: number };

/**
 * What the editor renders with. `graphicsApi`: the number of its
 * GraphicsDeviceType. `quality`: the level it uses, by index. `assets`: the
 * settings files with changes that are not saved, with all their objects as
 * the editor has them.
 */
export type UnityEnvironment = { graphicsApi: number; quality: number; assets: { path: string; guid: string; objects: UnityObject[] }[] };

/**
 * `shader`, `file`: assets, but for a file outside the project's, which has
 * only its name. `line`: from 1, or 0 for none. `variants`: Unity's text for
 * the first variants with the message.
 */
export type CompileMessage = { shader: string; file: string; line: number; severity: "Error" | "Warning"; message: string; variants: string[]; platforms: string[] };
/** `sources`: the files the messages are about and their shaders, with the hash of the bytes that were compiled. */
export type CompileMessages = { messages: CompileMessage[]; sources: { file: string; sha256: string }[] };

/** A material selected in Unity. `shader`: its asset. `keywords`: those it has in memory; `unsaved`: its file has others. */
export type SelectedMaterial = { guid: string; fileId: string; name: string; path: string; shader: string; keywords: string[]; unsaved: boolean };

/** One stage of a pass of the shader asset, under all the keywords that are on. The places are Unity's. */
export type UnityVariantRequest = UnityPlatform & { asset: string; subShader: number; pass: number; passName: string; stage: string; keywords: string[] };
/** What the server can ask of the editor, as in the package's Requests.cs, with the fields of each. */
export type UnityOperation = { operation: "select"; guid: string; fileId: string } | { operation: "source"; asset: string }
  | { operation: "compile" | "preprocess" } & UnityVariantRequest;
/** `error`: `closed` when no editor is connected or it quit before the answer, else as `UnityRefusal`. */
export type UnityAnswer = { content: Record<string, unknown>; error: null } | { content: null; error: UnityRefusal };
type Asked = { root: string; session: string; answered: (answer: UnityAnswer) => void };

/** A file as last read. `stamp`: its time and size, null while it is not there. */
type Read = { stamp: string | null; content: unknown; missed: boolean };
type Followed = {
  root: string;
  state: UnityConnection["state"];
  files: Map<BridgeFile, Read>;
  editor: UnityEditor | null;
  /** When the editor's process was last looked for. */
  seen: number;
};

/** What the files are read from, for the tests. */
export type BridgeHost = { isRunning(process: number): boolean; startedAt(): number };
const HOST: BridgeHost = {
  isRunning(id) {
    try {
      return process.kill(id, 0);
    } catch (error) {
      // It runs, as another user.
      return (error as NodeJS.ErrnoException).code === "EPERM";
    }
  },
  startedAt: () => Date.now() - os.uptime() * 1000,
};

// Asked for rather than watched: a watched folder cannot be deleted on
// Windows, and users delete Library. Asking is a few file times.
const LIVE_MS = 100;
const IDLE_MS = 2000;
const PROCESS_MS = 1000;

function editorOf(content: unknown): UnityEditor | null {
  if (!isRecord(content)) return null;
  const { session, bridge, unity, process } = content;
  return typeof session === "string" && typeof bridge === "string" && typeof unity === "string" && typeof process === "number"
    ? { session, bridge, unity, process } : null;
}

const areStrings = (values: unknown[]): values is string[] => values.every((value) => typeof value === "string");
const recordsIn = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);

const messageList = (value: unknown): CompileMessage[] => recordsIn(value).flatMap(({ shader, file, line, severity, message, variants, platforms }) =>
  typeof shader === "string" && typeof file === "string" && typeof line === "number" && (severity === "Error" || severity === "Warning")
    && typeof message === "string" && Array.isArray(variants) && areStrings(variants) && Array.isArray(platforms) && areStrings(platforms)
    ? [{ shader, file, line, severity, message, variants, platforms }] : []);

function messagesOf(content: Record<string, unknown>): CompileMessages {
  return {
    messages: messageList(content.messages),
    sources: recordsIn(content.sources).flatMap(({ file, sha256 }) => (typeof file === "string" && typeof sha256 === "string" ? [{ file, sha256 }] : [])),
  };
}

/** The answer to `compile`. */
export type CompiledVariant = Pick<CompiledStage, "success" | "size" | "constantBuffers" | "bindings"> & { messages: CompileMessage[] };
export function compiledVariant(content: Record<string, unknown>): CompiledVariant {
  const number = (value: unknown) => (typeof value === "number" ? value : 0);
  return {
    success: content.success === true, size: number(content.size), messages: messageList(content.messages),
    constantBuffers: recordsIn(content.constantBuffers).map(({ name, size, constants }) => ({
      name: String(name), size: number(size),
      constants: recordsIn(constants).map(({ type, name: constant, offset, count }) => ({ type: String(type), name: String(constant), offset: number(offset), count: number(count) })),
    })),
    bindings: recordsIn(content.bindings).map(({ kind, name, slot, sampler, writable }) => {
      const at = (value: unknown) => (typeof value === "number" && value >= 0 ? value : null);
      return { kind: String(kind), name: String(name), slot: at(slot), sampler: at(sampler), writable: writable === true };
    }),
  };
}

function selectionOf(content: Record<string, unknown>): SelectedMaterial[] {
  return recordsIn(content.materials).flatMap(({ guid, fileId, name, path: file, shader, keywords, unsaved }) => {
    const id = unityGuid(guid);
    return id && isUnityFileId(fileId) && typeof name === "string" && typeof file === "string" && typeof shader === "string"
      && Array.isArray(keywords) && areStrings(keywords) ? [{ guid: id, fileId, name, path: file, shader, keywords, unsaved: unsaved === true }] : [];
  });
}

function environmentOf({ graphicsApi, quality, assets }: Record<string, unknown>): UnityEnvironment | null {
  if (typeof graphicsApi !== "number" || typeof quality !== "number") return null;
  return {
    graphicsApi, quality,
    assets: recordsIn(assets).flatMap(({ path: file, guid, objects }) => (typeof file !== "string" || typeof guid !== "string" ? [] : [{
      path: file, guid,
      objects: recordsIn(objects).flatMap(({ fileId, script, data }) =>
        (isUnityFileId(fileId) && typeof script === "string" && typeof data === "string" ? parseUnityJson(fileId, script, data) ?? [] : [])),
    }])),
  };
}

export class UnityBridge {
  private readonly platform: NodeJS.Platform;
  private readonly host: BridgeHost;
  private readonly changed: (projectRoot: string, files: readonly BridgeFile[]) => void;
  private readonly connected: (connection: UnityConnection) => void;
  private readonly projects = new Map<string, Followed>();
  private readonly asked = new Map<string, Asked>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private looking: Promise<void> = Promise.resolve();
  private disposed = false;

  /** `changed`: what a file says of the project now is not what it said. */
  constructor(platform: NodeJS.Platform, told: { changed: UnityBridge["changed"]; connected: UnityBridge["connected"] }, host = HOST) {
    this.platform = platform;
    this.changed = told.changed;
    this.connected = told.connected;
    this.host = host;
  }

  /** Follow these projects from now on. Their first state is read when it resolves, and told of no change. */
  async follow(projects: readonly UnityProject[]): Promise<void> {
    await this.exclusive(async () => {
      const before = new Map(this.projects);
      this.projects.clear();
      for (const { root, packages, standalone } of projects) {
        if (standalone || !packages?.some(({ name }) => name === BRIDGE_PACKAGE)) {
          this.connected({ projectRoot: root, state: "absent", opened: null });
          continue;
        }
        const key = pathKey(root, this.platform);
        const followed = before.get(key) ?? { root, state: "closed", files: new Map(), editor: null, seen: 0 };
        this.projects.set(key, followed);
        await this.look(followed);
        this.tellConnection(followed);
      }
      await this.readAnswers();
    });
    this.schedule();
  }

  /**
   * Has the editor do something. It answers once it has finished what it is
   * doing, which can be an import or a compilation of scripts: there is no
   * time limit, and `signal` takes the request back.
   */
  async ask(root: string, operation: UnityOperation, signal: AbortSignal): Promise<UnityAnswer> {
    const project = this.projects.get(pathKey(root, this.platform));
    if (!project?.editor || signal.aborted) return CLOSED;
    const { session } = project.editor;
    // The editor takes them in the order of their names.
    const id = `${Date.now()}-${randomUUID()}`;
    const answer = new Promise<UnityAnswer>((resolve) => this.asked.set(id, { root: project.root, session, answered: resolve }));
    const file = this.exchanged(project.root, "requests", id);
    try {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(`${file}.tmp`, JSON.stringify({ format: FORMAT, session, ...operation }));
      await fs.rename(`${file}.tmp`, file);
    } catch (error) {
      this.asked.delete(id);
      throw error;
    }
    const takeBack = () => {
      this.settle(id, CLOSED);
      void fs.rm(file, { force: true }).catch(() => undefined);
    };
    if (signal.aborted) takeBack();
    signal.addEventListener("abort", takeBack);
    try {
      return await answer;
    } finally {
      signal.removeEventListener("abort", takeBack);
    }
  }

  state(root: string): UnityConnection["state"] {
    return this.projects.get(pathKey(root, this.platform))?.state ?? "absent";
  }

  /** Null unless the editor is connected. */
  editor(root: string): UnityEditor | null {
    return this.projects.get(pathKey(root, this.platform))?.editor ?? null;
  }

  /** Null while no editor is connected. */
  environment(root: string): UnityEnvironment | null {
    const content = this.content(root, "editor");
    return content && environmentOf(content);
  }

  /** The materials of what is selected in Unity; null while no editor is connected or it has not told. */
  selectedMaterials(root: string): SelectedMaterial[] | null {
    const content = this.content(root, "selection");
    return content && selectionOf(content);
  }

  /** What Unity's compiler said; null while no editor is connected or it has not told. */
  compileMessages(root: string): CompileMessages | null {
    const content = this.content(root, "compile-messages");
    return content && messagesOf(content);
  }

  /** The names of Unity's own shaders and of those of Shader Graph; null while no editor is connected or it has not told. */
  shaderNames(root: string): string[] | null {
    const names = this.content(root, "shaders")?.names;
    return Array.isArray(names) && areStrings(names) ? names : null;
  }

  /** What Unity last made of each Shader Graph, as a hash; null as for the names. */
  importedGraphs(root: string): ReadonlyMap<string, string> | null {
    const graphs = this.content(root, "shaders")?.graphs;
    return Array.isArray(graphs) ? new Map(graphs.map(({ asset, hash }) => [String(asset), String(hash)])) : null;
  }

  /** Look now, without waiting for the time. */
  async update(): Promise<void> {
    await this.exclusive(async () => {
      for (const project of this.projects.values()) {
        const { state } = project;
        const changed = await this.look(project);
        if (this.disposed) return;
        if (project.state !== state || changed.includes("opened")) this.tellConnection(project);
        if (changed.length) this.changed(project.root, changed);
      }
      await this.readAnswers();
    });
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    for (const id of this.asked.keys()) this.settle(id, CLOSED);
  }

  private exchanged(root: string, folder: "requests" | "results", id: string): string {
    return path.join(root, FOLDER, folder, `${id}.json`);
  }

  private settle(id: string, answer: UnityAnswer): void {
    this.asked.get(id)?.answered(answer);
    this.asked.delete(id);
  }

  private async readAnswers(): Promise<void> {
    for (const [id, { root, session }] of this.asked) {
      const file = this.exchanged(root, "results", id);
      let content: unknown;
      try {
        content = JSON.parse(await fs.readFile(file, "utf8"));
      } catch {
        // Not there yet. An editor that quit takes the requests with it, and another one does not know them.
        if (this.editor(root)?.session !== session) this.settle(id, CLOSED);
        continue;
      }
      await fs.rm(file, { force: true }).catch(() => undefined);
      const refused = isRecord(content) && typeof content.error === "string" ? content.error : "unknown";
      this.settle(id, refused === "" ? { content: content as Record<string, unknown>, error: null } : { content: null, error: refused });
    }
  }

  private tellConnection({ root, state }: Followed): void {
    const { asset, time } = this.content(root, "opened") ?? {};
    this.connected({ projectRoot: root, state, opened: typeof asset === "string" && asset !== "" && typeof time === "number" ? { asset, time } : null });
  }

  /** A file of the session that goes on. */
  private content(root: string, name: BridgeFile): Record<string, unknown> | null {
    const project = this.projects.get(pathKey(root, this.platform));
    const content = project?.files.get(name)?.content;
    return project?.editor && isRecord(content) && content.session === project.editor.session && isCurrentFormat(content) ? content : null;
  }

  private exclusive(work: () => Promise<void>): Promise<void> {
    const next = this.looking.then(() => (this.disposed ? undefined : work()));
    this.looking = next.catch(() => undefined);
    return next;
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.disposed || !this.projects.size) return;
    const live = [...this.projects.values()].some(({ state }) => state === "connected");
    this.timer = setTimeout(() => void this.update().finally(() => this.schedule()), live ? LIVE_MS : IDLE_MS);
    this.timer.unref();
  }

  /** Read what changed in a project's files; gives those whose word is another than before. */
  private async look(project: Followed): Promise<BridgeFile[]> {
    const { editor: before } = project;
    const read = new Set<BridgeFile>();
    for (const name of FILES) if (await this.read(project, name)) read.add(name);
    const told = project.files.get("editor");
    if (read.has("editor") || Date.now() - project.seen >= PROCESS_MS) {
      project.seen = Date.now();
      const editor = isCurrentFormat(told?.content) ? editorOf(told?.content) : null;
      project.editor = editor && this.runs(editor.process, told!) ? editor : null;
      project.state = project.editor ? "connected" : isRecord(told?.content) && !isCurrentFormat(told.content) ? "update" : "closed";
    }
    const { editor } = project;
    // The other files hold for the session of the editor alone.
    if (editor?.session !== before?.session) return [...FILES];
    return editor ? [...read] : [];
  }

  // A process can have the number of one that ran before the computer started.
  private runs(id: number, { stamp }: Read): boolean {
    return stamp !== null && Number.parseFloat(stamp) >= this.host.startedAt() && this.host.isRunning(id);
  }

  /** Whether the file has another content than before. */
  private async read(project: Followed, name: BridgeFile): Promise<boolean> {
    const file = path.join(project.root, FOLDER, `${name}.json`);
    const known = project.files.get(name) ?? { stamp: null, content: null, missed: false };
    project.files.set(name, known);
    try {
      const { mtimeMs, size } = await fs.stat(file);
      const stamp = `${mtimeMs} ${size}`;
      known.missed = false;
      if (stamp === known.stamp) return false;
      known.content = JSON.parse(await fs.readFile(file, "utf8"));
      known.stamp = stamp;
      return true;
    } catch (error) {
      // A file that is being replaced can be gone, locked or half there for a
      // moment: what it said holds until the next look says the same.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || known.stamp === null) return false;
      if (!known.missed) {
        known.missed = true;
        return false;
      }
      project.files.set(name, { stamp: null, content: null, missed: false });
      return true;
    }
  }
}

const CLOSED: UnityAnswer = { content: null, error: "closed" };
const isCurrentFormat = (content: unknown) => isRecord(content) && content.format === FORMAT;
