// What Unity's shader compiler said, as diagnostics of the files it is about.
// A message is about the text Unity compiled: it is shown while the file on
// disk is still that text, at the line it has in the editor since. The report
// of a variant check takes those that name a pass it checked.
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DiagnosticSeverity, type Diagnostic, type Range } from "vscode-languageserver/node";
import { isSourceFile, normalizedSource, withoutByteOrderMark, type ProjectFiles } from "./project/project-files";
import { pathKey } from "./project/path-key";
import type { CompileMessage, CompileMessages } from "./project/unity-bridge";
import type { CheckedPass } from "./indexing/variant-check";
import type { UnityVariant, UnityVariantMessage } from "./protocol";

/** The name editors show beside these diagnostics; the client counts them by it. */
const SOURCE = "unity";
/** The shaders a message names; a header's can come from many. */
const MAX_SHADERS = 3;

type Compiled = { uri: string; lines: string[]; messages: CompileMessage[] };
/** A message with its place in the text on the disk. */
export type CompiledMessage = { uri: string; range: Range; message: CompileMessage };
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
const quoted = (text: string) => /'([A-Za-z_]\w*)'/.exec(text)?.[1];

export class UnityMessages {
  private readonly platform: NodeJS.Platform;
  private readonly told: (root: string) => CompileMessages | null;
  private readonly sink: MessageSink;
  private readonly placed = new Map<string, Placed>();
  private readonly logged = new Set<string>();
  private work: Promise<void> = Promise.resolve();

  /** `told`: what Unity says of a project now, null for nothing. */
  constructor(platform: NodeJS.Platform, told: UnityMessages["told"], sink: MessageSink) {
    this.platform = platform;
    this.told = told;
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
      return told ? this.place(files, told) : new Map();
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
    return [...this.placed.get(pathKey(root, this.platform))?.values() ?? []].flatMap(({ uri, lines, messages }) =>
      messages.map((message) => ({ uri, message, range: rangeOf(lines[message.line - 1], message.line - 1, quoted(message.message)) })));
  }

  private replace(key: string, placed: () => Placed | Promise<Placed>): Promise<void> {
    this.work = this.work.then(async () => {
      const before = this.placed.get(key) ?? new Map<string, Compiled>();
      const after = await placed();
      this.placed.set(key, after);
      const uris = new Map([...before, ...after].map(([file, { uri }]) => [file, uri]));
      const differs = (file: string) => JSON.stringify(before.get(file)) !== JSON.stringify(after.get(file));
      const changed = [...uris].flatMap(([file, uri]) => (differs(file) ? [uri] : []));
      if (changed.length) this.sink.changed(changed);
    });
    return this.work;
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

// What Unity writes of a variant, with the keywords its stage tests.
const VARIANT = /^Compiling Subshader: (\d+), Pass: (.*), (\w+) program with (.*)$/;

/** The messages that name a checked pass, with the variants of it they name. A name that two passes have tells neither. */
export function messagesOfPass(pass: Pick<CheckedPass, "shader" | "id" | "name" | "groups" | "combinations">, told: readonly CompiledMessage[]): UnityVariantMessage[] {
  const { shader, id, name, groups, combinations } = pass;
  if (!id) return [];
  const unityName = (name ?? `<Unnamed Pass ${id.pass}>`).toLowerCase();
  const variantOf = (text: string): UnityVariant[] => {
    const [, subShader, passName, stage, names] = VARIANT.exec(text) ?? [];
    if (Number(subShader) !== id.subShader || passName.toLowerCase() !== unityName) return [];
    const keywords = names === "<no keywords>" ? [] : names.split(" ").sort();
    const tested = new Set(groups.filter((group) => group.stage === "all" || group.stage === stage.toLowerCase()).flatMap(({ options }) => options));
    const combination = combinations.findIndex((item) => item.keywords.filter((keyword) => tested.has(keyword)).sort().join(" ") === keywords.join(" "));
    return [{ stage, keywords, combination: combination < 0 ? null : combination }];
  };
  return told.flatMap(({ uri, range: { start }, message: { shader: compiled, file, severity, message, variants, platforms } }) => {
    const own = compiled === shader ? variants.flatMap(variantOf) : [];
    return own.length ? [{ fileId: file, uri, line: start.line, character: start.character, severity: severity === "Error" ? "error" as const : "warning" as const, message, platforms, variants: own }] : [];
  });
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
