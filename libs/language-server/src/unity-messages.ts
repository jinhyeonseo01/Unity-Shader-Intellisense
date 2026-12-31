// What Unity's shader compiler said, as diagnostics of the files it is about.
// A message is about the text Unity compiled: it is shown while the file on
// disk is still that text, at the line it has in the editor since.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DiagnosticSeverity, type Diagnostic, type Range } from "vscode-languageserver/node";
import { HEADER_NEEDS, NAME_NOT_DECLARED, SOURCE, UNITY_SOURCE } from "./features/diagnostic-codes";
import { isSourceFile, normalizedSource, withoutByteOrderMark, type ProjectFiles } from "./project/project-files";
import { pathKey } from "./project/path-key";
import type { ProjectAnalyses } from "./project/project-analyses";
import type { CompileMessage, CompileMessages } from "./project/unity-bridge";
import { isPassOf, programOf } from "./unity-variants";

/** The shaders a message names; a header's can come from many. */
const MAX_SHADERS = 3;

/**
 * `line`: 1-based, where it is shown. That is the message's own line, or the
 * include of the shader that brings in a header its user cannot change:
 * nothing is wrong with the header, which other shaders share.
 */
type Shown = { line: number; message: CompileMessage };
type Compiled = {
  fileId: string; uri: string; lines: string[]; messages: Shown[];
  /** The messages (`keyOf`) that the analyzer has too, of the text Unity compiled. */
  shared: Set<string>;
};
/** A message with its place in the text on the disk. */
export type CompiledMessage = { fileId: string; uri: string; range: Range; message: CompileMessage };
/** A project of which Unity can tell. */
export type CompiledProject = { root: string; files: ProjectFiles };
type Placed = Map<string, Compiled>;

export type MessageSink = {
  /** The diagnostics of these files are others now. */
  changed(uris: string[]): void;
  /** A message without a place to show it at. */
  log(line: string): void;
};

const linesOf = (text: string) => normalizedSource(text)!.split("\n");
const keyOf = ({ line, message: { file, line: own, severity, message } }: Shown) => JSON.stringify([line, file, own, severity, message]);
const quoted = (text: string) => /'([A-Za-z_]\w*)'/.exec(text)?.[1];

export class UnityMessages {
  private readonly platform: NodeJS.Platform;
  private readonly told: (root: string) => CompileMessages | null;
  private readonly lineBringing: ProjectAnalyses["lineBringing"];
  private readonly sink: MessageSink;
  private readonly placed = new Map<string, Placed>();
  private readonly logged = new Set<string>();
  private work: Promise<void> = Promise.resolve();

  /** `told`: what Unity says of a project now, null for nothing. */
  constructor(platform: NodeJS.Platform, told: UnityMessages["told"], lineBringing: UnityMessages["lineBringing"], sink: MessageSink) {
    this.platform = platform;
    this.told = told;
    this.lineBringing = lineBringing;
    this.sink = sink;
  }

  /** The projects were read: these are all there are. */
  async follow(projects: readonly CompiledProject[]): Promise<void> {
    const keys = new Set(projects.map(({ root }) => pathKey(root, this.platform)));
    await Promise.all([...projects.map((project) => this.update(project)), ...[...this.placed.keys()].filter((key) => !keys.has(key)).map((key) => this.replace(key, () => new Map()))]);
  }

  /** Unity says something else of the project. */
  update({ root, files }: CompiledProject): Promise<void> {
    return this.replace(pathKey(root, this.platform), () => {
      const told = this.told(root);
      return told ? this.place(root, files, told) : new Map();
    });
  }

  /** A file changed on disk, which can be the one a message is about. */
  async fileChanged(projects: readonly CompiledProject[], file: string): Promise<void> {
    await Promise.all(projects.map(async (project) => {
      const fileId = project.files.fileIdOf(file);
      if (fileId && this.told(project.root)?.sources.some((source) => source.file === fileId)) await this.update(project);
    }));
  }

  /** What Unity said of the text a project's files have on disk now. */
  compiled(root: string): CompiledMessage[] {
    return [...this.placed.get(pathKey(root, this.platform))?.values() ?? []].flatMap(({ fileId, uri, lines, messages }) =>
      messages.map(({ line, message }) => ({ fileId, uri, message, range: rangeOf(lines[line - 1], line - 1, quoted(message.message)) })));
  }

  private replace(key: string, placed: () => Placed | Promise<Placed>): Promise<void> {
    this.work = this.work.then(async () => {
      const before = this.placed.get(key) ?? new Map<string, Compiled>();
      const after = await placed();
      const told = (entry: Compiled | undefined) => entry && JSON.stringify([entry.lines, entry.messages]);
      const changed: string[] = [];
      for (const [file, { uri }] of new Map([...before, ...after])) {
        const known = before.get(file);
        if (told(known) !== told(after.get(file))) changed.push(uri);
        // What is known of the same messages stays known.
        else after.set(file, known!);
      }
      this.placed.set(key, after);
      if (changed.length) this.sink.changed(changed);
    });
    return this.work;
  }

  /**
   * The diagnostics of a file with those of Unity. One the analyzer has too
   * stays once, as the analyzer's, whose fixes know it, and as severe as
   * Unity found it. Once an edit took it from the analyzer's it is gone,
   * wherever the edit was: an include that declares the name is in another
   * line. What the analyzer never had stays until Unity compiles the file
   * again. `text`: the open document's, or null.
   */
  merged(uri: string, diagnostics: Diagnostic[], text: string | null): Diagnostic[] {
    if (!uri.startsWith("file:")) return diagnostics;
    const file = pathKey(fileURLToPath(uri), this.platform);
    const found = [...this.placed.values()].flatMap((placed) => placed.get(file) ?? [])[0];
    if (!found) return diagnostics;
    const now = text === null ? found.lines : linesOf(text);
    const lineNow = movedLines(found.lines, now);
    const compiled = now.length === found.lines.length && now.every((line, i) => line === found.lines[i]);
    const result = [...diagnostics];
    for (const told of groups(found.messages)) {
      const [{ line, message: { file: fileId, line: own, severity, message } }] = told;
      const brought = fileId !== found.fileId;
      const at = lineNow(line - 1);
      if (at === null) continue;
      const level = severity === "Error" ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning;
      const name = quoted(message);
      const same = !/undeclared|unrecognized/.test(message) ? [] : result.flatMap(({ source, code, range: { start, end } }, i) =>
        source !== UNITY_SOURCE && start.line === at && (brought ? code === HEADER_NEEDS : NAME_NOT_DECLARED.has(code) && now[at].slice(start.character, end.character) === name) ? [i] : []);
      // Without an open document there is no analysis of it to go by.
      if (compiled && text !== null) {
        if (same.some((i) => result[i].source === SOURCE)) found.shared.add(keyOf(told[0]));
        else found.shared.delete(keyOf(told[0]));
      }
      for (const i of same) result[i] = { ...result[i], severity: level };
      if (!same.length && !found.shared.has(keyOf(told[0]))) result.push({
        range: rangeOf(now[at], at, name), severity: level, source: UNITY_SOURCE,
        message: [message, ...(brought ? [`${fileId}(${own})`] : []), ...seenIn(told.map((each) => each.message))].join("\n"),
      });
    }
    return result;
  }

  private async place(root: string, files: ProjectFiles, { messages, sources }: CompileMessages): Promise<Placed> {
    const placed: Placed = new Map();
    const add = (fileId: string, { path, lines }: { path: string; lines: string[] }, shown: Shown) => {
      const key = pathKey(path, this.platform);
      const entry = placed.get(key) ?? { fileId, uri: pathToFileURL(path).href, lines, messages: [], shared: new Set() };
      entry.messages.push(shown);
      placed.set(key, entry);
    };
    const compiled = new Map<string, { path: string; lines: string[] } | null>();
    for (const { file, sha256 } of sources) {
      const path = isSourceFile(file) ? files.pathOf(file) : null;
      const bytes = path && await fs.readFile(path).catch(() => null);
      if (!path || !bytes) continue;
      const current = createHash("sha256").update(bytes).digest("hex") === sha256;
      compiled.set(file, current ? { path, lines: linesOf(withoutByteOrderMark(bytes.toString("utf8"))) } : null);
    }
    for (const message of messages) {
      const source = compiled.get(message.file);
      const shader = compiled.get(message.shader);
      // One of them was changed since: Unity compiles the shader again when it is used next.
      if (source === null || shader === null) continue;
      if (files.readOnly(message.file)) {
        // A warning about a file that Unity keeps is none its user can act on.
        if (message.severity !== "Error") continue;
        const includes = files.readOnly(message.shader) ? [] : await this.includesOf(root, message);
        // The Unity package is installed apart from the extension, and up to 1.2.2 it tells no hash of the shader: its text is then the one on disk.
        if (includes.length) {
          const place = shader ?? { path: files.pathOf(message.shader)!, lines: linesOf(files.readSourceSync(message.shader)!) };
          for (const shown of includes) add(message.shader, place, shown);
          continue;
        }
      }
      if (!source || message.line < 1 || message.line > source.lines.length) {
        this.log(message);
        continue;
      }
      add(message.file, source, { line: message.line, message });
    }
    return placed;
  }

  /** The includes of the shader that bring in the header the message is about, each with the variants of its passes. */
  private async includesOf(root: string, message: CompileMessage): Promise<Shown[]> {
    const { shader, file, variants } = message;
    const byPass = new Map<string, string[]>();
    for (const variant of variants.length ? variants : [""]) {
      const { subShader, passName } = programOf(variant) ?? {};
      const key = JSON.stringify([subShader, passName]);
      byPass.set(key, [...byPass.get(key) ?? [], variant]);
    }
    const lines = new Map<number, string[]>();
    for (const own of byPass.values()) {
      const program = programOf(own[0]);
      const line = await this.lineBringing(root, shader, program && ((pass) => isPassOf(program, pass, pass.passName)), program?.keywords ?? [], file);
      if (line !== null) lines.set(line, [...lines.get(line) ?? [], ...own]);
    }
    return [...lines].map(([line, own]) => ({ line, message: { ...message, variants: own.filter(Boolean) } }));
  }

  private log(message: CompileMessage): void {
    const { file, line, severity, message: text } = message;
    const entry = [`Unity ${severity.toLowerCase()}: ${file}(${line}): ${text}`, ...seenIn([message])].join("\n  ");
    if (this.logged.has(entry)) return;
    this.logged.add(entry);
    this.sink.log(entry);
  }
}

/** The messages that say the same of a line, for different shaders. */
function groups(messages: Shown[]): Shown[][] {
  const same = new Map<string, Shown[]>();
  for (const message of messages) {
    const key = keyOf(message);
    same.set(key, [...same.get(key) ?? [], message]);
  }
  return [...same.values()];
}

function seenIn(messages: CompileMessage[]): string[] {
  const lines = messages.slice(0, MAX_SHADERS).map(({ shader, variants, platforms }) =>
    [shader, variants[0], platforms.length ? `(${platforms.join(", ")})` : ""].filter(Boolean).join(" "));
  return messages.length > MAX_SHADERS ? [...lines, `… ${messages.length}`] : lines;
}

/** Where a line of `before` is in `now`; null for one that an edit touched. Both 0-based. */
function movedLines(before: string[], now: string[]): (line: number) => number | null {
  let start = 0;
  while (start < before.length && start < now.length && before[start] === now[start]) start++;
  let end = 0;
  while (end < before.length - start && end < now.length - start && before[before.length - 1 - end] === now[now.length - 1 - end]) end++;
  return (line) => (line < start ? line : line >= before.length - end ? line + now.length - before.length : null);
}

/** The name the message quotes, else the whole text of the line. */
function rangeOf(text: string, line: number, name: string | undefined): Range {
  const at = name === undefined ? -1 : text.search(new RegExp(`\\b${name}\\b`));
  const start = at >= 0 ? at : text.length - text.trimStart().length;
  return { start: { line, character: start }, end: { line, character: at >= 0 ? at + name!.length : text.trimEnd().length } };
}
