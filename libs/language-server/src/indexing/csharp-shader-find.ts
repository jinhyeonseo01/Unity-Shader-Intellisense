type Literal = { name: string; start: number; end: number };
type Token = { value: string; literal?: Literal };

export type ShaderFindScan = {
  calls: (Literal & { receiver: "global" | "qualified" | "import" })[];
  declaresShader: boolean;
  declaresUnityShader: boolean;
  globalAlias: boolean;
};

const TRIVIA = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*)/y;
const IDENTIFIER = /@?[\p{ID_Start}_][\p{ID_Continue}]*/uy;
const STRING = /(?:\$@|@\$|@|\$+)?"|'/y;
const ESCAPE = /\\(?:[uU][\da-fA-F]+|x[\da-fA-F]{1,4}|.)/y;
const ESCAPES = new Map(Object.entries({ "'": "'", '"': '"', "\\": "\\", "0": "\0", a: "\x07",
  b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", e: "\x1b" }));

function escaped(text: string, offset: number): { value: string; end: number } {
  ESCAPE.lastIndex = offset;
  const match = ESCAPE.exec(text)?.[0] ?? "\\";
  const code = match[1];
  if (code === "u" || code === "U" || code === "x") {
    const digits = match.slice(2, code === "u" ? 6 : code === "U" ? 10 : undefined);
    const value = Number.parseInt(digits, 16);
    if (value <= 0x10ffff && digits.length >= (code === "u" ? 4 : code === "U" ? 8 : 1)) {
      return { value: String.fromCodePoint(value), end: offset + digits.length + 2 };
    }
  }
  return { value: ESCAPES.get(code) ?? "\0", end: offset + match.length };
}

function skipTrivia(text: string, offset: number): number {
  TRIVIA.lastIndex = offset;
  while (TRIVIA.exec(text)) offset = TRIVIA.lastIndex;
  return offset;
}

function stringAt(text: string, offset: number, opener: string): { end: number; literal?: Literal } {
  const quote = opener.at(-1)!;
  const start = offset + opener.length;
  const interpolated = opener.includes("$");
  const verbatim = opener.includes("@");
  let at = start;
  let name = "";
  if (quote === '"' && !verbatim && text.startsWith('""', at)) {
    while (text[at] === '"') at++;
    const delimiter = text.slice(start - 1, at);
    const close = text.indexOf(delimiter, at);
    if (close < 0) return { end: text.length };
    const content = text.slice(at, close);
    return { end: close + delimiter.length, literal: !interpolated && !content.includes("\n")
      ? { name: content, start: at, end: close } : undefined };
  }
  while (at < text.length) {
    const char = text[at];
    if (char === quote) {
      if (verbatim && text[at + 1] === quote) {
        name += quote;
        at += 2;
        continue;
      }
      return { end: at + 1, literal: quote === '"' && !interpolated && !name.includes("\n")
        ? { name, start, end: at } : undefined };
    }
    if (!verbatim && char === "\\") {
      const escape = escaped(text, at);
      name += escape.value;
      at = escape.end;
    } else if (interpolated && char === "{") {
      at = text[at + 1] === "{" ? at + 2 : skipInterpolation(text, at + 1);
    } else if (!verbatim && char === "\n") {
      return { end: at };
    } else {
      name += char;
      at++;
    }
  }
  return { end: at };
}

function skipInterpolation(text: string, offset: number): number {
  let depth = 1;
  while (offset < text.length) {
    offset = skipTrivia(text, offset);
    STRING.lastIndex = offset;
    const opener = STRING.exec(text)?.[0];
    if (opener) {
      offset = stringAt(text, offset, opener).end;
      continue;
    }
    const char = text[offset++];
    if (char === "{") depth++;
    else if (char === "}" && --depth === 0) break;
  }
  return offset;
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while ((at = skipTrivia(text, at)) < text.length) {
    STRING.lastIndex = at;
    const opener = STRING.exec(text)?.[0];
    if (opener) {
      const { end, literal } = stringAt(text, at, opener);
      tokens.push({ value: "", literal });
      at = end;
      continue;
    }
    IDENTIFIER.lastIndex = at;
    const identifier = IDENTIFIER.exec(text)?.[0];
    const value = identifier ?? (text.startsWith("::", at) ? "::" : text[at]);
    tokens.push({ value: identifier?.replace(/^@/, "") ?? value });
    at += value.length;
  }
  return tokens;
}

/** The C# compiler owns binding. Keep only literal calls with an identifiable Unity receiver. */
export function scanShaderFind(text: string): ShaderFindScan {
  const calls: ShaderFindScan["calls"] = [];
  const tokens = tokenize(text);
  const at = (i: number) => tokens[i]?.value;
  const matches = (i: number, ...values: string[]) => values.every((value, j) => at(i + j) === value);
  const shaders = tokens.flatMap(({ value }, i) => value === "Shader" ? [i] : []);
  const declaresShader = shaders.some((i) => /^(?:class|struct|record|interface|enum|delegate|namespace)$/.test(at(i - 1) ?? ""));
  const declaresUnityShader = declaresShader && tokens.some(({ value }, i) => value === "namespace" && at(i + 1) === "UnityEngine");
  const globalAlias = shaders.some((i) => matches(i - 2, "global", "using", "Shader", "="));
  const firstBlock = tokens.findIndex(({ value }) => value === "{");
  const importsUnity = tokens.some(({ value }, i) => (firstBlock < 0 || i < firstBlock) &&
    value === "using" && matches(i + 1, "UnityEngine", ";"));
  const isBinding = (i: number) => /^(?:=|=>|\{|;|,|\)|\(|>)$/.test(at(i + 1) ?? "") &&
    /^[\p{ID_Start}_]/u.test(at(i - 1) ?? "");
  const shadowsShader = shaders.some((i) => !matches(i, "Shader", ".", "Find") &&
    (matches(i - 1, "using", "Shader", "=") || isBinding(i)));
  const shadowsUnity = tokens.some(({ value }, i) => value === "UnityEngine" &&
    (matches(i - 1, "using", "UnityEngine", "=") || at(i - 1) !== "using" && at(i - 1) !== "namespace" && isBinding(i)));
  for (const i of shaders) {
    if (!matches(i, "Shader", ".", "Find", "(") || matches(i - 1, "?", "Shader")) continue;
    const receiver = matches(i - 4, "global", "::", "UnityEngine", ".") ? "global"
      : matches(i - 2, "UnityEngine", ".") && ![".", "::"].includes(at(i - 3)) && !shadowsUnity ? "qualified"
      : ![".", "::"].includes(at(i - 1)) && importsUnity && !shadowsShader && !declaresShader ? "import" : null;
    const argument = i + (matches(i + 4, "name", ":") ? 6 : 4);
    const literal = tokens[argument]?.literal;
    if (receiver && literal && at(argument + 1) === ")" && !/[\x00-\x1f]/.test(literal.name)) {
      calls.push({ ...literal, receiver });
    }
  }
  return { calls, declaresShader, declaresUnityShader, globalAlias };
}
