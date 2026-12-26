import type { ShaderLabToken } from "../shaderlab/shaderlab-lexer";
import { parseShaderLab, PROPERTY_TYPES } from "../shaderlab/shaderlab-parser";
import { PASS_TAGS, SHADERLAB_COMMANDS, SUBSHADER_TAGS, shaderLabAllowsPropertyReference, shaderLabCommand, shaderLabValues,
  type ShaderLabContext } from "../shaderlab/shaderlab-tables";
import { renderShaderPass } from "../shaderlab/shaderlab-template";
import type { SourceFile } from "../text/source-file";
import { prefixItems, type CompletionItem } from "./completion";
import { snippet } from "./hlsl-context-completion";

type Context = ShaderLabContext | "root" | "properties" | "tags" | "grabPass" | "other";
type Frame = { context: Context; tokens: ShaderLabToken[]; owner?: Context };
const PROGRAMS = ["HLSLPROGRAM", "HLSLINCLUDE", "CGPROGRAM", "CGINCLUDE"];
const ATTRIBUTES = ["HideInInspector", "NoScaleOffset", "Normal", "HDR", "Gamma", "PerRendererData",
  "MainTexture", "MainColor", "Toggle", "ToggleOff", "Enum", "KeywordEnum", "PowerSlider", "IntRange", "Space", "Header"];
const URP_SHADERS = "Packages/com.unity.render-pipelines.universal/Shaders/";
const URP_PASSES = [
  { name: "ForwardLit", lightMode: "UniversalForward", vertex: "LitPassVertex", fragment: "LitPassFragment", include: "LitForwardPass" },
  { name: "ShadowCaster", lightMode: "ShadowCaster", vertex: "ShadowPassVertex", fragment: "ShadowPassFragment", include: "ShadowCasterPass",
    state: "ZWrite On\nZTest LEqual\nColorMask 0" },
  { name: "DepthOnly", lightMode: "DepthOnly", vertex: "DepthOnlyVertex", fragment: "DepthOnlyFragment", include: "DepthOnlyPass",
    state: "ZWrite On\nColorMask R" },
  { name: "DepthNormals", lightMode: "DepthNormals", vertex: "DepthNormalsVertex", fragment: "DepthNormalsFragment", include: "LitDepthNormalsPass",
    state: "ZWrite On" },
  { name: "Meta", lightMode: "Meta", vertex: "UniversalVertexMeta", fragment: "UniversalFragmentMetaLit", include: "LitMetaPass",
    state: "Cull Off" },
];
const BLEND_PRESETS = [
  ["Blend Alpha", "Blend SrcAlpha OneMinusSrcAlpha"],
  ["Blend Premultiply", "Blend One OneMinusSrcAlpha"],
  ["Blend Add", "Blend One One"],
  ["Blend Multiply", "Blend DstColor Zero"],
];
const PROPERTY_SNIPPETS = [
  ["Property Color", '${1:_BaseColor} ("${2:Base Color}", Color) = (1, 1, 1, 1)'],
  ["Property Vector", '${1:_Vector} ("${2:Vector}", Vector) = (0, 0, 0, 0)'],
  ["Property Float", '${1:_Value} ("${2:Value}", Float) = ${3:0}'],
  ["Property Range", '${1:_Smoothness} ("${2:Smoothness}", Range(${3:0}, ${4:1})) = ${5:0.5}'],
  ["Property Integer", '${1:_Count} ("${2:Count}", Integer) = ${3:0}'],
  ["Property 2D", '${1:_BaseMap} ("${2:Base Map}", 2D) = "${3:white}" {}'],
  ["Property Normal Map", '[Normal] ${1:_BumpMap} ("${2:Normal Map}", 2D) = "bump" {}'],
  ["Property 3D", '${1:_Volume} ("${2:Volume}", 3D) = "" {}'],
  ["Property Cube", '${1:_Cubemap} ("${2:Cubemap}", Cube) = "" {}'],
];

function commands(context: Context) {
  return SHADERLAB_COMMANDS[context as ShaderLabContext] ?? [];
}

function blockContext(frame: Frame): Context {
  const { context, tokens } = frame;
  const words = tokens.filter((token) => token.kind === "word");
  if (context === "root") return words.at(-1)?.text.toLowerCase() === "shader" ? "shader" : "other";
  const opener = words.filter((token) => shaderLabCommand(context as ShaderLabContext, token.text)).at(-1);
  switch (opener?.text.toLowerCase()) {
    case "subshader": return "subShader";
    case "properties": return "properties";
    case "category": return "category";
    case "pass": return context === "subShader" ? "pass" : "other";
    case "grabpass": return "grabPass";
    case "tags": return "tags";
    default: return opener ? shaderLabCommand(context as ShaderLabContext, opener.text)?.block ?? "other" : "other";
  }
}

/** Undefined means the cursor is inside the HLSL/CG source, which is opaque in the CST. */
export function shaderLabCompletions(file: SourceFile, line: number, col: number,
  exists: (id: string) => boolean): CompletionItem[] | undefined {
  const doc = parseShaderLab(file);
  const offset = file.offsetOf({ line, col });
  const startOfLine = file.lineStartOffset(line);
  const text = file.lineText(line);
  const before = text.slice(0, col - 1);
  const after = text.slice(col - 1);
  const stack: Frame[] = [{ context: "root", tokens: [] }];
  let previous: ShaderLabToken | undefined;
  let active: ShaderLabToken | undefined;
  for (const token of doc.tokens) {
    if (token.kind === "eof" || token.start > offset) break;
    if (token.kind === "program") {
      if (startOfLine > token.start && (offset < token.end || (offset === token.end && offset === file.text.length))) return;
      if (token.end <= offset) stack.at(-1)!.tokens.length = 0;
    }
    if (token.start >= offset || token.end > offset
      || (token.end === offset && (token.kind === "word" || token.kind === "number"
        || (token.kind === "string" && (token.text.length === 1 || !token.text.endsWith('"')))))) {
      active = token;
      break;
    }
    const frame = stack.at(-1)!;
    if (token.kind === "punct" && token.text === "{") stack.push({ context: blockContext(frame), owner: frame.context, tokens: [] });
    else if (token.kind === "punct" && token.text === "}" && stack.length > 1) {
      stack.pop();
      stack.at(-1)!.tokens.length = 0;
    } else if (token.kind !== "program") frame.tokens.push(token);
    previous = token;
  }
  const frame = stack.at(-1)!;
  const { context, tokens } = frame;
  const gap = file.text.slice(previous?.end ?? 0, active?.start ?? offset);
  if (/\/\*(?:(?!\*\/)[\s\S])*$|\/\/[^\n]*$/.test(gap)) return [];
  const word = /\w*$/.exec(before)![0];
  const suffix = /^\w*/.exec(after)![0];
  const items = (names: Iterable<string>, kind = "keyword") => prefixItems(names, kind, word, suffix, col);
  const openString = active?.kind === "string" && active.start < offset;
  if (context === "tags") {
    const table = frame.owner === "pass" ? PASS_TAGS : SUBSHADER_TAGS;
    const value = tokens.at(-1)?.text === "=";
    if (tokens.at(-1)?.kind === "string" && tokens.at(-2)?.text !== "=") return [];
    const key = value ? tokens.at(-2)?.text.slice(1, -1) : undefined;
    const names = value ? table[Object.keys(table).find((name) => name.toLowerCase() === key?.toLowerCase()) ?? ""] ?? []
      : Object.keys(table);
    if (openString) {
      const literalBefore = file.text.slice(active!.start + 1, offset);
      const literalAfter = after.split('"', 1)[0];
      return prefixItems(names, "value", literalBefore, literalAfter, col);
    }
    return items(names, "value").map((item) => ({ ...item, edit: { ...item.edit!, text: '"' + item.label + '"' } }));
  }
  if (openString || active?.kind === "program") return [];
  if (context === "properties") {
    const last = tokens.at(-1)?.text;
    if (last === "[") return items(ATTRIBUTES);
    if (last === "," && tokens.at(-2)?.kind === "string" && tokens.at(-3)?.text === "(") return items(PROPERTY_TYPES, "type");
    // A declaration starts here unless the one before it is still open: `_Name`, `_Name (`, `"Name",`, `=`.
    const starts = /^\s*\w*$/.test(before) && !after.trim() && tokens.at(-1)?.kind !== "word" && !/^[(,=]$/.test(last ?? "");
    return starts ? PROPERTY_SNIPPETS.map(([label, insert]) => {
      const item = snippet(label, insert, col);
      return { ...item, edit: { ...item.edit!, startCol: col - word.length } };
    }) : [];
  }
  if (context === "root") return tokens.length === 0 ? items(["Shader"]) : [];
  const bracket = tokens.at(-1);
  if (bracket?.text === "[") {
    const commandToken = tokens.filter((token) => doc.commandsByStart.has(token.start)).at(-1);
    const node = commandToken && doc.commandsByStart.get(commandToken.start);
    const command = node && shaderLabCommand(context as ShaderLabContext, node.name);
    const argumentIndex = node?.args.findIndex((arg) => arg.start === bracket.start) ?? -1;
    if (node && command && argumentIndex >= 0 && shaderLabAllowsPropertyReference(command, node.args.slice(0, argumentIndex))) {
      return items(doc.properties.map((property) => property.name), "variable");
    }
    return [];
  }
  const lineTokens = tokens.filter((token) => token.start >= startOfLine);
  const commandToken = lineTokens.filter((token) => token.kind === "word"
    && shaderLabCommand(context as ShaderLabContext, token.text)).at(-1);
  const commandIndex = commandToken ? lineTokens.lastIndexOf(commandToken) : -1;
  const command = lineTokens[commandIndex]?.text.toLowerCase();
  if (command) {
    const args = lineTokens.slice(commandIndex + 1);
    const values = shaderLabValues(context as ShaderLabContext, command, args.map((token) => token.text));
    if (values.length) {
      const matching = items(values, "value");
      if (matching.length || args.length === 0) return matching;
    }
  }
  const programs = context === "pass" ? PROGRAMS : context === "shader" || context === "subShader"
    ? PROGRAMS.filter((name) => name.endsWith("INCLUDE")) : [];
  const out = items([...commands(context).map((entry) => entry.name), ...programs, ...(context === "grabPass" ? ["Name", "Tags"] : [])]);
  if (text.trim()) return out;
  if (context === "pass") out.push(...BLEND_PRESETS.map(([label, insert]) => snippet(label, insert, col)));
  if (context === "subShader" && exists(URP_SHADERS + "LitInput.hlsl")) {
    for (const pass of URP_PASSES) {
      const include = URP_SHADERS + pass.include + ".hlsl";
      if (!exists(include)) continue;
      out.push(snippet("Pass " + pass.name, renderShaderPass({ ...pass,
        pragmas: "#pragma vertex " + pass.vertex + "\n#pragma fragment " + pass.fragment,
        body: '#include "\${1:' + URP_SHADERS + 'LitInput.hlsl}"\n#include "' + include + '"',
      }) + "$0", col));
    }
  }
  return out;
}
