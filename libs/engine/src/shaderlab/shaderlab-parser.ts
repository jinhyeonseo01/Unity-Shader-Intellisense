// Error-tolerant recursive descent parser of ShaderLab, the block language of
// a .shader: the Shader name, Properties, SubShaders with their tags, render
// state and passes, Fallback, CustomEditor and Dependency. Program blocks
// (HLSLPROGRAM/HLSLINCLUDE/CGPROGRAM/CGINCLUDE) are kept as offset ranges; the
// pass units analyze their HLSL. Every node has its source range, and the
// tokens with the text between them give back the file, so later features can
// rewrite ShaderLab in place.

import type { SourceFile } from "../text/source-file";
import { lexShaderLab, type ShaderLabError, type ShaderLabToken } from "./shaderlab-lexer";
import { message, type Message } from "../text/message";
import { SHADERLAB_COMMANDS, shaderLabCommand, shaderLabValues, type ShaderLabContext } from "./shaderlab-tables";

export type ProgramBlock = {
  kind: "program" | "include";
  language: "hlsl" | "cg";
  start: number; // offset of the line after the opening keyword
  end: number; // offset of the line of the closing keyword
  startLine: number; // first content line
  endLine: number; // last content line
};

export type ShaderLabString = { value: string; start: number; end: number; closed: boolean };

/** A command argument; `property` is set for a `[_Name]` reference to a material property. */
export type CommandArgument = { text: string; start: number; end: number; property: string | null };

export type ShaderLabCommandNode = {
  name: string; // the table's spelling for a known command, else as written
  line: number;
  start: number;
  end: number;
  args: CommandArgument[];
  block: ShaderLabCommandNode[] | null; // `Stencil { ... }`, `SetTexture [_T] { ... }`
};

export type TagEntry = { key: string; value: string; start: number; end: number };

export type PackageRequirement = { name: string; version: string | null; start: number; end: number };

/** `[name(args)]` before a property: `text` is what the brackets hold. */
export type PropertyAttribute = { name: string; args: string | null; text: string; start: number; end: number };

export type PropertyDefault =
  | { kind: "number"; value: number }
  | { kind: "vector"; values: number[] }
  | { kind: "texture"; name: string };

export type PropertyDecl = {
  name: string;
  nameStart: number;
  nameEnd: number;
  line: number;
  displayName: string;
  type: string; // canonical (`Float`, `Range`, `2D` ...) when known, else as written
  range: [number, number] | null; // `Range(min, max)`
  default: PropertyDefault | null;
  attributes: PropertyAttribute[];
  start: number;
  end: number;
};

export type PassNode = {
  index: number; // within its SubShader; UsePass counts
  line: number; // of the `Pass` / `UsePass` keyword
  start: number;
  end: number;
  name: string | null;
  nameToken: ShaderLabString | null;
  lightMode: string | null; // the pass's `LightMode` tag
  usePass: string | null; // set for `UsePass "Shader/PASS"`
  usePassToken: ShaderLabString | null;
  tags: TagEntry[];
  lod: number | null;
  commands: ShaderLabCommandNode[];
  packageRequirements: PackageRequirement[];
  program: ProgramBlock | null;
  includes: ProgramBlock[]; // include blocks inside the pass
};

export type SubShaderNode = {
  index: number;
  line: number; // of the `SubShader` keyword
  start: number;
  end: number;
  tags: TagEntry[];
  lod: number | null;
  commands: ShaderLabCommandNode[]; // render state for all its passes, a Category's first
  packageRequirements: PackageRequirement[];
  includes: ProgramBlock[];
  passes: PassNode[];
};

export type FallbackNode = { name: string | null; start: number; end: number; nameToken: ShaderLabString | null }; // null: `Fallback Off`
export type CustomEditorNode = { className: string; pipeline: string | null; start: number; end: number };
export type DependencyNode = { name: string; shader: string; start: number; end: number; shaderToken: ShaderLabString };

export type ShaderDocument = {
  name: string | null;
  nameToken: ShaderLabString | null;
  shaderCount: number;
  properties: PropertyDecl[];
  includes: ProgramBlock[]; // Shader-level include blocks
  subShaders: SubShaderNode[];
  fallbacks: FallbackNode[]; // in source order; the last one Unity finds applies
  customEditors: CustomEditorNode[];
  dependencies: DependencyNode[];
  programBlocks: ProgramBlock[]; // all, in source order
  tokens: ShaderLabToken[];
  errors: ShaderLabError[];
  keywords: Map<number, string>;
  commandsByStart: Map<number, ShaderLabCommandNode>;
  folds: Array<{ startLine: number; endLine: number }>;
};

const PROGRAM_OPENERS = new Set(["HLSLPROGRAM", "HLSLINCLUDE", "CGPROGRAM", "CGINCLUDE"]);
/** The property types (`_Color ("Color", Color)`), as Unity spells them; it ignores their case. */
export const PROPERTY_TYPES = ["Float", "Range", "Int", "Integer", "Color", "Vector", "2D", "2DArray", "3D", "Cube", "CubeArray"];
const PROPERTY_TYPE_BY_NAME = new Map(PROPERTY_TYPES.map((t) => [t.toLowerCase(), t]));

type CategorySettings = { tags: TagEntry[]; lod: number | null; commands: ShaderLabCommandNode[] };

const documents = new WeakMap<SourceFile, ShaderDocument>();

/** Whether a file is a .shader, the only file written in ShaderLab. */
export const isShaderFile = (uriOrPath: string) => /\.shader$/i.test(uriOrPath);

/** The ShaderLab of a .shader. A file's text never changes, so its document is parsed once. */
export function parseShaderLab(file: SourceFile): ShaderDocument {
  let document = documents.get(file);
  if (!document) {
    document = new Parser(file).parse();
    documents.set(file, document);
  }
  return document;
}

const describe = (t: ShaderLabToken) => (t.kind === "eof" ? message("sl.endOfFile") : `'${t.text}'`);

class Parser {
  private pos = 0;
  private readonly tokens: ShaderLabToken[];
  private readonly doc: ShaderDocument;
  private readonly file: SourceFile;

  constructor(file: SourceFile) {
    this.file = file;
    const { tokens, errors } = lexShaderLab(file.text);
    this.tokens = tokens;
    this.doc = { name: null, nameToken: null, shaderCount: 0, properties: [], includes: [], subShaders: [], fallbacks: [], customEditors: [], dependencies: [],
      programBlocks: [], tokens, errors, keywords: new Map(), commandsByStart: new Map(), folds: [] };
  }

  parse(): ShaderDocument {
    while (this.peek().kind !== "eof") {
      const t = this.peek();
      if (this.isWord(t, "Shader")) {
        this.doc.keywords.set(t.start, "Shader");
        this.next();
        if (this.doc.shaderCount++ > 0) this.error(t, message("sl.oneShader"));
        const name = this.string(message("sl.shaderName"));
        if (name && this.doc.name === null) {
          this.doc.name = name.value;
          this.doc.nameToken = name;
        }
        this.block(t, (item) => this.shaderItem(item));
        continue;
      }
      this.error(t, message("sl.expected", { expected: "'Shader'", found: describe(t) }));
      this.skip();
    }
    this.doc.errors.sort((a, b) => a.start - b.start);
    return this.doc;
  }

  private shaderItem(t: ShaderLabToken): void {
    if (this.isProgramOpener(t)) {
      const block = this.program();
      if (block.kind === "include") this.doc.includes.push(block);
      else this.error(t, message("sl.programOutsidePass"));
      return;
    }
    switch (this.commandName("shader", t)) {
      case "Properties":
        this.next();
        this.block(t, (item) => this.property(item));
        return;
      case "SubShader":
        this.subShader(null);
        return;
      case "Category":
        this.category();
        return;
      case "Fallback": {
        this.next();
        const off = this.peek();
        if (this.isWord(off, "Off")) {
          this.next();
          this.doc.fallbacks.push({ name: null, start: t.start, end: off.end, nameToken: null });
        } else {
          const name = this.string(message("sl.fallbackName"));
          if (name) this.doc.fallbacks.push({ name: name.value, start: t.start, end: name.end, nameToken: name });
        }
        return;
      }
      case "CustomEditor": {
        this.next();
        const name = this.string(message("sl.editorName"));
        if (name) this.doc.customEditors.push({ className: name.value, pipeline: null, start: t.start, end: name.end });
        return;
      }
      case "CustomEditorForRenderPipeline": {
        this.next();
        const name = this.string(message("sl.editorName"));
        const pipeline = name && this.string(message("sl.pipelineType"));
        if (name && pipeline) this.doc.customEditors.push({ className: name.value, pipeline: pipeline.value, start: t.start, end: pipeline.end });
        return;
      }
      case "Dependency": {
        this.next();
        const name = this.string(message("sl.dependencyName"));
        const shader = name && this.expect("=") && this.string(message("sl.shaderName"));
        if (name && shader) this.doc.dependencies.push({ name: name.value, shader: shader.value, start: t.start, end: shader.end, shaderToken: shader });
        return;
      }
      default:
        if (t.kind === "word") this.command("shader", t);
    }
  }

  private category(): void {
    const keyword = this.next();
    const settings: CategorySettings = { tags: [], lod: null, commands: [] };
    this.block(keyword, (t) => {
      if (this.isProgramOpener(t)) {
        const block = this.program();
        if (block.kind === "include") this.doc.includes.push(block);
        else this.error(t, message("sl.programOutsidePass"));
        return;
      }
      switch (this.commandName("category", t)) {
        case "SubShader":
          this.subShader(settings);
          return;
        case "Tags":
          this.tags(settings.tags);
          return;
        case "LOD":
          settings.lod = this.lod() ?? settings.lod;
          return;
        default:
          if (t.kind === "word") settings.commands.push(this.command("category", t));
      }
    });
  }

  private subShader(category: CategorySettings | null): void {
    const keyword = this.next();
    const sub: SubShaderNode = {
      index: this.doc.subShaders.length,
      line: this.lineOf(keyword),
      start: keyword.start,
      end: keyword.end,
      tags: [...(category?.tags ?? [])],
      lod: category?.lod ?? null,
      commands: [...(category?.commands ?? [])],
      packageRequirements: [],
      includes: [],
      passes: [],
    };
    this.doc.subShaders.push(sub);
    sub.end = this.block(keyword, (t) => {
      // A program directly in a SubShader is a surface shader, which makes
      // its passes at import; there is no pass of it to analyze.
      if (this.isProgramOpener(t)) {
        const block = this.program();
        if (block.kind === "include") sub.includes.push(block);
        return;
      }
      switch (this.commandName("subShader", t)) {
        case "Tags":
          this.tags(sub.tags);
          return;
        case "LOD":
          sub.lod = this.lod() ?? sub.lod;
          return;
        case "PackageRequirements":
          this.packageRequirements(sub.packageRequirements);
          return;
        case "Pass":
          this.pass(sub);
          return;
        case "UsePass": {
          this.next();
          const name = this.string(message("sl.usePass"));
          sub.passes.push({
            index: sub.passes.length, line: this.lineOf(t), start: t.start, end: name?.end ?? t.end,
            name: null, nameToken: null, lightMode: null, usePass: name?.value ?? "", usePassToken: name,
            tags: [], lod: null, commands: [], packageRequirements: [], program: null, includes: [],
          });
          return;
        }
        case "GrabPass": {
          // A Built-in pipeline pass that copies the screen; it has no program.
          this.next();
          const end = this.isPunct(this.peek(), "{") ? this.skip() : t.end;
          const close = this.tokens[this.pos - 1];
          if (this.isPunct(close, "}")) this.fold(t, close);
          sub.commands.push({ name: "GrabPass", line: this.lineOf(t), start: t.start, end, args: [], block: null });
          return;
        }
        default:
          if (t.kind === "word") sub.commands.push(this.command("subShader", t));
      }
    });
  }

  private pass(sub: SubShaderNode): void {
    const keyword = this.next();
    const pass: PassNode = {
      index: sub.passes.length, line: this.lineOf(keyword), start: keyword.start, end: keyword.end,
      name: null, nameToken: null, lightMode: null, usePass: null, usePassToken: null,
      tags: [], lod: null, commands: [], packageRequirements: [], program: null, includes: [],
    };
    sub.passes.push(pass);
    pass.end = this.block(keyword, (t) => {
      if (this.isProgramOpener(t)) {
        const block = this.program();
        if (block.kind === "include") pass.includes.push(block);
        else {
          if (pass.program) this.error(t, message("sl.oneProgram"));
          pass.program = block;
        }
        return;
      }
      switch (this.commandName("pass", t)) {
        case "Name": {
          this.next();
          const name = this.string(message("sl.passName"));
          if (name) {
            pass.name = name.value;
            pass.nameToken = name;
          }
          return;
        }
        case "Tags":
          this.tags(pass.tags);
          return;
        case "LOD":
          pass.lod = this.lod() ?? pass.lod;
          return;
        case "PackageRequirements":
          this.packageRequirements(pass.packageRequirements);
          return;
        default:
          if (t.kind === "word") pass.commands.push(this.command("pass", t));
      }
    });
    pass.lightMode = pass.tags.find((tag) => tag.key === "LightMode")?.value ?? null;
  }

  // `Tags { "Key" = "Value" ... }`
  private tags(out: TagEntry[]): void {
    const keyword = this.next();
    this.block(keyword, () => {
      const key = this.tagText();
      if (!key) return;
      const value = this.expect("=") && this.tagText();
      if (value) out.push({ key: key.value, value: value.value, start: key.start, end: value.end });
      else this.skipLine();
    });
  }

  private tagText(): ShaderLabString | null {
    const t = this.peek();
    if (t.kind === "word") {
      this.next();
      return { value: t.text, start: t.start, end: t.end, closed: true };
    }
    return t.kind === "string" ? this.string("") : null;
  }

  // `PackageRequirements { "com.unity.x" "com.unity.y": "[1.0,2.0]" "unity": "2021.2" }`
  private packageRequirements(out: PackageRequirement[]): void {
    const keyword = this.next();
    this.block(keyword, (t) => {
      if (t.kind !== "string") return;
      const name = this.string("")!;
      let version: ShaderLabString | null = null;
      if (this.isPunct(this.peek(), ":")) {
        this.next();
        version = this.string(message("sl.versionRange"));
      }
      out.push({ name: name.value, version: version?.value ?? null, start: name.start, end: version?.end ?? name.end });
    });
  }

  private lod(): number | null {
    this.next();
    const t = this.peek();
    if (t.kind === "number") {
      this.next();
      return Number(t.text);
    }
    this.error(t, message("sl.expected", { expected: message("sl.lodNumber"), found: describe(t) }));
    return null;
  }

  // `[Attribute]... _Name ("Display name", Type) = default`
  private property(first: ShaderLabToken): void {
    const attributes: PropertyAttribute[] = [];
    while (this.isPunct(this.peek(), "[")) attributes.push(this.attribute());
    const nameToken = this.peek();
    if (nameToken.kind !== "word") {
      if (attributes.length > 0) this.fail(nameToken, message("sl.expected", { expected: message("sl.propertyName"), found: describe(nameToken) }));
      return;
    }
    this.next();
    const decl: PropertyDecl = {
      name: nameToken.text, nameStart: nameToken.start, nameEnd: nameToken.end, line: this.lineOf(nameToken),
      displayName: "", type: "", range: null, default: null, attributes, start: first.start, end: nameToken.end,
    };
    this.doc.properties.push(decl);
    if (!this.expect("(")) return this.skipLine();
    const display = this.string(message("sl.displayName"));
    if (!display || !this.expect(",")) return this.skipLine();
    decl.displayName = display.value;
    const type = this.peek();
    if (type.kind !== "word") return this.fail(type, message("sl.expected", { expected: message("sl.propertyType"), found: describe(type) }));
    this.next();
    const known = PROPERTY_TYPE_BY_NAME.get(type.text.toLowerCase());
    if (!known) this.error(type, message("sl.unknownPropertyType", { name: type.text }), undefined, PROPERTY_TYPES);
    decl.type = known ?? type.text;
    if (known === "Range") {
      const min = this.expect("(") ? this.signedNumber() : null;
      const max = min !== null && this.expect(",") ? this.signedNumber() : null;
      if (min === null || max === null || !this.expect(")")) return this.skipLine();
      decl.range = [min, max];
    }
    if (!this.expect(")")) return this.skipLine();
    decl.end = this.previousEnd();
    if (!this.expect("=")) return this.skipLine();
    const defaultStart = this.peek().start;
    decl.default = this.propertyDefault();
    decl.end = this.previousEnd();
    if (decl.default && known) {
      const kind = ["Color", "Vector"].includes(known) ? "vector"
        : ["2D", "2DArray", "3D", "Cube", "CubeArray"].includes(known) ? "texture" : "number";
      if (decl.default.kind !== kind || (decl.default.kind === "vector" && ![3, 4].includes(decl.default.values.length))) {
        this.doc.errors.push({ code: "SL_PROPERTY_DEFAULT", start: defaultStart, end: decl.end,
          message: message("sl.propertyDefault", { type: known }) });
      }
    }
  }

  private propertyDefault(): PropertyDefault | null {
    const t = this.peek();
    if (t.kind === "string") {
      const name = this.string("")!;
      // The `{ options }` after a texture default is optional; its old fixed-function options are not used.
      if (this.isPunct(this.peek(), "{")) this.skip();
      return { kind: "texture", name: name.value };
    }
    if (this.isPunct(t, "(")) {
      this.next();
      const values: number[] = [];
      while (true) {
        const value = this.signedNumber();
        if (value === null) {
          this.skipLine();
          return values.length > 0 ? { kind: "vector", values } : null;
        }
        values.push(value);
        if (this.isPunct(this.peek(), ",")) this.next();
        else break;
      }
      if (!this.expect(")")) this.skipLine();
      return { kind: "vector", values };
    }
    const value = this.signedNumber();
    if (value === null) {
      this.skipLine();
      return null;
    }
    return { kind: "number", value };
  }

  private attribute(): PropertyAttribute {
    const open = this.next();
    while (true) {
      const t = this.peek();
      if (this.isPunct(t, "]")) break;
      if (t.kind === "eof" || t.newlineBefore || this.isPunct(t, "}")) {
        this.error(open, message("sl.unclosed", { text: "[" }));
        const text = this.file.text.slice(open.end, this.previousEnd()).trim();
        return { ...attributeParts(text), text, start: open.start, end: this.previousEnd() };
      }
      this.next();
    }
    const close = this.next();
    const text = this.file.text.slice(open.end, close.start).trim();
    return { ...attributeParts(text), text, start: open.start, end: close.end };
  }

  // A command and its arguments: up to the end of its line (a trailing ','
  // continues it), a brace, or the next keyword of the block. An unknown
  // command is read the same way, so one mistake is one error.
  private command(context: ShaderLabContext, keyword: ShaderLabToken): ShaderLabCommandNode {
    this.next();
    const spec = shaderLabCommand(context, keyword.text);
    const node: ShaderLabCommandNode = { name: spec?.name ?? keyword.text, line: this.lineOf(keyword), start: keyword.start, end: keyword.end, args: [], block: null };
    if (spec) {
      this.doc.keywords.set(keyword.start, spec.name);
      this.doc.commandsByStart.set(keyword.start, node);
    } else this.error(keyword, message("sl.unknownCommand", { name: keyword.text }), "SL_UNKNOWN_COMMAND", SHADERLAB_COMMANDS[context].map(({ name }) => name));
    while (true) {
      const t = this.peek();
      if (t.kind === "eof" || this.isPunct(t, "{") || this.isPunct(t, "}") || this.isProgramOpener(t)) break;
      if (t.newlineBefore && this.tokens[this.pos - 1].text !== ",") break;
      if (t.kind === "word" && shaderLabCommand(context, t.text)) break;
      node.args.push(this.argument());
      node.end = this.previousEnd();
    }
    if (spec) {
      const name = spec.name.toLowerCase();
      const prefix: string[] = [];
      for (const [index, arg] of node.args.entries()) {
        const allowed = shaderLabValues(context, name, prefix);
        const target = (name === "blend" || name === "blendop") && index === 0 && /^\d+$/.test(arg.text);
        const mask = name === "colormask" && /^[RGBA]+$/i.test(arg.text);
        if (allowed.length && !arg.property && !target && !mask && arg.text !== ","
          && !allowed.some((value) => value.toLowerCase() === arg.text.toLowerCase())) {
          this.doc.errors.push({ code: "SL_BAD_VALUE", start: arg.start, end: arg.end, allowed,
            message: message("sl.badValue", { value: arg.text, command: spec.name }) });
        }
        prefix.push(arg.text);
      }
    }
    if (this.isPunct(this.peek(), "{")) {
      if (spec?.block) {
        const context = spec.block;
        const commands: ShaderLabCommandNode[] = [];
        node.end = this.block(keyword, (t) => {
          if (t.kind === "word") commands.push(this.command(context, t));
        });
        node.block = commands;
      } else {
        if (spec) this.error(this.peek(), message("sl.noBlock", { command: spec.name }));
        node.end = this.skip();
      }
    }
    return node;
  }

  private argument(): CommandArgument {
    const t = this.next();
    const after = this.peek();
    // `[_Property]`: the value of a material property.
    if (this.isPunct(t, "[") && after.kind === "word" && this.isPunct(this.tokens[this.pos + 1], "]")) {
      this.next();
      const close = this.next();
      return { text: this.file.text.slice(t.start, close.end), start: t.start, end: close.end, property: after.text };
    }
    // `-1`: a sign written against its number.
    if (this.isPunct(t, "-") && after.kind === "number" && after.start === t.end) {
      this.next();
      return { text: `-${after.text}`, start: t.start, end: after.end, property: null };
    }
    return { text: t.text, start: t.start, end: t.end, property: null };
  }

  private program(): ProgramBlock {
    const opener = this.next();
    this.doc.keywords.set(opener.start, opener.text);
    if (this.peek().kind === "program") this.next();
    const closer = this.peek();
    const closed = closer.kind === "word" && (closer.text === "ENDHLSL" || closer.text === "ENDCG");
    if (closed) {
      this.next();
      this.fold(opener, closer);
      const expected = opener.text.startsWith("CG") ? "ENDCG" : "ENDHLSL";
      if (closer.text !== expected) this.error(closer, message("sl.programEnd", { opener: opener.text, closer: expected }));
    }
    const lineCount = this.file.lineCount;
    const startLine = this.lineOf(opener) + 1;
    const closeLine = closed ? this.lineOf(closer) : lineCount + 1;
    const block: ProgramBlock = {
      kind: opener.text.endsWith("INCLUDE") ? "include" : "program",
      language: opener.text.startsWith("HLSL") ? "hlsl" : "cg",
      start: this.file.lineStartOffset(Math.min(startLine, lineCount)),
      end: this.file.lineStartOffset(Math.min(closeLine, lineCount)),
      startLine,
      endLine: closeLine - 1,
    };
    this.doc.programBlocks.push(block);
    return block;
  }

  // `{ items }`, each item read by `item`; returns the end offset. An item
  // that reads nothing is an error, and its token is skipped.
  private block(owner: ShaderLabToken, item: (t: ShaderLabToken) => void): number {
    const open = this.peek();
    if (!this.isPunct(open, "{")) {
      this.error(open, message("sl.expectedBlock", { owner: owner.text, found: describe(open) }));
      return owner.end;
    }
    this.next();
    while (true) {
      const t = this.peek();
      if (t.kind === "eof") {
        this.error(open, message("sl.unclosed", { text: "{" }));
        return t.start;
      }
      if (this.isPunct(t, "}")) {
        this.next();
        this.fold(owner, t);
        return t.end;
      }
      const before = this.pos;
      item(t);
      if (this.pos === before) {
        this.error(t, message("sl.unexpected", { found: describe(t) }));
        this.skip();
      }
    }
  }

  private string(what: Message | ""): ShaderLabString | null {
    const t = this.peek();
    if (t.kind !== "string") {
      this.error(t, message("sl.expected", { expected: what, found: describe(t) }));
      return null;
    }
    this.next();
    const closed = /^"(?:[^"\\\n]|\\.)*"$/.test(t.text);
    return { value: t.text.slice(1, closed ? -1 : undefined), start: t.start, end: t.end, closed };
  }

  private signedNumber(): number | null {
    const sign = this.peek();
    const negative = this.isPunct(sign, "-");
    if (negative || this.isPunct(sign, "+")) this.next();
    const t = this.peek();
    if (t.kind !== "number") {
      this.error(t, message("sl.expected", { expected: message("sl.number"), found: describe(t) }));
      return null;
    }
    this.next();
    return negative ? -Number(t.text) : Number(t.text);
  }

  private expect(punct: string): boolean {
    const t = this.peek();
    if (this.isPunct(t, punct)) {
      this.next();
      return true;
    }
    this.error(t, message("sl.expected", { expected: `'${punct}'`, found: describe(t) }));
    return false;
  }

  private fail(t: ShaderLabToken, text: Message): void {
    this.error(t, text);
    this.skipLine();
  }

  // Skips the rest of the line, not past a closing brace.
  private skipLine(): void {
    while (true) {
      const t = this.peek();
      if (t.kind === "eof" || t.newlineBefore || this.isPunct(t, "}")) return;
      if (this.isPunct(t, "{")) this.skip();
      else this.next();
    }
  }

  // Skips one token, or a whole `{ ... }`; returns the end offset.
  private skip(): number {
    const t = this.next();
    if (!this.isPunct(t, "{")) return t.end;
    let depth = 1;
    while (depth > 0) {
      const inner = this.peek();
      if (inner.kind === "eof") return inner.start;
      this.next();
      if (this.isPunct(inner, "{")) depth += 1;
      else if (this.isPunct(inner, "}")) depth -= 1;
      if (depth === 0) return inner.end;
    }
    return t.end;
  }

  private commandName(context: ShaderLabContext, t: ShaderLabToken): string | undefined {
    const name = t.kind === "word" ? shaderLabCommand(context, t.text)?.name : undefined;
    if (name) this.doc.keywords.set(t.start, name);
    return name;
  }

  private fold(open: ShaderLabToken, close: ShaderLabToken): void {
    const startLine = this.lineOf(open);
    const endLine = this.lineOf(close) - 1;
    if (endLine > startLine) this.doc.folds.push({ startLine, endLine });
  }

  private isProgramOpener(t: ShaderLabToken): boolean {
    return t.kind === "word" && PROGRAM_OPENERS.has(t.text);
  }

  private isWord(t: ShaderLabToken, word: string): boolean {
    return t.kind === "word" && t.text.toLowerCase() === word.toLowerCase();
  }

  private isPunct(t: ShaderLabToken | undefined, punct: string): boolean {
    return t?.kind === "punct" && t.text === punct;
  }

  private peek(): ShaderLabToken {
    return this.tokens[this.pos];
  }

  private next(): ShaderLabToken {
    const t = this.tokens[this.pos];
    if (t.kind !== "eof") this.pos += 1;
    return t;
  }

  private previousEnd(): number {
    return this.pos > 0 ? this.tokens[this.pos - 1].end : 0;
  }

  private lineOf(t: ShaderLabToken): number {
    return this.file.lineOf(t.start);
  }

  private error(t: ShaderLabToken, text: Message, code?: ShaderLabError["code"], allowed?: readonly string[]): void {
    this.doc.errors.push({ start: t.start, end: Math.max(t.end, t.start + 1), message: text, code, allowed });
  }
}

function attributeParts(text: string): { name: string; args: string | null } {
  const open = text.indexOf("(");
  if (open < 0) return { name: text, args: null };
  const close = text.lastIndexOf(")");
  return { name: text.slice(0, open).trim(), args: text.slice(open + 1, close > open ? close : undefined).trim() };
}
