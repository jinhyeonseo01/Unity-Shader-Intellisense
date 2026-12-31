// HLSL AST. Nodes reference the preprocessed token stream by index
// (`first`..`last`, inclusive), so every node maps back to spelling and
// expansion locations through the tokens.

import type { Message } from "../text/message";
import type { Type } from "../types/type";

export type Span = { first: number; last: number };

// `templateArgs`: a type or a value, as in `vector<float, N + 1>`. `modifiers`: `unorm`, `row_major` and such of a type
// inside `<...>`. `type`: what the name stands for, set by the binder.
export type TypeRef = Span & {
  kind: "TypeRef";
  name: string; // e.g. "float4", "Texture2D", "Light"
  nameToken: number;
  templateArgs: Array<TypeRef | Expr>;
  modifiers?: string[];
  type?: Type;
};

/** `: register(t0, space1)` or `: packoffset(c0.x)`. `args`: what is written between its commas; the span is of the whole. */
export type Binding = Span & { kind: "register" | "packoffset"; args: string[] };

export type Declarator = Span & {
  owner: string | null; // `S` of `static float S::k = 1;`
  name: string;
  nameToken: number;
  arrayDims: Array<Expr | null>;
  semantic: string | null; // ": SV_POSITION", ": TEXCOORD0"
  bindings: Binding[];
  init: Expr | null;
};

export type VarDecl = Span & { kind: "VarDecl"; modifiers: string[]; type: TypeRef; declarators: Declarator[] };
// `struct`, `class` and `interface`. `nested`: the structs declared inside, whose `trailing` names are fields too.
export type StructDecl = Span & {
  kind: "StructDecl"; keyword: "struct" | "class" | "interface"; name: string | null; nameToken: number | null; bases: TypeRef[];
  body: boolean; // false: only `struct S;`
  fields: VarDecl[]; methods: FunctionDecl[]; nested: StructDecl[]; trailing: Declarator[];
};
export type CBufferDecl = Span & { kind: "CBufferDecl"; keyword: "cbuffer" | "tbuffer"; name: string; nameToken: number; bindings: Binding[]; members: Array<VarDecl | StructDecl | FunctionDecl | CBufferDecl> };
// `typedef float A, B[2];`, `typedef struct { ... } S;` and `using A = float;`.
export type TypedefDecl = Span & { kind: "TypedefDecl"; type: TypeRef | StructDecl; declarators: Declarator[] };
export type EnumDecl = Span & { kind: "EnumDecl"; name: string | null; nameToken: number | null; members: Array<{ name: string; nameToken: number; value: Expr | null }> };
// `using namespace N;`, and `using N::f;` with `whole` false.
export type UsingDecl = Span & { kind: "UsingDecl"; name: string; whole: boolean };
export type Param = Span & { modifiers: string[]; type: TypeRef; name: string | null; nameToken: number | null; semantic: string | null; init: Expr | null; arrayDims: Array<Expr | null> };
/** Whether what is written to the parameter goes back to the caller. */
export const isOutput = ({ modifiers = [] }: { modifiers?: readonly string[] }): boolean => modifiers.includes("out") || modifiers.includes("inout");
/** `[numthreads(8, 8, 1)]`. */
export type Attribute = { name: string; nameToken: number; args: Expr[] };
export type FunctionDecl = Span & {
  kind: "FunctionDecl";
  attributes: Attribute[];
  modifiers: string[];
  returnType: TypeRef;
  owner: string | null; // `S` of a method defined outside its struct: `float S::f() { ... }`
  name: string;
  nameToken: number;
  params: Param[];
  semantic: string | null;
  body: Block | null;
};
// `namespace`: `A::B` of a declaration in `namespace A { namespace B { ... } }`. The unit's list holds it like any other.
export type Decl = (VarDecl | StructDecl | CBufferDecl | TypedefDecl | EnumDecl | UsingDecl | FunctionDecl) & { namespace?: string };

/** `[unroll]` before a loop. */
type Attributed = Span & { attributes: readonly Attribute[] };
export type Block = Span & { kind: "Block"; statements: Stmt[] };
export type Stmt =
  | Block
  | (Span & { kind: "DeclStmt"; decl: VarDecl | StructDecl | TypedefDecl | EnumDecl | UsingDecl | FunctionDecl })
  | (Span & { kind: "ExprStmt"; expr: Expr })
  // `init`: `float a = f()` of `if (float a = f())`, where `cond` is the name `a`.
  | (Attributed & { kind: "If"; init: Stmt | null; cond: Expr; then: Stmt; else: Stmt | null })
  | (Attributed & { kind: "For"; init: Stmt | null; cond: Expr | null; step: Expr | null; body: Stmt })
  | (Attributed & { kind: "While"; init: Stmt | null; cond: Expr; body: Stmt })
  | (Attributed & { kind: "DoWhile"; body: Stmt; cond: Expr })
  | (Attributed & { kind: "Switch"; value: Expr; body: Stmt })
  | (Span & { kind: "Case"; value: Expr | null })
  | (Span & { kind: "Return"; value: Expr | null })
  | (Span & { kind: "Jump"; keyword: "break" | "continue" | "discard" })
  | (Span & { kind: "Empty" });

// Set by the binder: the type of the value, the whole number (0 or 1 for a bool)
// that the expression always has, and the symbol a name or a member stands for.
export type Expr = { valueType?: Type; constant?: number; symbolId?: string } & (
  | (Span & { kind: "Ident"; name: string; token: number })
  | (Span & { kind: "Literal"; text: string; literalKind: "number" | "string" | "bool" })
  | (Span & { kind: "Unary"; op: string; operand: Expr; postfix: boolean })
  | (Span & { kind: "Binary"; op: string; left: Expr; right: Expr })
  | (Span & { kind: "Assign"; op: string; target: Expr; value: Expr })
  | (Span & { kind: "Ternary"; cond: Expr; then: Expr; else: Expr })
  | (Span & { kind: "Call"; callee: Expr; args: Expr[] })
  | (Span & { kind: "Constructor"; type: TypeRef; args: Expr[] })
  // `dotToken`: the `.`; `token`: the member name, or the `.` when the name is
  // missing (`name` is then empty: code being typed, `a.` before completion).
  // `typeArgs`: `S` of `bytes.Load<S>(0)`.
  | (Span & { kind: "Member"; object: Expr; name: string; token: number; dotToken: number; typeArgs?: TypeRef[] })
  | (Span & { kind: "Index"; object: Expr; index: Expr })
  | (Span & { kind: "Cast"; type: TypeRef; arrayDims: Array<Expr | null>; operand: Expr })
  | (Span & { kind: "InitList"; items: Expr[] })
  | (Span & { kind: "Comma"; items: Expr[] })
  | (Span & { kind: "Error" }));

// `code`: set for an error that has its own diagnostic (a C# habit such as `new float3(...)`).
export type ParseError = { token: number; message: Message; code?: "csharpNew" };

export type SemanticSite = { colon: number; role: "field" | "parameter" | "return"; owner?: string };
export type TranslationUnitAst = {
  decls: Decl[]; errors: ParseError[]; skippedTokens: number; tokenCount: number; semanticSites: SemanticSite[];
};
