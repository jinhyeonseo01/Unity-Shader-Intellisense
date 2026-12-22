// What Unity's shader compiler said, as diagnostics of the files it is about.
// A message is about the text Unity compiled: it is shown while the file on
// disk is still that text, at the line it has in the editor since.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DiagnosticSeverity, type Diagnostic, type Range } from "vscode-languageserver/node";
import { isSourceFile, normalizedSource, withoutByteOrderMark, type ProjectFiles } from "./project/project-files";
import { pathKey } from "./project/path-key";
import type { CompileMessage, CompileMessages } from "./project/unity-bridge";

/** The name editors show beside these diagnostics; the client counts them by it. */
const SOURCE = "unity";
/** The shaders a message names; a header's can come from many. */
const MAX_SHADERS = 3;

type Compiled = { uri: string; lines: string[]; messages: CompileMessage[] };
type Placed = Map<string, Compiled>;

export type MessageSink = {
  /** The diagnostics of these files are others now. */
  changed(uris: string[]): void;
  /** A message without a place to show it at. */
  log(line: string): void;
};

const linesOf = (text: string) => normalizedSource(text)!.split("\n");
const quoted = (text: string) => /'([A-Za-z_]\w*)'/.exec(text)?.[1];

export class UnityMessages {
  private readonly platform: NodeJS.Platform;
  private readonly sink: MessageSink;
  private readonly placed = new Map<string, Placed>();
  private readonly logged = new Set<string>();
  private work: Promise<void> = Promise.resolve();

  constructor(platform: NodeJS.Platform, sink: MessageSink) {
    this.platform = platform;
    this.sink = sink;
  }

  /** Place a project's messages anew: Unity sent others, or a file they are about changed on disk. Null: there are none. */
  update(root: string, files: ProjectFiles | undefined, told: CompileMessages | null): Promise<void> {
    this.work = this.work.then(async () => {
      const key = pathKey(root, this.platform);
      const before = this.placed.get(key) ?? new Map<string, Compiled>();
      const after: Placed = files && told ? await this.place(files, told) : new Map();
      this.placed.set(key, after);
      const uris = new Map([...before, ...after].map(([file, { uri }]) => [file, uri]));
      const differs = (file: string) => JSON.stringify(before.get(file)) !== JSON.stringify(after.get(file));
      const changed = [...uris].flatMap(([file, uri]) => (differs(file) ? [uri] : []));
      if (changed.length) this.sink.changed(changed);
    });
    return this.work;
  }

  /** Whether a message is about the file, or was until it changed. */
  concerns({ sources }: CompileMessages, fileId: string): boolean {
    return sources.some(({ file }) => file === fileId);
  }

  /**
   * The diagnostics of a file with those of Unity. One the analyzer has too
   * stays once, as the analyzer's, whose fixes know it, and as severe as
   * Unity found it. `text`: the open document's, or null.
   */
  merged(uri: string, diagnostics: Diagnostic[], text: string | null): Diagnostic[] {
    if (!uri.startsWith("file:")) return diagnostics;
    const file = pathKey(fileURLToPath(uri), this.platform);
    const found = [...this.placed.values()].flatMap((placed) => placed.get(file) ?? [])[0];
    if (!found) return diagnostics;
    const now = text === null ? found.lines : linesOf(text);
    const lineNow = movedLines(found.lines, now);
    const result = [...diagnostics];
    for (const same of groups(found.messages)) {
      const [{ line, severity, message }] = same;
      const at = lineNow(line - 1);
      if (at === null) continue;
      const level = severity === "Error" ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning;
      const name = quoted(message);
      const known = result.findIndex(({ source, code, range, message: other }) =>
        source !== SOURCE && code === "HLSL_UNRESOLVED" && range.start.line === at && /undeclared|unrecognized/.test(message)
        && typeof other === "string" && quoted(other) === name);
      if (known >= 0) result[known] = { ...result[known], severity: level };
      else result.push({ range: rangeOf(now[at], at, name), severity: level, source: SOURCE, message: [message, ...seenIn(same)].join("\n") });
    }
    return result;
  }

  private async place(files: ProjectFiles, { messages, sources }: CompileMessages): Promise<Placed> {
    const placed: Placed = new Map();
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
      // The file was changed since: Unity compiles it again when it is used next.
      if (source === null) continue;
      // A warning about a file that Unity keeps is none its user can act on.
      if (files.readOnly(message.file) && message.severity !== "Error") continue;
      if (!source || message.line < 1 || message.line > source.lines.length) {
        this.log(message);
        continue;
      }
      const key = pathKey(source.path, this.platform);
      const entry = placed.get(key) ?? { uri: pathToFileURL(source.path).href, lines: source.lines, messages: [] };
      entry.messages.push(message);
      placed.set(key, entry);
    }
    return placed;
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
function groups(messages: CompileMessage[]): CompileMessage[][] {
  const same = new Map<string, CompileMessage[]>();
  for (const message of messages) {
    const key = JSON.stringify([message.line, message.severity, message.message]);
    same.set(key, [...same.get(key) ?? [], message]);
  }
  return [...same.values()];
}

function seenIn(messages: CompileMessage[]): string[] {
  const lines = messages.slice(0, MAX_SHADERS).map(({ shader, details, platforms }) =>
    [shader, details, platforms.length ? `(${platforms.join(", ")})` : ""].filter(Boolean).join(" "));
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
