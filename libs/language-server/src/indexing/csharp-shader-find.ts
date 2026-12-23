import { tokenizeCSharp, type CSharpLiteral } from "./csharp-lexer";

export type ShaderFindScan = {
  calls: (CSharpLiteral & { receiver: "global" | "qualified" | "import" })[];
  declaresShader: boolean;
  declaresUnityShader: boolean;
  globalAlias: boolean;
};

/** The C# compiler owns binding. Keep only literal calls with an identifiable Unity receiver. */
export function scanShaderFind(text: string): ShaderFindScan {
  const calls: ShaderFindScan["calls"] = [];
  const tokens = tokenizeCSharp(text);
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
