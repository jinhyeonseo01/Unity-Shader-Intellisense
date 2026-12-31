// The extension's TextMate grammars, made at build time (build.mjs) from the
// engine's language catalog and highlight lexicon, the lists the site's
// Monarch grammar reads. They take the scope names of VS Code's own grammars
// (source.hlsl, source.shaderlab) and so replace them everywhere, hover code
// blocks included. Semantic tokens color names once the server answers; these
// color the first view, the code in a hover, which gets no semantic tokens,
// and what has none anywhere: comments, strings, directives, attributes,
// semantics and ShaderLab commands.
import catalog from "@clerin/shader-engine/data/unity-language-catalog.json";
import {
  HLSL_CONSTANTS,
  HLSL_DECLARATION_KEYWORDS,
  HLSL_OTHER_TYPES,
  HLSL_RESOURCE_TYPE,
  HLSL_SAMPLER_TYPES,
  HLSL_VECTOR_MATRIX_TYPE,
  UNITY_MACRO_NAME,
} from "@clerin/shader-engine/text/highlight-lexicon";
import { PROPERTY_TYPES } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { RENDER_STATE_COMMANDS, STENCIL_COMMANDS } from "@clerin/shader-engine/shaderlab/shaderlab-tables";
import { intrinsicNames } from "@clerin/shader-engine/types/builtins";

type Rule = Record<string, unknown>;
type Grammar = { name: string; scopeName: string; patterns: Rule[]; repository: Record<string, Rule> };

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** One of the words, whole. */
const words = (list: readonly string[]) => `\\b(?:${[...new Set(list)].map(escape).join("|")})\\b`;
const captured = (...names: string[]) => Object.fromEntries(names.map((name, i) => [String(i + 1), { name }]));

// The rules both languages have, with their scope suffix.
function common(suffix: string): Record<string, Rule> {
  return {
    comments: {
      patterns: [
        { name: `comment.block.${suffix}`, begin: "/\\*", end: "\\*/" },
        { name: `comment.line.double-slash.${suffix}`, begin: "//", end: "$" },
      ],
    },
    strings: {
      name: `string.quoted.double.${suffix}`,
      begin: '"',
      end: '"',
      patterns: [{ name: `constant.character.escape.${suffix}`, match: "\\\\." }],
    },
    numbers: {
      patterns: [
        { name: `constant.numeric.hex.${suffix}`, match: "\\b0[xX][0-9a-fA-F]+[uUlL]*\\b" },
        { name: `constant.numeric.float.${suffix}`, match: "(?:\\b\\d+\\.\\d*|\\B\\.\\d+)(?:[eE][-+]?\\d+)?[fFhHlL]?|\\b\\d+(?:[eE][-+]?\\d+[fFhHlL]?|[fFhH])\\b" },
        { name: `constant.numeric.integer.${suffix}`, match: "\\b\\d+[uUlL]*\\b" },
      ],
    },
  };
}

export function hlslGrammar(): Grammar {
  const hlsl = catalog.keywords.hlsl;
  // `TEXCOORD3`, `SV_Target1`: the catalog lists some numbered semantics; any
  // number may follow. Semantics ignore case, so one spelling of each will do.
  const semantics = [...new Map(catalog.keywords.semantics.map((name) => [name.replace(/\d+$/, "").toLowerCase(), name.replace(/\d+$/, "")])).values()];
  const name = "[A-Za-z_]\\w*";
  const builtinType = `(?:${words(hlsl.types)}|\\b(?:${HLSL_VECTOR_MATRIX_TYPE}|${HLSL_RESOURCE_TYPE})\\b|${words([...HLSL_OTHER_TYPES, ...HLSL_SAMPLER_TYPES])})`;
  const notType = `(?:${words([...hlsl.core, ...hlsl.qualifiers, ...hlsl.interpolation, ...HLSL_DECLARATION_KEYWORDS, "defined"])}|\\b${UNITY_MACRO_NAME}\\b|${builtinType})`;
  // What can follow a name where it is declared.
  const declared = "(?=\\s*(?:[,;)=:\\[]|$))";
  return {
    name: "HLSL (Unity)",
    scopeName: "source.hlsl",
    patterns: [
      { include: "#comments" },
      { include: "#preprocessor" },
      { include: "#strings" },
      { include: "#numbers" },
      { include: "#attributes" },
      { include: "#semantics" },
      { include: "#declarations" },
      { include: "#keywords" },
      { include: "#types" },
      { include: "#names" },
    ],
    repository: {
      ...common("hlsl"),
      preprocessor: {
        patterns: [
          { match: "^\\s*(#\\s*define)\\s+([A-Za-z_]\\w*)", captures: captured("keyword.control.directive.hlsl", "entity.name.function.preprocessor.hlsl") },
          // To the end of the line, whose words declare nothing: `multi_compile _ _A _B`.
          {
            begin: `^\\s*(#\\s*(?:pragma|error|warning)\\b)(?:\\s+(${words(catalog.keywords.pragmaDirectives)}))?`,
            end: "$",
            beginCaptures: captured("keyword.control.directive.hlsl", "keyword.control.directive.pragma.hlsl"),
            patterns: ["comments", "strings", "numbers", "keywords", "types", "names"].map((rule) => ({ include: `#${rule}` })),
          },
          { match: '^\\s*(#\\s*include(?:_with_pragmas)?)\\s*("[^"]*"|<[^>]*>)', captures: captured("keyword.control.directive.hlsl", "string.quoted.double.include.hlsl") },
          { name: "keyword.control.directive.hlsl", match: "^\\s*#\\s*[A-Za-z_]\\w*" },
        ],
      },
      attributes: { match: `(?<![\\w\\])])(\\[)\\s*((?i:${words(hlsl.attributes)}))`, captures: { 2: { name: "entity.other.attribute-name.hlsl" } } },
      // What the pipeline reads or sets itself looks a little different from what the program names, as a constant does from a variable.
      semantics: { patterns: [
        { match: "(:)\\s*((?i:SV_)\\w+)", captures: { 2: { name: "variable.other.constant.semantic.system.hlsl" } } },
        { match: `(:)\\s*((?i:\\b(?:${semantics.map(escape).join("|")})\\d*\\b))`, captures: { 2: { name: "support.variable.semantic.hlsl" } } },
      ] },
      // The project's own types and the names declared with a type.
      declarations: {
        patterns: [
          {
            match: `(${words(HLSL_DECLARATION_KEYWORDS.filter((keyword) => keyword !== "typedef"))})\\s+(${name})`,
            captures: captured("storage.type.hlsl", "entity.name.type.hlsl"),
          },
          { match: `(\\b${HLSL_RESOURCE_TYPE})\\s*<\\s*(?!${builtinType})(${name})`, captures: captured("support.type.hlsl", "entity.name.type.hlsl") },
          { match: `(${builtinType})\\s+(${name})${declared}`, captures: captured("support.type.hlsl", "variable.other.hlsl") },
          { match: `(?<=>)\\s*(${name})${declared}`, captures: captured("variable.other.hlsl") },
          {
            match: `\\b(?!${notType})(${name})\\s+(?!${notType})(${name})${declared}`,
            captures: captured("entity.name.type.hlsl", "variable.other.hlsl"),
          },
          { name: "entity.name.type.hlsl", match: `\\b(?!${notType})${name}(?=\\s+(?!${notType})${name}\\s*\\()` },
        ],
      },
      keywords: {
        patterns: [
          { name: "keyword.control.hlsl", match: words(hlsl.core) },
          { name: "storage.modifier.hlsl", match: words([...hlsl.qualifiers, ...hlsl.interpolation]) },
          { name: "storage.type.hlsl", match: words(HLSL_DECLARATION_KEYWORDS) },
          { name: "constant.language.hlsl", match: words(HLSL_CONSTANTS) },
        ],
      },
      types: {
        patterns: [
          { name: "support.type.hlsl", match: words(hlsl.types) },
          { name: "support.type.hlsl", match: `\\b(?:${HLSL_VECTOR_MATRIX_TYPE}|${HLSL_RESOURCE_TYPE})\\b` },
          { name: "support.type.hlsl", match: words([...HLSL_OTHER_TYPES, ...HLSL_SAMPLER_TYPES]) },
        ],
      },
      names: {
        patterns: [
          { name: "entity.name.function.preprocessor.hlsl", match: `\\b${UNITY_MACRO_NAME}\\b` },
          { name: "support.function.hlsl", match: `${words(intrinsicNames())}(?=\\s*\\()` },
          { name: "entity.name.function.hlsl", match: "\\b[A-Za-z_]\\w*(?=\\s*\\()" },
        ],
      },
    },
  };
}

export function shaderlabGrammar(): Grammar {
  const shaderlab = catalog.keywords.shaderlab;
  // A word in a value position: `Off`, `SrcAlpha`, `NotEqual`, `Keep`, `RGB`.
  const values = (commands: readonly string[]): Rule[] => [
    { include: "#comments" },
    { include: "#property-reference" },
    { include: "#numbers" },
    { name: "keyword.other.shaderlab", match: words(commands) },
    { name: "constant.language.shaderlab", match: "\\b[A-Za-z_]\\w*\\b" },
  ];
  // The HLSL of a program block, in the language `hlsl` (package.json `embeddedLanguages`).
  const program = (begin: string, end: string): Rule => ({
    begin: `\\b(${begin})\\b`,
    end: `\\b(${end})\\b`,
    beginCaptures: captured("keyword.other.shaderlab"),
    endCaptures: captured("keyword.other.shaderlab"),
    contentName: "meta.embedded.block.hlsl",
    patterns: [{ include: "source.hlsl" }],
  });
  // An attribute with arguments: `[Space(10)]`.
  const drawer = (names: string, args: Rule[], contentName?: string): Rule => ({
    begin: `\\[\\s*(${names})\\s*\\(`,
    end: "\\)|$",
    beginCaptures: captured("entity.other.attribute-name.shaderlab"),
    ...(contentName ? { contentName } : { patterns: [...args, { include: "#strings" }, { include: "#numbers" }] }),
  });
  return {
    name: "ShaderLab (Unity)",
    scopeName: "source.shaderlab",
    patterns: [
      { include: "#comments" },
      { include: "#programs" },
      { include: "#stencil" },
      { include: "#render-state" },
      { include: "#attributes" },
      { include: "#property" },
      { include: "#strings" },
      { include: "#numbers" },
      { name: "keyword.other.shaderlab", match: words(shaderlab.commands) },
    ],
    repository: {
      ...common("shaderlab"),
      programs: { patterns: [program("HLSLPROGRAM|HLSLINCLUDE", "ENDHLSL"), program("CGPROGRAM|CGINCLUDE", "ENDCG")] },
      // `ZTest NotEqual`, `Blend One SrcAlpha, Zero One`: values to the end of
      // the line, or to a brace (`Pass { Cull Off }`) or a Stencil block.
      "render-state": {
        begin: `\\b(${RENDER_STATE_COMMANDS.join("|")})\\b(?=[ \\t]+(?:[A-Za-z_\\[]|-?\\d))`,
        end: "(?=$|[{}]|\\bStencil\\b)",
        beginCaptures: captured("keyword.other.shaderlab"),
        patterns: values(RENDER_STATE_COMMANDS),
      },
      // Its `Pass` is the stencil operation (`Pass Replace`), not a SubShader pass.
      stencil: {
        begin: "\\b(Stencil)\\b",
        end: "\\}",
        beginCaptures: captured("keyword.other.shaderlab"),
        patterns: values(STENCIL_COMMANDS),
      },
      // `[HDR]`, `[Toggle(_KW)]` before a property; `[_Cull]` for a property's value.
      attributes: {
        patterns: [
          drawer("Header|Tooltip", [], "string.unquoted.attribute.shaderlab"),
          drawer("Toggle|ToggleOff|MaterialToggle", [{ name: "entity.name.function.preprocessor.shaderlab", match: "\\b[A-Za-z_]\\w*" }]),
          // `[Enum(UnityEngine.Rendering.CullMode)]` names a C# enum, `[Enum(Off, 0, On, 1)]` lists names and values.
          drawer("Enum", [
            { name: "entity.name.namespace.shaderlab", match: "\\b[A-Za-z_]\\w*(?=\\s*\\.)" },
            { name: "entity.name.type.enum.shaderlab", match: "(?<=[.+])[A-Za-z_]\\w*|(?<=\\()[A-Za-z_]\\w*(?=\\s*[)+])" },
            { name: "variable.other.enummember.shaderlab", match: "\\b[A-Za-z_]\\w*" },
          ]),
          drawer("KeywordEnum", [{ name: "variable.other.enummember.shaderlab", match: "\\b[A-Za-z_]\\w*" }]),
          // The others, a project's own drawers among them.
          drawer("[A-Za-z_]\\w*", []),
          { match: `(\\[)\\s*(${words(shaderlab.propertyAttributes)})`, captures: { 2: { name: "entity.other.attribute-name.shaderlab" } } },
          { include: "#property-reference" },
        ],
      },
      // `_BaseMap ("Albedo", 2D)`: the server's semantic tokens leave ShaderLab to the grammar.
      property: {
        patterns: [
          { name: "variable.other.property.shaderlab", match: '\\b[A-Za-z_]\\w*(?=\\s*\\(\\s*")' },
          { match: `(,)\\s*((?i:${words(PROPERTY_TYPES)}))`, captures: { 2: { name: "support.type.shaderlab" } } },
        ],
      },
      "property-reference": { match: "(\\[)\\s*([A-Za-z_]\\w*)\\s*(\\])", captures: { 2: { name: "variable.other.property.shaderlab" } } },
    },
  };
}
