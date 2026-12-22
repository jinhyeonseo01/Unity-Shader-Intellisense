// The material property and keyword names a C# file passes to Unity as string
// literals. The C# compiler owns binding, and this reads one file: a call
// counts only where the file itself shows what the receiver is, and a shader
// only where every value the material can have is made from it.
import { tokenizeCSharp, type CSharpLiteral } from "./csharp-lexer";

export type MaterialNameUse = CSharpLiteral & {
  kind: "property" | "keyword" | "globalKeyword";
  /** The property types the call is for; null for any. */
  types: readonly string[] | null;
  /** The name of the shader the material or the keyword is of, where the file shows it. */
  shader: string | null;
};

/** What a file shows of the types of Unity's names declared outside of Unity. */
export type CSharpTypeView = { namespaces: ReadonlySet<string>; imports: ReadonlySet<string> };
export type CSharpTypeRows = CSharpTypeView & {
  /** Declarations of the names in `UNITY_TYPES`, by the namespace they are in. */
  declared: readonly { name: string; namespace: string }[];
  /** Names an alias of the file takes, and those that `global using` takes in every file. */
  aliases: ReadonlySet<string>;
  globalAliases: ReadonlySet<string>;
};

const RENDERERS = ["Renderer", "MeshRenderer", "SkinnedMeshRenderer", "SpriteRenderer", "LineRenderer", "TrailRenderer"];
const UNITY_TYPES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(["Material", "MaterialPropertyBlock", "Shader", ...RENDERERS].map((name) => [name, "UnityEngine"])),
  ...Object.fromEntries(["LocalKeyword", "GlobalKeyword", "CoreUtils"].map((name) => [name, "UnityEngine.Rendering"])),
};
const TYPE_NAMES = Object.keys(UNITY_TYPES).join("|");
/** Whether a file's own declarations can matter to another file's names. */
export const declaresUnityName = (text: string): boolean =>
  new RegExp(`\\b(?:class|struct|record|interface|enum|using|delegate\\s+\\S+)\\s+@?(?:${TYPE_NAMES})\\b`).test(text);

const NUMBERS = ["Float", "Range", "Int", "Integer"];
const TEXTURES = ["2D", "3D", "Cube", "2DArray", "CubeArray", "Any", "Rect"];
const VALUES: Readonly<Record<string, readonly string[] | null>> = {
  Float: NUMBERS, Int: NUMBERS, Integer: NUMBERS, Color: ["Color"], Vector: ["Vector", "Color"], Texture: TEXTURES,
};
const PROPERTY_CALLS = new Map<string, readonly string[] | null>([
  ["HasProperty", null], ["SetTextureOffset", TEXTURES], ["SetTextureScale", TEXTURES], ["GetTextureOffset", TEXTURES], ["GetTextureScale", TEXTURES],
  ...Object.entries(VALUES).flatMap(([name, types]) => ["Set", "Get", "Has"].map((verb): [string, readonly string[] | null] => [verb + name, types])),
]);
const KEYWORD_CALLS = new Set(["EnableKeyword", "DisableKeyword", "IsKeywordEnabled"]);

const IDENTIFIER = /^[\p{ID_Start}_]/u;
/** Words before a name that are no type, so that the name is used there and not declared. */
const NOT_TYPES = new Set(("return new in out ref await is as case else do throw yield goto params this base not and or when where select from let "
  + "orderby group by into join on equals ascending descending using namespace class struct record interface enum delegate operator typeof sizeof nameof "
  + "default checked unchecked stackalloc static readonly const public private protected internal").split(" "));

export function readTypeRows(text: string): CSharpTypeRows {
  const tokens = tokenizeCSharp(text);
  const at = (i: number) => tokens[i]?.value;
  const dotted = (i: number) => {
    let name = at(i) ?? "";
    while (at(i + 1) === "." && IDENTIFIER.test(at(i + 2) ?? "")) name += `.${at(i += 2)}`;
    return { name, end: i + 1 };
  };
  const namespaces = new Set([""]);
  const imports = new Set<string>();
  const aliases = new Set<string>();
  const globalAliases = new Set<string>();
  const declared: { name: string; namespace: string }[] = [];
  const open: { name: string; depth: number }[] = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const value = at(i);
    if (value === "{") depth++;
    else if (value === "}") {
      depth--;
      while (open.length && open.at(-1)!.depth > depth) open.pop();
    } else if (value === "using") {
      const { name, end } = dotted(i + 1);
      if (at(end) === ";") imports.add(name);
      else if (at(end) === "=" && at(i - 1) !== "(") (at(i - 1) === "global" ? globalAliases : aliases).add(name);
    } else if (value === "namespace") {
      const { name, end } = dotted(i + 1);
      const outer = open.at(-1)?.name;
      const full = outer ? `${outer}.${name}` : name;
      // `namespace A;` holds the rest of the file.
      open.push({ name: full, depth: at(end) === "{" ? depth + 1 : 0 });
      for (let part = full; part; part = part.slice(0, Math.max(0, part.lastIndexOf(".")))) namespaces.add(part);
    } else if (value !== undefined && Object.hasOwn(UNITY_TYPES, value)
      && (/^(?:class|struct|record|interface|enum)$/.test(at(i - 1) ?? "") || at(i - 2) === "delegate")) {
      declared.push({ name: value, namespace: open.at(-1)?.name ?? "" });
    }
  }
  return { namespaces, imports, declared, aliases, globalAliases };
}

/** The names that mean something else than Unity's type in a file, or can. */
export function hiddenTypes(file: CSharpTypeRows, others: Iterable<CSharpTypeRows>): ReadonlySet<string> {
  const hidden = new Set(file.aliases);
  for (const { declared, globalAliases } of [file, ...others]) {
    for (const name of globalAliases) hidden.add(name);
    for (const { name, namespace } of declared) {
      // Unity's own source can be in the project.
      if (namespace !== UNITY_TYPES[name] && (file.namespaces.has(namespace) || file.imports.has(namespace))) hidden.add(name);
    }
  }
  return hidden;
}

type Variable = { type: string | null; shader: string | null };

export function scanMaterialNames(text: string, { namespaces, imports }: CSharpTypeView, hidden: ReadonlySet<string>): MaterialNameUse[] {
  const tokens = tokenizeCSharp(text);
  const at = (i: number) => tokens[i]?.value;
  const matches = (i: number, ...values: string[]) => values.every((value, j) => at(i + j) === value);
  const isName = (i: number) => IDENTIFIER.test(at(i) ?? "");
  const isMember = (i: number) => at(i - 1) === "::" || (at(i - 1) === "." && at(i - 2) !== "this");

  /** Unity's type whose name ends at the token. */
  const typeAt = (i: number): string | null => {
    const name = at(i);
    const home = name !== undefined && Object.hasOwn(UNITY_TYPES, name) ? UNITY_TYPES[name] : undefined;
    if (!home) return null;
    if (!isMember(i)) return (imports.has(home) || namespaces.has(home)) && !hidden.has(name!) ? name! : null;
    const path = home.split(".").flatMap((part) => [part, "."]);
    const start = i - path.length;
    return matches(start, ...path) && (matches(start - 2, "global", "::") || !isMember(start)) ? name! : null;
  };

  const known = new Map<string, Variable>();
  /** What every declaration and value of the name in the file agree on. */
  const variable = (name: string): Variable => {
    const cached = known.get(name);
    if (cached) return cached;
    // For a value made from the variable itself.
    known.set(name, { type: null, shader: null });
    const types = new Set<string | null>();
    const shaders = new Set<string | null>();
    for (const [i, { value }] of tokens.entries()) {
      if (value !== name || isMember(i)) continue;
      const assigns = at(i + 1) === "=" && at(i + 2) !== "=" && at(i + 2) !== ">";
      const before = at(i - 1) ?? "";
      const nullable = before === "?" && isName(i - 2) && /^[;=,)]$/.test(at(i + 1) ?? "");
      const typeEnd = nullable ? i - 2 : i - 1;
      const declares = nullable || (isName(i - 1) && !NOT_TYPES.has(before)) || (/^[\]>]$/.test(before) && /^[;=,)]$/.test(at(i + 1) ?? ""));
      if (declares) {
        const type = before === "var" && assigns ? valueType(i + 2) : typeAt(typeEnd);
        types.add(type);
        if (!assigns && (at(i + 1) !== ";" || !type)) shaders.add(null);
        if (isShared(typeEnd)) shaders.add(null);
      } else if (isLambdaParameter(i)) {
        types.add(null);
      }
      if (assigns) shaders.add(shaderOfValue(i + 2));
      else if (matches(i + 1, "?", "?", "=")) shaders.add(shaderOfValue(i + 4));
      if (before === "ref" || before === "out" || (matches(i + 1, ".", "shader", "=") && at(i + 4) !== "=")) shaders.add(null);
    }
    const [type = null] = types.size === 1 ? types : [];
    const [shader = null] = type && shaders.size === 1 ? shaders : [];
    const found = { type, shader };
    known.set(name, found);
    return found;
  };

  const isLambdaParameter = (i: number): boolean => {
    if (matches(i + 1, "=", ">")) return true;
    if (!/^[(,]$/.test(at(i - 1) ?? "") || !/^[,)]$/.test(at(i + 1) ?? "")) return false;
    let close = i + 1;
    while (at(close) === "," && isName(close + 1)) close += 2;
    return matches(close, ")", "=", ">");
  };

  /** Other code can give the field a value: another file, or the inspector. */
  const isShared = (typeEnd: number): boolean => {
    for (let i = typeEnd; i >= 0 && !/^[;{}]$/.test(at(i)!); i--) {
      if (/^(?:public|protected|internal|SerializeField|SerializeReference)$/.test(at(i)!)) return true;
    }
    return false;
  };

  const valueType = (i: number): string | null => {
    if (matches(i + 1, ".", "Find", "(")) return typeAt(i);
    if (at(i) !== "new") return null;
    let end = i + 1;
    while (/^(?:\.|::)$/.test(at(end + 1) ?? "")) end += 2;
    return at(end + 1) === "(" ? typeAt(end) : null;
  };

  /** The shader an expression is, and the token after it. */
  const shaderAt = (i: number): { shader: string; end: number } | null => {
    let type = i;
    while (/^(?:\.|::)$/.test(at(type + 1) ?? "") && at(type) !== "Shader") type += 2;
    if (matches(type + 1, ".", "Find", "(") && typeAt(type) === "Shader") {
      const literal = tokens[type + 4]?.literal;
      return literal && at(type + 5) === ")" ? { shader: literal.name, end: type + 6 } : null;
    }
    const name = at(i) === "this" && at(i + 1) === "." ? i + 2 : i;
    if (!isName(name)) return null;
    const { type: named, shader } = variable(at(name)!);
    if (!shader) return null;
    if (named === "Shader") return { shader, end: name + 1 };
    return named === "Material" && matches(name + 1, ".", "shader") ? { shader, end: name + 3 } : null;
  };

  /** The shader of an assigned `Shader`, or of the material made there. */
  const shaderOfValue = (i: number): string | null => {
    let start = i;
    let close = 0;
    if (at(i) === "new") {
      while (start < tokens.length && at(start) !== "(") start++;
      if (start > i + 1 && typeAt(start - 1) !== "Material") return null;
      start++;
      close = 1;
    }
    const found = shaderAt(start);
    if (!found || (close && at(found.end) !== ")")) return null;
    return /^[;,)]$/.test(at(found.end + close) ?? "") ? found.shader : null;
  };

  const uses: MaterialNameUse[] = [];
  const add = (i: number, use: Omit<MaterialNameUse, keyof CSharpLiteral>) => {
    const literal = tokens[i]?.literal;
    if (literal && /^[,)]$/.test(at(i + 1) ?? "") && !/[\x00-\x1f]/.test(literal.name)) uses.push({ ...literal, ...use });
  };
  for (let i = 0; i < tokens.length; i++) {
    const name = at(i);
    if (at(i + 1) !== "(" || !name) continue;
    if (at(i - 1) === "new" || (at(i - 1) === "." && typeAt(i))) {
      const type = typeAt(i);
      if (type === "GlobalKeyword") add(i + 2, { kind: "globalKeyword", types: null, shader: null });
      if (type !== "LocalKeyword") continue;
      const shader = shaderAt(i + 2);
      let comma = shader?.end ?? i + 2;
      while (!shader && (isName(comma) || at(comma) === ".")) comma++;
      if (at(comma) === ",") add(comma + 1, { kind: "keyword", types: null, shader: shader?.shader ?? null });
      continue;
    }
    if (at(i - 1) !== ".") continue;
    const receiver = at(i - 2) === "?" ? i - 3 : i - 2;
    const type = typeAt(receiver);
    const types = PROPERTY_CALLS.get(name);
    if (type === "Shader") {
      if (name === "PropertyToID") add(i + 2, { kind: "property", types: null, shader: null });
      else if (KEYWORD_CALLS.has(name)) add(i + 2, { kind: "globalKeyword", types: null, shader: null });
    } else if (type === "GlobalKeyword" && name === "Create") {
      add(i + 2, { kind: "globalKeyword", types: null, shader: null });
    } else if (type === "CoreUtils" && name === "SetKeyword" && isName(i + 2) && at(i + 3) === ",") {
      const { type: target, shader } = variable(at(i + 2)!);
      if (target === "Material") add(i + 4, { kind: "keyword", types: null, shader });
    } else if (types !== undefined || KEYWORD_CALLS.has(name)) {
      const ofRenderer = /^(?:sharedM|m)aterial$/.test(at(receiver) ?? "") && at(receiver - 1) === "." && isName(receiver - 2) && !isMember(receiver - 2)
        && RENDERERS.includes(variable(at(receiver - 2)!).type ?? "");
      const target = ofRenderer ? { type: "Material", shader: null } : isName(receiver) && !isMember(receiver) ? variable(at(receiver)!) : null;
      if (target?.type === "Material" || (target?.type === "MaterialPropertyBlock" && types !== undefined)) {
        add(i + 2, { kind: types === undefined ? "keyword" : "property", types: types ?? null, shader: target.type === "Material" ? target.shader : null });
      }
    }
  }
  return uses;
}
