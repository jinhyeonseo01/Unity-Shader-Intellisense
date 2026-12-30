// Error-tolerant recursive-descent HLSL parser over the preprocessed token
// stream. Expressions use precedence climbing (Pratt). Type names are tracked
// while parsing (the C "lexer hack") to tell casts and declarations from
// expressions. Recovery is panic mode: skip to `;` / `}` and continue.

import type { PPToken } from "../preprocess/preprocessor";
import { message, type Message } from "../text/message";
import { isObjectName } from "../types/objects";
import { isNumericTypeName } from "../types/type";
import type {
  Attribute, Binding, Block, CBufferDecl, Decl, Declarator, EnumDecl, Expr, FunctionDecl, Param, ParseError, Span, Stmt,
  SemanticSite, StructDecl, TranslationUnitAst, TypedefDecl, TypeRef, UsingDecl, VarDecl,
} from "./ast";

// What `unsigned` can stand before.
const SIGNED_RE = /^int(?:[1-4](?:x[1-4])?)?$/;
// The types that are neither numbers nor objects that a shader reads. Effect files have the last ones.
const OTHER_TYPES = new Set([
  "vector", "matrix", "string", "void", "texture1D", "texture2D", "texture3D", "textureCUBE", "BlendState", "DepthStencilState", "RasterizerState",
]);
/** What can be written before the type between the brackets: `RWTexture2D<unorm float4>`. */
const ELEMENT_MODIFIERS = new Set(["unorm", "snorm", "row_major", "column_major"]);
/** From which argument on the brackets of a type hold values: `vector<float, 3>`. */
const FIRST_VALUE: Partial<Record<string, number>> = { vector: 1, matrix: 1, Texture2DMS: 1, Texture2DMSArray: 1, InputPatch: 1, OutputPatch: 1, RayQuery: 0 };

const MODIFIERS = new Set([
  "in", "out", "inout", "uniform", "static", "const", "extern", "volatile", "precise", "shared", "groupshared",
  "nointerpolation", "linear", "centroid", "noperspective", "sample", "row_major", "column_major", "inline",
  "snorm", "unorm", "point", "line", "triangle", "lineadj", "triangleadj", "globallycoherent", "export",
]);

const STRUCT_WORDS = new Set(["struct", "class", "interface"]);
// Effect files' passes, which Unity's compilers read over.
const EFFECT_BLOCKS = new Set(["technique", "technique10", "technique11", "fxgroup"]);

const BINARY_PRECEDENCE: Record<string, number> = {
  "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6,
  "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10,
};
const ASSIGN_OPS = new Set(["=", "+=", "-=", "*=", "/=", "%=", "<<=", ">>=", "&=", "|=", "^="]);
// What may follow `Type name` in a variable declaration.
const DECLARATOR_FOLLOW = new Set(["=", ";", ",", "[", ":"]);
// Words that cannot name a type, a function or a member: after `a.` they start
// the next statement (the member name is still being typed). Numeric type
// names (`float3`) cannot name a member either; object type names can
// (`tex.Texture`).
const RESERVED_WORDS = new Set([
  "return", "if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "discard",
  "struct", "typedef", "cbuffer", "tbuffer", "static", "const", "uniform", "in", "out", "inout", "true", "false",
]);
// Words that neither of Unity's compilers takes as the name of a variable. Others that
// HLSL reserves name one in FXC or in DXC (`word ...` of tests/hlsl-rules.unity.json).
const NOT_NAMES = new Set([
  ...RESERVED_WORDS, "extern", "volatile", "shared", "groupshared", "nointerpolation", "linear", "centroid", "noperspective",
  "row_major", "column_major", "inline", "snorm", "unorm", "point", "line", "triangle", "lineadj", "triangleadj", "export",
  "asm", "class", "interface", "namespace", "packoffset", "register", "technique", "technique10", "technique11", "unsigned", "void",
  "auto", "catch", "const_cast", "delete", "dynamic_cast", "enum", "explicit", "friend", "goto", "mutable", "new", "operator",
  "private", "protected", "public", "reinterpret_cast", "signed", "sizeof", "static_cast", "template", "throw", "try", "typename",
  "union", "using", "virtual",
]);

function splitQualifiedName(qualified: string): { owner: string | null; name: string } {
  const at = qualified.lastIndexOf("::");
  return at < 0 ? { owner: null, name: qualified } : { owner: qualified.slice(0, at), name: qualified.slice(at + 2) };
}

// How both compilers let a number be written; `1.0.xxx` is one token. FXC alone has no `0b101` and `1ull`.
const NUMBER = /^(?:0[xX][0-9a-fA-F]+[uUlL]*|0[bB][01]+[uUlL]*|\d+[uUlL]*|(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?[fFhHlL]?|\d+[eE][+-]?\d+[fFhHlL]?)(?:\.[xyzwrgba]{1,4})?$/;

export function isBuiltinTypeName(name: string): boolean {
  return isObjectName(name) || OTHER_TYPES.has(name) || isNumericTypeName(name);
}

type ParserPrefix = {
  pos: number;
  typeNames: string[];
  decls: Decl[];
  errors: ParseError[];
  semanticSites: SemanticSite[];
  skipped: number;
  replacements: Array<[number, PPToken]>;
};

const parserPrefixes = new WeakMap<readonly PPToken[], ParserPrefix>();
const declarationPrefixes = new WeakMap<TranslationUnitAst, readonly Decl[]>();

export function takeParsedPrefix(ast: TranslationUnitAst): readonly Decl[] | undefined {
  const prefix = declarationPrefixes.get(ast);
  declarationPrefixes.delete(ast);
  return prefix;
}

export function parseHlsl(tokens: PPToken[], initialTypeNames: Iterable<string> = [], prefix?: readonly PPToken[]): TranslationUnitAst {
  const initialNames = [...initialTypeNames];
  // Only the workspace path supplies a prefix, and it uses no initial types.
  if (initialNames.length) prefix = undefined;
  const saved = prefix && parserPrefixes.get(prefix);
  let pos = saved?.pos ?? 0;
  const errors: ParseError[] = saved?.errors.slice() ?? [];
  const semanticSites = saved?.semanticSites.slice() ?? [];
  let skipped = saved?.skipped ?? 0;
  const typeNames = new Set<string>(saved?.typeNames ?? initialNames);
  const replacements: ParserPrefix["replacements"] = [];
  if (saved) for (const [i, token] of saved.replacements) tokens[i] = token;
  let furthest = -1;
  const read = (i: number): PPToken | undefined => {
    if (prefix && i > furthest) furthest = i;
    return tokens[i];
  };

  const peek = (offset = 0): PPToken | undefined => read(pos + offset);
  const at = (text: string, offset = 0) => read(pos + offset)?.text === text;
  const eof = () => read(pos) === undefined;
  const span = (first: number): Span => ({ first, last: Math.max(first, pos - 1) });
  const error = (text: Message) => {
    read(pos);
    errors.push({ token: Math.min(pos, tokens.length - 1), message: text });
  };
  const expect = (text: string): boolean => {
    if (at(text)) {
      pos += 1;
      return true;
    }
    error(message("hlsl.expected", { text }));
    return false;
  };
  /** `token` is written as the name of a declaration. */
  const checkName = (token: number) => {
    if (NOT_NAMES.has(tokens[token].text)) errors.push({ token, message: message("hlsl.reservedName", { name: tokens[token].text }) });
  };
  const isTypeName = (name: string | undefined) => !!name && (typeNames.has(name) || isBuiltinTypeName(name));

  // A line that starts a new file-scope declaration: written at column 0 (not
  // from a macro) as `[modifiers] Type name(` or `struct|cbuffer Name {`.
  // Code being typed leaves blocks, parameter lists and expressions open;
  // they end before such a line instead of swallowing the declarations below.
  const atDeclarationLine = (i = pos): boolean => {
    const t = read(i);
    if (!t || t.expansion || !t.atLineStart || t.leadingSpace) return false;
    let j = i;
    while (MODIFIERS.has(read(j)?.text ?? "")) j += 1;
    const word = read(j)?.text ?? "";
    if (STRUCT_WORDS.has(word) || word === "cbuffer" || word === "tbuffer") return read(j + 1)?.kind === "identifier" && /^[{:]$/.test(read(j + 2)?.text ?? "");
    // Not a statement: `return saturate(c);`, `else if (c)`.
    const names = (token: PPToken | undefined) => token?.kind === "identifier" && !RESERVED_WORDS.has(token.text);
    return names(read(j)) && names(read(j + 1)) && read(j + 2)?.text === "(";
  };

  // Consumes `A::B::C` (HLSL 2021 qualified names) starting at an identifier;
  // returns the joined name. `pos` ends after the last identifier.
  const readQualifiedName = (): string => {
    let name = peek()!.text;
    pos += 1;
    while (at("::") && peek(1)?.kind === "identifier") {
      name += `::${peek(1)!.text}`;
      pos += 2;
    }
    return name;
  };

  // Skip to after the next `;` (or before `}`) at nesting depth 0.
  // Skips to the end of the broken declaration or statement. With
  // `stopAtBrace` it stops before a `}` that closes the enclosing block and
  // leaves it to that block's parser: consuming it here would end the wrong
  // block and shift every later declaration into it. It also stops before a
  // declaration line (`atDeclarationLine`), at any depth: that declaration is
  // the file's, not part of the broken code being typed above it. At file
  // scope (no `stopAtBrace`) it moves on from one it starts at.
  const recover = (stopAtBrace = true) => {
    let depth = 0;
    const startPos = pos;
    let atBoundary = false;
    while (!eof()) {
      if (atDeclarationLine() && (pos > startPos || stopAtBrace)) {
        atBoundary = true;
        break;
      }
      const t = peek()!.text;
      if (t === "{" || t === "(" || t === "[") depth += 1;
      else if (t === ")" || t === "]") depth = Math.max(0, depth - 1);
      else if (t === "}") {
        if (depth === 0 && stopAtBrace) {
          atBoundary = true;
          break;
        }
        depth -= 1;
        if (depth === 0) {
          pos += 1;
          break;
        }
      } else if (t === ";" && depth === 0) {
        pos += 1;
        break;
      }
      pos += 1;
    }
    skipped += Math.max(1, pos - startPos);
    if (pos === startPos && !eof() && !atBoundary) pos += 1;
  };

  // The `)` that closes the `(` at `open`, or null when a `;`, `{` or `}`
  // (which a parameter list never holds) or the end comes first: text being
  // typed, read as before.
  const closingParen = (open: number): number | null => {
    let depth = 0;
    for (let i = open; ; i += 1) {
      const t = read(i)?.text;
      if (t === undefined) return null;
      if (t === "(") depth += 1;
      else if (t === ")") {
        depth -= 1;
        if (depth === 0) return i;
      } else if (t === ";" || t === "{" || t === "}") return null;
    }
  };

  /** Skips `{ ... }` with what it holds. */
  const skipBraces = () => {
    let depth = 0;
    do {
      if (at("{")) depth += 1;
      else if (at("}")) depth -= 1;
      pos += 1;
    } while (!eof() && depth > 0);
  };

  /** `struct S {`, `struct S : Base {`, `struct {` and `struct S;`, not `struct S s;`. */
  const atStructDefinition = (): boolean => STRUCT_WORDS.has(peek()?.text ?? "")
    && (at("{", 1) || (peek(1)?.kind === "identifier" && /^[{:;]$/.test(peek(2)?.text ?? "")));

  /** Skips `[unroll(4)]` and `[[vk::binding(0)]]`, and adds those of the first kind to `attributes`. */
  const skipAttributes = (attributes?: Attribute[]) => {
    while (at("[") && (at("[", 1) || (peek(1)?.kind === "identifier" && !isTypeName(peek(1)?.text)))) {
      const nameToken = pos + 1;
      let depth = 0;
      do {
        if (at("[")) depth += 1;
        else if (at("]")) depth -= 1;
        pos += 1;
      } while (!eof() && depth > 0);
      if (attributes && tokens[nameToken]?.kind === "identifier") attributes.push(readAttribute(nameToken));
    }
  };

  /** The attribute named at the token. What its arguments hold is no error: a compiler ignores the attributes it does not know. */
  const readAttribute = (nameToken: number): Attribute => {
    const end = pos;
    const errorsBefore = errors.length;
    const args: Expr[] = [];
    pos = nameToken + 1;
    if (at("(")) {
      do {
        pos += 1;
        if (!at(")")) args.push(parseAssignment());
      } while (at(","));
    }
    errors.length = errorsBefore;
    pos = end;
    return { name: tokens[nameToken].text, nameToken, args };
  };

  // ---- types ----
  /** Whether the brackets here belong to a type that is not known, since a name follows them: `Texure2D<float4> t`. */
  const bracketsBeforeName = (): boolean => {
    let depth = 0;
    for (let i = 0; ; i += 1) {
      const t = peek(i);
      if (t?.text === "<") depth += 1;
      else if (t?.text === ">") depth -= 1;
      else if (!t || (t.kind !== "identifier" && t.kind !== "number" && t.text !== ",")) return false;
      // `template <typename T> T f()`, which Unity's compilers do not read.
      else if (t.kind === "identifier" && peek(i + 1)?.kind === "identifier" && !ELEMENT_MODIFIERS.has(t.text)) return false;
      if (depth === 0) return peek(i + 1)?.kind === "identifier";
    }
  };

  const parseType = (): TypeRef | null => {
    const first = pos;
    const t = peek();
    if (!t || t.kind !== "identifier") return null;
    if (t.text === "unsigned" && SIGNED_RE.test(peek(1)?.text ?? "")) {
      pos += 2;
      return { kind: "TypeRef", name: `u${tokens[pos - 1].text}`, nameToken: pos - 1, templateArgs: [], first, last: pos - 1 };
    }
    if (t.text === "struct" || t.text === "class") pos += 1; // elaborated `struct X` use
    const nameTok = peek();
    if (!nameTok || nameTok.kind !== "identifier") return null;
    const nameIndex = pos;
    const typeName = readQualifiedName();
    const type: TypeRef = { kind: "TypeRef", name: typeName, nameToken: pos - 1 === nameIndex ? nameIndex : pos - 1, templateArgs: [], first, last: pos - 1 };
    if (at("<") && (isTypeName(typeName) || bracketsBeforeName())) {
      pos += 1;
      if (typeName === "RayQuery" && at(">")) error(message("hlsl.expectedRayFlags"));
      while (!eof() && !at(">")) {
        if (peek()?.kind === "number" || type.templateArgs.length >= (FIRST_VALUE[typeName] ?? Infinity)) {
          type.templateArgs.push(readUntilAngle(true, () => parseBinary(1)));
        } else {
          // `RWTexture2D<unorm float4>`: element-type modifiers inside the arguments
          const modifiers: string[] = [];
          while (ELEMENT_MODIFIERS.has(peek()?.text ?? "")) {
            modifiers.push(peek()!.text);
            pos += 1;
          }
          const arg = parseType();
          if (!arg) break;
          if (modifiers.length) arg.modifiers = modifiers;
          type.templateArgs.push(arg);
        }
        if (at(",")) pos += 1;
        else break;
      }
      if (at(">")) pos += 1;
      else if (at(">>")) {
        // `Buffer<vector<float,4>>`: split the token logically
        error(message("hlsl.closingBrackets"));
        const replacement = { ...tokens[pos], text: ">" };
        tokens[pos] = replacement;
        if (prefix && !saved && pos < prefix.length) replacements.push([pos, replacement]);
      }
      type.last = pos - 1;
    }
    return type;
  };

  // Whether a `>` ends the expression instead of comparing, as it does between the brackets of a type.
  let endsAtAngle = false;
  function readUntilAngle<Read>(ends: boolean, read: () => Read): Read {
    const outer = endsAtAngle;
    endsAtAngle = ends;
    const result = read();
    endsAtAngle = outer;
    return result;
  }

  /** `float const a`, as DXC takes it: the type, with the word after it among the modifiers. */
  const parseTypeAndConst = (modifiers: string[]): TypeRef | null => {
    const type = parseType();
    while (type && at("const")) {
      modifiers.push("const");
      pos += 1;
    }
    return type;
  };

  const startsType = (offset = 0): boolean => {
    let i = offset;
    while (MODIFIERS.has(peek(i)?.text ?? "")) i += 1;
    // `for (in` typed above `float4 frag(`: that type is the next declaration's.
    if (i > offset && atDeclarationLine(pos + i)) return false;
    const t = peek(i);
    if (!t || t.kind !== "identifier") return false;
    if (t.text === "struct" || t.text === "class" || (t.text === "unsigned" && SIGNED_RE.test(peek(i + 1)?.text ?? ""))) return true;
    if (isTypeName(t.text)) return true;
    // `N::T` (HLSL 2021): namespaces are flattened, so the last name decides.
    let last = t.text;
    while (peek(i + 1)?.text === "::" && peek(i + 2)?.kind === "identifier") {
      i += 2;
      last = peek(i)!.text;
    }
    return last !== t.text && isTypeName(last);
  };

  // ---- declarators ----
  const parseSemanticTail = (target: { semantic: string | null; bindings?: Binding[] },
    role?: SemanticSite["role"], owner?: string) => {
    while (at(":")) {
      const colon = pos;
      pos += 1;
      const t = peek();
      if (role && t?.text !== "register" && t?.text !== "packoffset") semanticSites.push({ colon, role, owner });
      if (!t) return;
      if ((t.text === "register" || t.text === "packoffset") && at("(", 1)) {
        const start = pos;
        const args = [""];
        pos += 2;
        while (!eof() && !at(")")) {
          if (at(",")) args.push("");
          else args[args.length - 1] += peek()!.text;
          pos += 1;
        }
        if (at(")")) pos += 1;
        target.bindings?.push({ kind: t.text, args, ...span(start) });
        continue;
      }
      if (t.kind === "identifier") {
        target.semantic = t.text;
        pos += 1;
      }
    }
  };

  const parseArrayDims = (): Array<Expr | null> => {
    const dims: Array<Expr | null> = [];
    while (at("[")) {
      pos += 1;
      if (at("]")) {
        dims.push(null);
        pos += 1;
        continue;
      }
      dims.push(parseExpression());
      expect("]");
    }
    return dims;
  };

  const parseDeclarator = (field = false): Declarator | null => {
    const first = pos;
    const nameTok = peek();
    if (!nameTok || nameTok.kind !== "identifier" || atDeclarationLine()) {
      error(message("hlsl.expectedName"));
      return null;
    }
    const { owner, name } = splitQualifiedName(readQualifiedName());
    checkName(pos - 1);
    const d: Declarator = { owner, name, nameToken: pos - 1, arrayDims: parseArrayDims(), semantic: null, bindings: [], init: null, first, last: first };
    parseSemanticTail(d, field ? "field" : undefined);
    if (at("<")) {
      // annotations `<...>` (legacy effect syntax): skip
      let depth = 0;
      do {
        if (at("<")) depth += 1;
        else if (at(">")) depth -= 1;
        pos += 1;
      } while (!eof() && depth > 0);
    }
    if (at("=")) {
      pos += 1;
      if (at("sampler_state") && at("{", 1)) {
        pos += 1;
        skipBraces();
      } else d.init = at("{") ? parseInitList() : parseAssignment();
    }
    d.last = pos - 1;
    return d;
  };

  const parseModifiers = (): string[] => {
    const out: string[] = [];
    while (MODIFIERS.has(peek()?.text ?? "") && peek()?.kind === "identifier") {
      // `point`/`line`/`triangle` are modifiers only before a type
      out.push(peek()!.text);
      pos += 1;
    }
    return out;
  };

  /** A struct without what follows its `}`. */
  const parseStructBody = (first: number): StructDecl => {
    const keyword = peek()!.text as StructDecl["keyword"];
    pos += 1;
    let name: string | null = null;
    let nameToken: number | null = null;
    if (peek()?.kind === "identifier" && !at("{")) {
      name = peek()!.text;
      nameToken = pos;
      checkName(pos);
      typeNames.add(name);
      pos += 1;
    }
    const bases: TypeRef[] = [];
    if (at(":")) {
      do {
        pos += 1;
        const base = parseType();
        if (base) bases.push(base);
        else error(message("hlsl.expectedName"));
      } while (at(","));
    }
    const fields: VarDecl[] = [];
    const methods: FunctionDecl[] = [];
    const nested: StructDecl[] = [];
    const body = at("{");
    if (body) {
      pos += 1;
      while (!eof() && !at("}") && !atDeclarationLine()) {
        const before = pos;
        // Fields and member functions share the top-level grammar.
        const member = parseTopLevel(true);
        if (member?.kind === "VarDecl") fields.push(member);
        else if (member?.kind === "FunctionDecl") methods.push(member);
        else if (member?.kind === "StructDecl") nested.push(member);
        if (pos === before) pos += 1;
      }
      expect("}");
    }
    return { kind: "StructDecl", keyword, name, nameToken, bases, body, fields, methods, nested, trailing: [], ...span(first) };
  };

  const parseStruct = (first: number): StructDecl => {
    const struct = parseStructBody(first);
    while (peek()?.kind === "identifier" && !atDeclarationLine()) {
      const d = parseDeclarator();
      if (d) struct.trailing.push(d);
      if (at(",")) pos += 1;
      else break;
    }
    expect(";");
    return { ...struct, ...span(first) };
  };

  // `typedef const float A, B[2];`
  const parseTypedef = (first: number): TypedefDecl | null => {
    pos += 1;
    parseModifiers();
    const type = atStructDefinition() ? parseStructBody(pos) : parseType();
    if (!type || peek()?.kind !== "identifier") {
      error(message("hlsl.malformedTypedef"));
      recover();
      return null;
    }
    const declarators = parseDeclarators();
    if (!declarators) return null;
    for (const { name } of declarators) typeNames.add(name);
    expect(";");
    return { kind: "TypedefDecl", type, declarators, ...span(first) };
  };

  // `using A = float3;`, `using namespace N;`, `using N::f;`
  const parseUsing = (first: number): TypedefDecl | UsingDecl | null => {
    pos += 1;
    if (!at("=", 1)) {
      const whole = at("namespace");
      if (whole) pos += 1;
      const imported = readQualifiedName();
      expect(";");
      return { kind: "UsingDecl", name: imported, whole, ...span(first) };
    }
    const nameToken = pos;
    const name = peek()!.text;
    pos += 2;
    const type = parseType();
    if (!type) {
      error(message("hlsl.malformedTypedef"));
      recover();
      return null;
    }
    typeNames.add(name);
    expect(";");
    const declarator: Declarator = { owner: null, name, nameToken, arrayDims: [], semantic: null, bindings: [], init: null, first: nameToken, last: nameToken };
    return { kind: "TypedefDecl", type, declarators: [declarator], ...span(first) };
  };

  // `enum E { A, B = 2 };`, also `enum class E : uint { ... };`
  const parseEnum = (first: number): EnumDecl => {
    pos += 1;
    if (at("class") || at("struct")) pos += 1;
    const decl: EnumDecl = { kind: "EnumDecl", name: null, nameToken: null, members: [], first, last: first };
    if (peek()?.kind === "identifier") {
      decl.name = peek()!.text;
      decl.nameToken = pos;
      typeNames.add(decl.name);
      pos += 1;
    }
    if (at(":")) {
      pos += 1;
      parseType();
    }
    expect("{");
    while (peek()?.kind === "identifier" && !atDeclarationLine()) {
      const nameToken = pos;
      pos += 1;
      const value = at("=") ? (pos += 1, parseTernary()) : null;
      decl.members.push({ name: tokens[nameToken].text, nameToken, value });
      if (at(",")) pos += 1;
      else break;
    }
    expect("}");
    expect(";");
    decl.last = pos - 1;
    return decl;
  };

  const parseDeclarators = (field = false): Declarator[] | null => {
    const declarators: Declarator[] = [];
    for (;;) {
      const d = parseDeclarator(field);
      if (!d) return null;
      declarators.push(d);
      if (!at(",")) return declarators;
      pos += 1;
    }
  };

  function parseVarDecl(first: number, modifiers: string[], field = false): VarDecl | null {
    const type = parseTypeAndConst(modifiers);
    if (!type) return null;
    const declarators = parseDeclarators(field);
    if (!declarators) return null;
    // `SamplerState s { Filter = MIN_MAG_MIP_LINEAR; };`
    if (at("{") && /^sampler|State$/i.test(type.name)) skipBraces();
    else if (at("{")) declarators.at(-1)!.init = parseInitList(); // `float a { 1 };`, as DXC takes it
    // Without its `;` (code being typed) the declaration still declares its
    // names; the next statement starts where it stopped.
    expect(";");
    return { kind: "VarDecl", modifiers, type, declarators, ...span(first) };
  }

  const parseParams = (owner: string): Param[] => {
    const params: Param[] = [];
    expect("(");
    if (at("void") && at(")", 1)) pos += 1;
    while (!eof() && !at(")") && !atDeclarationLine()) {
      const first = pos;
      skipAttributes();
      const modifiers = parseModifiers();
      const type = parseTypeAndConst(modifiers);
      if (!type) {
        error(message("hlsl.expectedParameterType"));
        while (!eof() && !at(",") && !at(")")) pos += 1;
      } else {
        const p: Param = { modifiers, type, name: null, nameToken: null, semantic: null, init: null, arrayDims: [], first, last: first };
        if (peek()?.kind === "identifier" && !atDeclarationLine()) {
          p.name = peek()!.text;
          p.nameToken = pos;
          checkName(pos);
          pos += 1;
        }
        p.arrayDims = parseArrayDims();
        parseSemanticTail(p, "parameter", owner);
        if (at("=")) {
          pos += 1;
          p.init = parseAssignment();
        }
        p.last = pos - 1;
        params.push(p);
      }
      if (!at(",")) break;
      pos += 1;
      if (at(")")) error(message("hlsl.expectedParameterType"));
    }
    expect(")");
    return params;
  };

  const parseCBuffer = (first: number): CBufferDecl | null => {
    const keyword = peek()!.text as "cbuffer" | "tbuffer";
    pos += 1;
    const nameTok = peek();
    if (!nameTok || nameTok.kind !== "identifier" || atDeclarationLine()) {
      error(message("hlsl.expectedName"));
      return null;
    }
    pos += 1;
    const decl: CBufferDecl = { kind: "CBufferDecl", keyword, name: nameTok.text, nameToken: pos - 1, bindings: [], members: [], first, last: first };
    parseSemanticTail({ semantic: null, bindings: decl.bindings });
    expect("{");
    while (!eof() && !at("}") && !atDeclarationLine()) {
      const before = pos;
      const modifiers = parseModifiers();
      // `struct { ... } name[N];` members (UnityInstancing.hlsl's per-draw
      // buffers under INSTANCING_ON)
      if (atStructDefinition()) {
        decl.members.push(parseStruct(pos));
        continue;
      }
      if (atFunction()) {
        const method = parseTopLevel();
        if (method?.kind === "FunctionDecl") decl.members.push(method);
        continue;
      }
      if (at("cbuffer") || at("tbuffer")) {
        const inner = parseCBuffer(pos);
        if (inner) decl.members.push(inner);
        continue;
      }
      const errorsBefore = errors.length;
      const member = parseVarDecl(pos, modifiers);
      if (member) decl.members.push(member);
      else if (errors.length > errorsBefore) recover();
      if (pos === before) pos += 1;
    }
    expect("}");
    if (at(";")) pos += 1;
    decl.last = pos - 1;
    return decl;
  };

  const atUsing = () => at("using") && peek(1)?.kind === "identifier" && (at("=", 2) || at("::", 2) || at("namespace", 1));
  /** `_Static_assert(a == b, "why");`, which declares nothing. */
  const atStaticAssert = () => at("_Static_assert") && at("(", 1);
  const parseStaticAssert = () => {
    pos += 1;
    parseArgs();
    expect(";");
  };
  /** `Type name(...)` and what a function has after it: a prototype ends there, a definition goes on. */
  const atFunction = (): "prototype" | "definition" | null => {
    if (!startsType()) return null; // `return f(float3(1, 2, 3));`
    const start = pos;
    const errorsBefore = errors.length;
    const name = parseType() && peek()?.kind === "identifier" && at("(", 1) ? pos : null;
    const close = name === null ? null : closingParen(name + 1);
    // Without parameters, or with a type at the start: not the arguments of a macro.
    const parameters = name !== null && (close === name + 2 || startsType(name + 2 - pos));
    pos = start;
    errors.length = errorsBefore;
    const after = close === null || !parameters ? undefined : read(close + 1)?.text;
    return after === ";" ? "prototype" : after === "{" ? "definition" : null;
  };
  const atEnum = () => at("enum") && (at("{", 1) || peek(1)?.kind === "identifier");

  // ---- top level ----
  const parseTopLevel = (field = false): Decl | null => {
    const first = pos;
    const attributes: Attribute[] = [];
    skipAttributes(attributes);
    const t = peek();
    if (!t) return null;
    if (t.text === ";") {
      pos += 1;
      return null;
    }
    if (atStructDefinition()) return parseStruct(first);
    if (t.text === "cbuffer" || t.text === "tbuffer") return parseCBuffer(first);
    if (t.text === "typedef") return parseTypedef(first);
    if (atUsing()) return parseUsing(first);
    if (atEnum()) return parseEnum(first);
    if (atStaticAssert()) {
      parseStaticAssert();
      return null;
    }
    if (EFFECT_BLOCKS.has(t.text) && (at("{", 1) || at("{", 2))) {
      while (!at("{")) pos += 1;
      skipBraces();
      return null;
    }
    const modifiers = parseModifiers();
    const typeStart = pos;
    const type = parseTypeAndConst([]);
    if (!type) {
      error(message("hlsl.unexpectedToken", { text: String(peek()?.text) }));
      recover(false);
      return null;
    }
    if (atDeclarationLine()) {
      // `float3` typed above `float4 frag(...)`: the type has no name yet.
      error(message("hlsl.expectedName"));
      return null;
    }
    const nameTok = peek();
    let qualifiedEnd = 0;
    while (nameTok?.kind === "identifier" && at("::", qualifiedEnd + 1) && peek(qualifiedEnd + 2)?.kind === "identifier") qualifiedEnd += 2;
    if (nameTok?.kind === "identifier" && at("(", qualifiedEnd + 1)) {
      const nameIndex = pos + qualifiedEnd;
      const qualifiedName = tokens.slice(pos, nameIndex + 1).map((t) => t.text).join("");
      const close = closingParen(nameIndex + 1);
      const holder = { semantic: null as string | null };
      if (close !== null) {
        // A function has a body or ends its prototype with `;` after its
        // parentheses (and semantic). Anything else is an unexpanded macro
        // read as `type name(...)`, in a file analyzed without the include
        // that defines it: `CBUFFER_END CBUFFER_START(X)`,
        // `real4 ADD_FUNC_SUFFIX(F)(...)`. No declaration; parsing goes on
        // after the parentheses, so a buffer's members are still read.
        pos = close + 1;
        parseSemanticTail(holder, "return", qualifiedName);
        if (!at("{") && !at(";")) {
          error(message("hlsl.expectedBody"));
          pos = close + 1;
          return null;
        }
      }
      pos = nameIndex + 1;
      const params = parseParams(qualifiedName);
      // A parameter list the parser cannot read (an unexpanded
      // `TEXTURE2D_PARAM(t, s)`) still ends at its `)`: the body is read.
      if (close !== null) pos = close + 1;
      parseSemanticTail(holder, close === null ? "return" : undefined, qualifiedName);
      let body: Block | null = null;
      if (at("{")) body = parseBlock();
      else expect(";");
      return {
        kind: "FunctionDecl", attributes, modifiers, returnType: type, ...splitQualifiedName(qualifiedName), nameToken: nameIndex,
        params, semantic: holder.semantic, body, ...span(first),
      } as FunctionDecl;
    }
    pos = typeStart;
    const decl = parseVarDecl(first, modifiers, field);
    if (!decl) recover(false);
    return decl;
  };

  // ---- statements ----
  let openSwitches = 0;
  function parseBlock(): Block {
    const first = pos;
    expect("{");
    const statements: Stmt[] = [];
    while (!eof() && !at("}") && !atDeclarationLine()) {
      const before = pos;
      const s = parseStatement();
      if (s) statements.push(s);
      if (pos === before) {
        error(message("hlsl.unexpectedToken", { text: String(peek()?.text) }));
        recover();
      }
    }
    expect("}");
    return { kind: "Block", statements, ...span(first) };
  }

  function parseStatement(): Stmt | null {
    const first = pos;
    if (atDeclarationLine()) return null;
    const attributes: Attribute[] = [];
    skipAttributes(attributes);
    const t = peek();
    if (!t) return null;
    switch (t.text) {
      case "{": return parseBlock();
      case ";": pos += 1; return { kind: "Empty", ...span(first) };
      case "if": {
        pos += 1;
        const condition = parseCondition();
        const then = parseStatement() ?? { kind: "Empty", ...span(pos) };
        let elseStmt: Stmt | null = null;
        if (at("else")) {
          pos += 1;
          elseStmt = parseStatement();
        }
        return { kind: "If", attributes, ...condition, then, else: elseStmt, ...span(first) };
      }
      case "for": {
        pos += 1;
        expect("(");
        let init: Stmt | null = null;
        if (!at(";")) init = parseDeclOrExprStatement();
        else pos += 1;
        const cond = at(";") ? null : parseExpression();
        expect(";");
        const step = at(")") ? null : parseExpression();
        expect(")");
        const body = parseStatement() ?? { kind: "Empty", ...span(pos) };
        return { kind: "For", attributes, init, cond, step, body, ...span(first) };
      }
      case "while": {
        pos += 1;
        const condition = parseCondition();
        const body = parseStatement() ?? { kind: "Empty", ...span(pos) };
        return { kind: "While", attributes, ...condition, body, ...span(first) };
      }
      case "do": {
        pos += 1;
        const body = parseStatement() ?? { kind: "Empty", ...span(pos) };
        expect("while");
        expect("(");
        const cond = parseExpression();
        expect(")");
        expect(";");
        return { kind: "DoWhile", attributes, body, cond, ...span(first) };
      }
      case "switch": {
        pos += 1;
        expect("(");
        const value = parseExpression();
        expect(")");
        openSwitches += 1;
        const body = parseStatement() ?? { kind: "Empty", ...span(pos) };
        openSwitches -= 1;
        return { kind: "Switch", attributes, value, body, ...span(first) };
      }
      case "case": {
        if (!openSwitches) error(message("hlsl.caseOutside"));
        pos += 1;
        const value = parseTernary();
        expect(":");
        return { kind: "Case", value, ...span(first) };
      }
      case "default":
        if (at(":", 1)) {
          if (!openSwitches) error(message("hlsl.caseOutside"));
          pos += 2;
          return { kind: "Case", value: null, ...span(first) };
        }
        break;
      case "return": {
        pos += 1;
        const value = at(";") ? null : parseExpression();
        expect(";");
        return { kind: "Return", value, ...span(first) };
      }
      case "break":
      case "continue":
      case "discard":
        pos += 1;
        expect(";");
        return { kind: "Jump", keyword: t.text as "break" | "continue" | "discard", ...span(first) };
    }
    return parseDeclOrExprStatement();
  }

  /** `(a > b)`, and `(float a = f())` as DXC takes it. */
  function parseCondition(): { init: Stmt | null; cond: Expr } {
    expect("(");
    const first = pos;
    const save = errors.length;
    if (startsType()) {
      const modifiers = parseModifiers();
      const type = parseTypeAndConst(modifiers);
      if (type && peek()?.kind === "identifier" && at("=", 1)) {
        const declarator = parseDeclarator()!;
        const init: Stmt = { kind: "DeclStmt", decl: { kind: "VarDecl", modifiers, type, declarators: [declarator], ...span(first) }, ...span(first) };
        expect(")");
        const { name, nameToken: token } = declarator;
        return { init, cond: { kind: "Ident", name, token, first: token, last: token } };
      }
      pos = first;
      errors.length = save;
    }
    const cond = parseExpression();
    expect(")");
    return { init: null, cond };
  }

  function parseDeclOrExprStatement(): Stmt | null {
    const first = pos;
    if (atDeclarationLine()) return null;
    if (atStaticAssert()) {
      parseStaticAssert();
      return { kind: "Empty", ...span(first) };
    }
    if (atFunction() === "prototype") {
      const decl = parseTopLevel();
      return decl?.kind === "FunctionDecl" ? { kind: "DeclStmt", decl, ...span(first) } : null;
    }
    if (atStructDefinition()) return { kind: "DeclStmt", decl: parseStruct(first), ...span(first) };
    if (atEnum()) return { kind: "DeclStmt", decl: parseEnum(first), ...span(first) };
    if (at("typedef") || atUsing()) {
      const decl = at("typedef") ? parseTypedef(first) : parseUsing(first);
      return decl ? { kind: "DeclStmt", decl, ...span(first) } : null;
    }
    // Declaration: [modifiers] Type name ...   (but `Type(` is a constructor expression)
    if (startsType()) {
      const save = pos;
      const modifiers = parseModifiers();
      const type = parseType();
      if (type && peek()?.kind === "identifier") {
        pos = save;
        parseModifiers();
        const decl = parseVarDecl(first, modifiers);
        if (decl) return { kind: "DeclStmt", decl, ...span(first) };
        recover();
        return null;
      }
      pos = save;
    }
    // `Vector3 p = 0;`: `name name` then what follows a declarator is a
    // declaration of a type the unit does not know (no expression has two
    // names in a row). Read as one, the binder reports the type once and
    // still declares `p`.
    let m = 0;
    while (MODIFIERS.has(peek(m)?.text ?? "")) m += 1;
    if (!atDeclarationLine(pos + m) && peek(m)?.kind === "identifier" && peek(m + 1)?.kind === "identifier" && DECLARATOR_FOLLOW.has(peek(m + 2)?.text ?? "")) {
      const modifiers = parseModifiers();
      const decl = parseVarDecl(first, modifiers);
      if (decl) return { kind: "DeclStmt", decl, ...span(first) };
      recover();
      return null;
    }
    const expr = parseExpression();
    if (!expect(";")) recover();
    return { kind: "ExprStmt", expr, ...span(first) };
  }

  // ---- expressions ----
  function parseExpression(): Expr {
    const first = pos;
    const firstExpr = parseAssignment();
    if (!at(",")) return firstExpr;
    const items = [firstExpr];
    while (at(",")) {
      pos += 1;
      items.push(parseAssignment());
    }
    return { kind: "Comma", items, ...span(first) };
  }

  function parseAssignment(): Expr {
    const first = pos;
    const left = parseTernary();
    const op = peek()?.text ?? "";
    if (ASSIGN_OPS.has(op) && peek()?.kind === "punct") {
      pos += 1;
      const value = at("{") ? parseInitList() : parseAssignment();
      return { kind: "Assign", op, target: left, value, ...span(first) };
    }
    return left;
  }

  function parseTernary(): Expr {
    const first = pos;
    const cond = parseBinary(1);
    if (!at("?")) return cond;
    pos += 1;
    const then = parseAssignment();
    expect(":");
    const elseExpr = parseAssignment();
    return { kind: "Ternary", cond, then, else: elseExpr, ...span(first) };
  }

  function parseBinary(minPrec: number): Expr {
    const first = pos;
    let left = parseUnary();
    for (;;) {
      const op = peek();
      const prec = op && op.kind === "punct" ? BINARY_PRECEDENCE[op.text] : undefined;
      if (prec === undefined || prec < minPrec || (endsAtAngle && (op!.text === ">" || op!.text === ">>"))) return left;
      pos += 1;
      const right = parseBinary(prec + 1);
      left = { kind: "Binary", op: op!.text, left, right, ...span(first) };
    }
  }

  function parseUnary(): Expr {
    const first = pos;
    const t = peek();
    if (!t) return { kind: "Error", ...span(first) };
    if (t.kind === "punct" && ["-", "+", "!", "~", "++", "--"].includes(t.text)) {
      pos += 1;
      const operand = parseUnary();
      return { kind: "Unary", op: t.text, operand, postfix: false, ...span(first) };
    }
    // cast: (Type) expr   — but not (Type(...)) constructor in parens
    if (t.text === "(" && startsType(1)) {
      const save = pos;
      pos += 1;
      parseModifiers();
      const type = parseType();
      const arrayDims = type ? parseArrayDims() : []; // `(float[3])0`
      if (type && at(")")) {
        pos += 1;
        const next = peek();
        if (next && !(next.kind === "punct" && [")", ";", ",", "]", "}", "?", ":", "=", "==", "!=", "<", ">", "<=", ">=", "&&", "||", "*", "/", "%", "&", "|", "^"].includes(next.text))) {
          const operand = parseUnary();
          return { kind: "Cast", type, arrayDims, operand, ...span(first) };
        }
      }
      pos = save;
    }
    return parsePostfix(parsePrimary());
  }

  function parsePrimary(): Expr {
    const first = pos;
    const t = peek();
    if (!t || atDeclarationLine()) {
      error(message(t ? "hlsl.expectedExpression" : "hlsl.unexpectedEnd"));
      return { kind: "Error", ...span(first) };
    }
    if (t.text === "new" && peek(1)?.kind === "identifier" && at("(", 2)) {
      // C# `new float3(...)`: HLSL constructs without `new`. The rest is
      // read as written without it, so its names still resolve.
      errors.push({ token: pos, message: message("hlsl.new"), code: "csharpNew" });
      pos += 1;
      return parsePrimary();
    }
    if (t.kind === "number" || t.kind === "string" || t.kind === "char") {
      if (t.kind === "number" && !NUMBER.test(t.text)) error(message("hlsl.number", { text: t.text }));
      pos += 1;
      return { kind: "Literal", text: t.text, literalKind: t.kind === "number" ? "number" : "string", ...span(first) };
    }
    if (t.text === "true" || t.text === "false") {
      pos += 1;
      return { kind: "Literal", text: t.text, literalKind: "bool", ...span(first) };
    }
    if (t.text === "(") {
      pos += 1;
      const inner = readUntilAngle(false, parseExpression);
      expect(")");
      return inner;
    }
    if (t.text === "{") {
      error(message("hlsl.expectedExpression")); // only an initializer is a list
      return parseInitList();
    }
    if (t.text === "::" && peek(1)?.kind === "identifier") {
      pos += 1; // `::name`, of the file scope
      return parsePrimary();
    }
    if (t.kind === "identifier") {
      if (isTypeName(t.text) && (at("(", 1) || at("<", 1))) {
        const type = parseType()!;
        if (at("(")) {
          const args = parseArgs();
          return { kind: "Constructor", type, args, ...span(first) };
        }
        return { kind: "Ident", name: type.name, token: type.nameToken, ...span(first) };
      }
      const name = readQualifiedName();
      return { kind: "Ident", name, token: pos - 1, ...span(first) };
    }
    error(message("hlsl.unexpectedInExpression", { text: t.text }));
    // never swallow statement/list terminators: the caller resynchronizes on them
    if (![";", "}", ")", "]", ","].includes(t.text)) pos += 1;
    return { kind: "Error", ...span(first) };
  }

  function parseArgs(): Expr[] {
    const args: Expr[] = [];
    expect("(");
    while (!eof() && !at(")")) {
      args.push(readUntilAngle(false, parseAssignment));
      if (!at(",")) break;
      pos += 1;
      if (at(")")) error(message("hlsl.expectedExpression"));
    }
    expect(")");
    return args;
  }

  /** `<S>` of `bytes.Load<S>(0)`, as DXC takes it. Null: `<` compares here. */
  const parseMethodTypes = (): TypeRef[] | null => {
    const start = pos;
    const errorsBefore = errors.length;
    pos += 1;
    const type = parseType();
    if (type && at(">") && at("(", 1)) {
      pos += 1;
      return [type];
    }
    pos = start;
    errors.length = errorsBefore;
    return null;
  };

  function parsePostfix(expr: Expr): Expr {
    const first = expr.first;
    for (;;) {
      if (at("(")) {
        const args = parseArgs();
        expr = { kind: "Call", callee: expr, args, ...span(first) };
      } else if (at(".")) {
        const dotToken = pos;
        pos += 1;
        const nameTok = peek();
        if (!nameTok || nameTok.kind !== "identifier" || RESERVED_WORDS.has(nameTok.text) || isNumericTypeName(nameTok.text)) {
          // Kept as a member with no name, so the binder still types the
          // object: completion after `a.` asks for that type.
          error(message("hlsl.expectedMember"));
          return { kind: "Member", object: expr, name: "", token: dotToken, dotToken, ...span(first) };
        }
        pos += 1;
        expr = { kind: "Member", object: expr, name: nameTok.text, token: pos - 1, dotToken, ...span(first) };
        const typeArgs = at("<") ? parseMethodTypes() : null;
        if (typeArgs) Object.assign(expr, { typeArgs, ...span(first) });
      } else if (at("[")) {
        pos += 1;
        const index = readUntilAngle(false, parseExpression);
        expect("]");
        expr = { kind: "Index", object: expr, index, ...span(first) };
      } else if (at("++") || at("--")) {
        const op = peek()!.text;
        pos += 1;
        expr = { kind: "Unary", op, operand: expr, postfix: true, ...span(first) };
      } else {
        return expr;
      }
    }
  }

  function parseInitList(): Expr {
    const first = pos;
    expect("{");
    const items: Expr[] = [];
    while (!eof() && !at("}")) {
      items.push(at("{") ? parseInitList() : parseAssignment());
      if (at(",")) pos += 1;
      else break;
    }
    expect("}");
    return { kind: "InitList", items, ...span(first) };
  }

  const decls: Decl[] = saved?.decls.slice() ?? [];
  let boundary: { pos: number; decls: number; errors: number; semanticSites: number; skipped: number;
    types: number; replacements: number } | undefined;
  // `namespace N { ... }` (HLSL 2021): declarations are flattened into the unit. `namespace` is the open one.
  const parseDeclList = (namespace?: string) => {
    while (!eof()) {
      if (namespace && at("}")) {
        pos += 1;
        return;
      }
      if (at("namespace") && peek(1)?.kind === "identifier" && at("{", 2)) {
        const name = peek(1)!.text;
        pos += 3;
        parseDeclList(namespace ? `${namespace}::${name}` : name);
      } else {
        const before = pos;
        const decl = parseTopLevel();
        if (decl) decls.push(namespace ? { ...decl, namespace } : decl);
        if (pos === before) {
          error(message("hlsl.unexpectedToken", { text: String(peek()?.text) }));
          recover(false);
        }
      }
      // Recovery and type lookahead can cross the boundary between files.
      if (!namespace && prefix && !saved && pos <= prefix.length && furthest < prefix.length)
        boundary = { pos, decls: decls.length, errors: errors.length, semanticSites: semanticSites.length,
          skipped, types: typeNames.size, replacements: replacements.length };
    }
  };
  parseDeclList();
  const ast = { decls, errors, skippedTokens: skipped, tokenCount: tokens.length, semanticSites };
  if (prefix && boundary) {
    const at = boundary;
    parserPrefixes.set(prefix, {
      pos: at.pos, typeNames: [...typeNames].slice(0, at.types), decls: decls.slice(0, at.decls),
      errors: errors.slice(0, at.errors), skipped: at.skipped, replacements: replacements.slice(0, at.replacements),
      semanticSites: semanticSites.slice(0, at.semanticSites),
    });
  }
  const checkpoint = prefix && parserPrefixes.get(prefix);
  if (checkpoint) declarationPrefixes.set(ast, checkpoint.decls);
  return ast;
}
