// The hover of the words the languages have themselves: ShaderLab commands,
// tags and values, property attributes, #pragma directives, modifiers, semantics and
// HLSL attributes. What each does is a sentence in
// data/builtin-descriptions.json, under a key that says what kind of word it is.
import { MODIFIERS } from "../hlsl/modifiers";
import type { Token } from "../lexer/tokens";
import type { HoverInfo } from "../services/services";
import type { ShaderDocument, ShaderLabCommandNode } from "../shaderlab/shaderlab-parser";
import { shaderLabValues, SHADERLAB_PAGES } from "../shaderlab/shaderlab-tables";
import type { SourceFile } from "../text/source-file";
import { attributePage, builtinDescription, describedNames, INTERPOLATION_PAGE, SEMANTICS_PAGE } from "../types/builtin-docs";
import { UNITY_SHORTCUT_PRAGMA_KEYWORDS } from "../unit/unity-pass-unit";
import { sourceTokens } from "./source-structure";

/** `manualPage`: of Unity's manual. `page`: the URL of what describes a word of HLSL. */
export type LanguageHover = Omit<HoverInfo, "location"> & { location: null; doc: string; describedAs: string; manualPage?: string; page?: string };

function described(key: string, title: string, kind: string, pages: Pick<LanguageHover, "manualPage" | "page">): LanguageHover | null {
  const found = builtinDescription(key);
  return found && { title, titleTypes: [], kind, type: null, location: null, doc: found.text, describedAs: found.name, ...pages };
}

/** The command whose arguments the offset is in, and the block it is written in. */
function commandAt(commands: Iterable<ShaderLabCommandNode>, offset: number, stencil = false): { node: ShaderLabCommandNode; stencil: boolean } | null {
  for (const node of commands) {
    if (offset < node.start || offset >= node.end) continue;
    return (node.block && commandAt(node.block, offset, node.name === "Stencil")) || { node, stencil };
  }
  return null;
}

/** The key of a value is that of what reads it: the comparisons are the same for depth and stencil. */
function valueKey({ node, stencil }: { node: ShaderLabCommandNode; stencil: boolean }, index: number): string | null {
  const command = node.name.toLowerCase();
  const written = node.args[index].text.toLowerCase();
  const value = shaderLabValues(stencil ? "stencil" : "pass", command, node.args.slice(0, index).map(({ text }) => text)).find((name) => name.toLowerCase() === written);
  if (!value) return null;
  if (command === "ztest") return `Compare ${value === "Off" ? "Disabled" : value}`;
  if (stencil) return `${command.startsWith("comp") ? "Compare" : "StencilOp"} ${value}`;
  if (command === "blendop") return /^Logical/.test(value) ? "BlendOp Logical" : builtinDescription(`BlendOp ${value}`) ? `BlendOp ${value}` : "BlendOp Advanced";
  return `${node.name} ${value}`;
}

const commandKey = (name: string, stencil: boolean) => (stencil ? `Stencil ${name.replace(/(?:Front|Back)$/, "")}` : `ShaderLab ${name}`);

export function shaderLabHover(doc: ShaderDocument, offset: number): LanguageHover | null {
  const attribute = doc.properties.flatMap(({ attributes }) => attributes).find(({ start, end }) => start <= offset && offset < end);
  if (attribute) return described(`[${attribute.name}]`, `[${attribute.text}]`, "drawer", { manualPage: "SL-Properties" });

  const tagged = [...doc.subShaders.map(({ tags }) => ({ tags, manualPage: "SL-SubShaderTags" })),
    ...doc.subShaders.flatMap(({ passes }) => passes).map(({ tags }) => ({ tags, manualPage: "SL-PassTags" }))];
  for (const { tags, manualPage } of tagged) {
    const tag = tags.find(({ start, end }) => start <= offset && offset < end);
    if (!tag) continue;
    const title = `"${tag.key}" = "${tag.value}"`;
    const onValue = offset > tag.start + tag.key.length + 1;
    // `Transparent+100` is drawn after the queue it names.
    const value = onValue ? described(`tag ${tag.key}=${tag.value.replace(/\s*[+-]\s*\d+$/, "")}`, title, "tag", { manualPage }) : null;
    return value ?? described(`tag ${tag.key}`, title, "tag", { manualPage });
  }

  const token = doc.tokens.find(({ start, end }) => start <= offset && offset < end);
  if (token?.kind !== "word") return null;
  const at = commandAt(doc.commandsByStart.values(), offset);
  const name = doc.keywords.get(token.start);
  if (name) {
    const stencil = at?.stencil === true;
    return described(commandKey(name, stencil), name, "shaderlab", { manualPage: stencil ? "SL-Stencil" : SHADERLAB_PAGES[name] });
  }
  const index = at?.node.args.findIndex(({ start, end }) => start <= offset && offset < end) ?? -1;
  if (!at || index < 0) return null;
  const pages = { manualPage: at.stencil ? "SL-Stencil" : SHADERLAB_PAGES[at.node.name] };
  const title = `${at.node.name} ${at.node.args.map(({ text }) => text).join(" ").replace(/ ,/g, ",")}`;
  const key = valueKey(at, index);
  return (key ? described(key, title, "shaderlab", pages) : null) ?? described(commandKey(at.node.name, at.stencil), title, "shaderlab", pages);
}

const VARIANT_PRAGMA = /^((?:multi_compile|shader_feature|dynamic_branch)(?:_local)?)(_(?:vertex|fragment|hull|domain|geometry|raytracing))?$/;

function pragmaPage(name: string): string {
  if (name === "target" || name === "require") return `SL-Pragma-${name}`;
  if (UNITY_SHORTCUT_PRAGMA_KEYWORDS[name]) return "SL-MultipleProgramVariants-shortcuts";
  if (VARIANT_PRAGMA.test(name)) return "SL-MultipleProgramVariants-declare";
  return name === "kernel" ? "class-ComputeShader" : "SL-PragmaDirectives";
}

/** Read from the text, so that it is there in code that is off and in a header that nothing includes. */
export function directiveHover(file: SourceFile, offset: number): LanguageHover | null {
  const tokens = sourceTokens(file);
  const at = tokens.findIndex(({ start, end }) => start <= offset && offset < end);
  const name = tokens[at]?.text;
  if (tokens[at]?.kind !== "identifier") return null;
  if (name === "include_with_pragmas" && tokens[at - 1]?.kind === "hash")
    return described("#include_with_pragmas", "#include_with_pragmas", "directive", { manualPage: "writing-shader-include-shader-program" });
  if (tokens[at - 1]?.text !== "pragma" || tokens[at - 2]?.kind !== "hash") return null;
  const variant = VARIANT_PRAGMA.exec(name);
  const keywords = UNITY_SHORTCUT_PRAGMA_KEYWORDS[name];
  return described(`#pragma ${variant ? variant[1] + (variant[2] ? "_stage" : "") : name}`, `#pragma ${name}${keywords?.length ? `\n// ${keywords.join(" ")}` : ""}`,
    "directive", { manualPage: pragmaPage(name) });
}

const SEMANTICS = new Map(describedNames("semantic ").map((name) => [name.toUpperCase(), name]));

/** A semantic is after a colon that is not one of `a ? b : c`, `case x:` or a base type. */
function isSemantic(tokens: readonly Token[], at: number): boolean {
  if (tokens[at - 1]?.text !== ":") return false;
  for (let i = at - 2; i >= 0 && !/^[;{}]$/.test(tokens[i].text); i--) if (/^(?:\?|case|default|struct|class)$/.test(tokens[i].text)) return false;
  return true;
}

/** A modifier that is described. */
export const modifierHover = (name: string): LanguageHover | null => described(`modifier ${name}`, name, "modifier", { page: INTERPOLATION_PAGE });

/** For a word that no declaration names: a modifier, a semantic, or an attribute before a function, a loop or a branch. */
export function hlslWordHover(file: SourceFile, offset: number): LanguageHover | null {
  const tokens = sourceTokens(file);
  const at = tokens.findIndex(({ start, end }) => start <= offset && offset < end);
  if (tokens[at]?.kind !== "identifier") return null;
  const { text } = tokens[at];
  // What it modifies follows: `sample` can be a name too.
  const modifier = tokens[at + 1]?.kind === "identifier" && MODIFIERS.has(text) ? modifierHover(text) : null;
  if (modifier) return modifier;
  const semantic = SEMANTICS.get(text.replace(/\d+$/, "").toUpperCase());
  if (semantic && isSemantic(tokens, at)) return described(`semantic ${semantic}`, text, "semantic", { page: SEMANTICS_PAGE });
  if (tokens[at - 1]?.text !== "[" || !/^[\](]$/.test(tokens[at + 1]?.text ?? "") || tokens[at - 2]?.kind === "identifier" || tokens[at - 2]?.text === "]" && tokens[at - 3]?.kind === "number") return null;
  const name = text.toLowerCase();
  let end = at + 1;
  while (end < tokens.length && tokens[end].text !== "]") end++;
  return described(`[${name}]`, file.text.slice(tokens[at - 1].start, tokens[end]?.end ?? tokens[at].end), "attribute", { page: attributePage(name) });
}
