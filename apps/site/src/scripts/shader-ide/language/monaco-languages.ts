import type { languages } from "monaco-editor";
import type { UnityLanguageCatalog } from "./catalog";
import { intrinsicNames } from "../../../analysis-core/types/builtins";

type MonacoLike = typeof import("monaco-editor");

export const SHADER_IDE_THEME = "shader-ide-dark";
export type ShaderThemeOptions = {
  dimInactiveSemanticTokens?: boolean;
};

// VS Code Dark+ baseline palette (Monaco `vs-dark` compatible).
const VSC_DARK_PLUS = {
  keyword: "C586C0",
  type: "4EC9B0",
  function: "DCDCAA",
  variable: "9CDCFE",
  string: "CE9178",
  number: "B5CEA8",
  comment: "6A9955",
  constant: "569CD6",
};

// ShaderLab render-state grammar. The catalog lists command names only; these
// say which commands take values on the rest of their line, and what a
// `Stencil { ... }` block holds. Inside Stencil, `Pass` is the stencil
// operation command (`Pass Keep`), not the SubShader `Pass` block.
const SHADERLAB_RENDER_STATE_COMMANDS = [
  "Cull",
  "ZClip",
  "ZTest",
  "ZWrite",
  "Offset",
  "Blend",
  "BlendOp",
  "AlphaToMask",
  "Conservative",
  "ColorMask",
];

const SHADERLAB_STENCIL_COMMANDS = [
  "Ref",
  "ReadMask",
  "WriteMask",
  ...["Comp", "Pass", "Fail", "ZFail"].flatMap((command) => [command, `${command}Back`, `${command}Front`]),
];

const DEFAULT_THEME_OPTIONS: Required<ShaderThemeOptions> = {
  dimInactiveSemanticTokens: false,
};

// Inactive preprocessor code: gray, with a hint of the kind's hue.
const INACTIVE_SEMANTIC_COLORS: Record<string, string> = {
  type: "6c8a84",
  struct: "6c8a84",
  function: "8a8a6c",
  method: "8a8a6c",
  variable: "75879a",
  parameter: "75879a",
  property: "75879a",
  macro: "737a9e",
};

// A macro or keyword that is off in the current profile: the
// macro hue, dimmed, so it reads as a known name that is not defined here.
const DISABLED_MACRO_COLOR = "8a6d88";

const HLSL_DECLARATION_KEYWORDS = ["cbuffer", "struct", "typedef", "namespace", "true", "false"];

const HLSL_SCALAR_BASES = [
  "bool",
  "int",
  "uint",
  "half",
  "float",
  "double",
  "real",
  "min16float",
  "min16int",
  "min16uint",
  "min10float",
  "snorm",
  "unorm",
];

function ensureLanguage(monaco: MonacoLike, id: string): void {
  const has = monaco.languages.getLanguages().some((item) => item.id === id);
  if (!has) {
    monaco.languages.register({ id });
  }
}

function unique(values: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const normalized = String(value || "").trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

// The rest of a render-state command line and the body of a Stencil block:
// commands, their values (`Off`, `SrcAlpha`, `NotEqual`, `Keep`, `RGB`, ...),
// numbers and `[_Property]` references.
function renderStateValueRules(commandsKey: "@renderStateCommands" | "@stencilCommands"): languages.IMonarchLanguageRule[] {
  return [
    [/[ \t]+/, "white"],
    [/\/\/.*$/, "comment"],
    [/\/\*/, "comment", "@comment"],
    [/(\[)(\s*)([A-Za-z_][\w]*)(\s*)(\])/, ["delimiter", "white", "variable.property", "white", "delimiter"]],
    [/-?\d+(?:\.\d+)?/, "number"],
    [/,/, "delimiter"],
    [/[A-Za-z_][\w]*/, { cases: { [commandsKey]: "keyword.render-state", "@default": "constant.render-state" } }],
  ];
}

export function createShaderTokenProvider(
  catalog: UnityLanguageCatalog,
  languageId: "hlsl" | "shaderlab",
): languages.IMonarchLanguage {
  const hlslKeywords = unique([
    ...catalog.keywords.hlsl.core,
    ...catalog.keywords.hlsl.qualifiers,
    ...catalog.keywords.hlsl.interpolation,
    ...HLSL_DECLARATION_KEYWORDS,
  ]);
  const shaderlabKeywords = unique([
    ...catalog.keywords.shaderlab.commands,
    ...catalog.keywords.shaderlab.propertyAttributes,
  ]);
  const keywords = languageId === "shaderlab" ? unique([...shaderlabKeywords, ...hlslKeywords]) : hlslKeywords;
  const types = unique(catalog.keywords.hlsl.types);
  const attributes = catalog.keywords.hlsl.attributes.map((item) => item.toLowerCase());
  const semantics = catalog.keywords.semantics;
  const pragmas = catalog.keywords.pragmaDirectives.map((item) => item.toLowerCase());
  const propertyAttributes = catalog.keywords.shaderlab.propertyAttributes;
  // The intrinsics the analyzer knows (return types and signatures), so a name the grammar colors as one also has a hover and signature help.
  const intrinsics = intrinsicNames();
  // Catalog can be incomplete for generated variants, so keep type fallback patterns in tokenizer.
  const scalarBasePattern = `(?:${unique(HLSL_SCALAR_BASES).join("|")})`;
  const vectorMatrixPattern = `${scalarBasePattern}(?:[2-4](?:x[2-4])?)`;
  const resourceTypePattern = String.raw`(?:Texture(?:1D|1DArray|2D|2DArray|2DMS|2DMSArray|3D|Cube|CubeArray)|RWTexture(?:1D|1DArray|2D|2DArray|3D)|Buffer|RWBuffer|ByteAddressBuffer|RWByteAddressBuffer|StructuredBuffer|RWStructuredBuffer|AppendStructuredBuffer|ConsumeStructuredBuffer|InputPatch|OutputPatch|PointStream|LineStream|TriangleStream|RasterizerOrderedTexture(?:1D|1DArray|2D|2DArray|3D)|RasterizerOrderedBuffer|RasterizerOrderedByteAddressBuffer|RasterizerOrderedStructuredBuffer)`;
  // ShaderLab only. A render-state command followed by a value (`ZTest
  // NotEqual`, `Offset -1, -1`, `ZWrite [_ZWrite]`) tokenizes the rest of its
  // line as values; `Stencil` (then `{`, here or on the next line) opens the
  // Stencil block state, closed by its `}`.
  const renderStateCommandPattern = `(?:${SHADERLAB_RENDER_STATE_COMMANDS.join("|")})`;
  const shaderlabRootRules: languages.IMonarchLanguageRule[] =
    languageId === "shaderlab"
      ? [
          [
            new RegExp(String.raw`\b${renderStateCommandPattern}\b(?=[ \t]+(?:[A-Za-z_\[]|-?\d))`),
            { token: "keyword.render-state", next: "@renderState" },
          ],
          [/\bStencil\b(?=\s*(?:\{|$))/, { token: "keyword.render-state", next: "@stencil" }],
        ]
      : [];
  const shaderlabStates: Record<string, languages.IMonarchLanguageRule[]> =
    languageId === "shaderlab"
      ? {
          renderState: [
            // The values end with the line, or before a brace (`Pass { Cull Off }`)
            // or a Stencil block on the same line; root takes over from there.
            [/^/, { token: "", next: "@pop" }],
            [/(?=[{}]|Stencil\b)/, { token: "", next: "@pop" }],
            ...renderStateValueRules("@renderStateCommands"),
            [/(?=.)/, { token: "", next: "@pop" }],
          ],
          stencil: [
            [/\{/, "@brackets"],
            [/\}/, { token: "@brackets", next: "@pop" }],
            ...renderStateValueRules("@stencilCommands"),
          ],
        }
      : {};

  return {
    defaultToken: "",
    tokenPostfix: ".shader",
    keywords,
    types,
    attributes,
    semantics,
    pragmas,
    propertyAttributes,
    intrinsics,
    renderStateCommands: SHADERLAB_RENDER_STATE_COMMANDS,
    stencilCommands: SHADERLAB_STENCIL_COMMANDS,
    tokenizer: {
      root: [
        ...shaderlabRootRules,
        // Tokenize #define prefix only, so the replacement expression keeps normal lexical coloring.
        [
          /^(\s*#\s*define)(\s+)([A-Za-z_][A-Za-z0-9_]*)/,
          ["keyword.preprocessor", "white", "identifier.macro"],
        ],
        [
          /^(\s*#\s*pragma)(\s+)([A-Za-z_][A-Za-z0-9_]*)/,
          [
            "keyword.preprocessor",
            "white",
            { cases: { "@pragmas": "keyword.directive", "@default": "identifier.directive" } },
          ],
        ],
        [
          /^(\s*#\s*include(?:_with_pragmas)?)(\s+)(\"[^\"]*\")/,
          ["keyword.preprocessor", "white", "string.include"],
        ],
        [/^\s*#\s*\w+/, "keyword.preprocessor"],
        [
          /(\[)(\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*(?:\([^\\\]]*\))?)(\s*)(\])/,
          [
            "delimiter",
            "white",
            {
              cases: {
                "@attributes": "keyword.attribute",
                "@propertyAttributes": "keyword.property-attribute",
                "@default": "identifier.attribute",
              },
            },
            "meta.attribute.args",
            "white",
            "delimiter",
          ],
        ],
        [/[{}()[\]]/, "@brackets"],
        [/[<>]/, "@brackets"],
        [/\/\/.*$/, "comment"],
        [/\/\*/, "comment", "@comment"],
        [/"([^"\\]|\\.)*$/, "string.invalid"],
        [/"/, "string", "@string"],
        [/\d+\.\d+([eE][\-+]?\d+)?[fFhH]?/, "number.float"],
        [/0[xX][0-9a-fA-F]+/, "number.hex"],
        [/\d+[uUlL]?/, "number"],
        [new RegExp(String.raw`\b${vectorMatrixPattern}\b`), "type"],
        [/\b(?:float16_t|int16_t|uint16_t|int64_t|uint64_t|dword)\b/, "type"],
        [new RegExp(String.raw`\b${resourceTypePattern}\b`), "type"],
        [/\b(?:sampler|sampler1D|sampler2D|sampler3D|samplerCUBE|SamplerState|SamplerComparisonState)\b/, "type"],
        [
          /(:\s*)([A-Za-z_][A-Za-z0-9_]*)/,
          ["delimiter", { cases: { "@semantics": "identifier.semantic", "@default": "identifier" } }],
        ],
        [/[:;,.]/, "delimiter"],
        // Keep macro coloring conservative to avoid treating all-caps constants as macro identifiers.
        [/\b(?:UNITY_[A-Za-z0-9_]+|SHADER_[A-Za-z0-9_]+)\b/, "identifier.macro"],
        [
          /[A-Za-z_][\w]*(?=\s*\()/,
          {
            cases: {
              "@keywords": "keyword",
              "@types": "type",
              "@intrinsics": "identifier.intrinsic",
              "@default": "identifier.function",
            },
          },
        ],
        [
          /[A-Za-z_][\w]*/,
          {
            cases: {
              "@keywords": "keyword",
              "@types": "type",
              "@intrinsics": "identifier.intrinsic",
              "@default": "identifier",
            },
          },
        ],
      ],
      comment: [
        [/[^/*]+/, "comment"],
        [/\*\//, "comment", "@pop"],
        [/[/*]/, "comment"],
      ],
      string: [
        [/[^\\"]+/, "string"],
        [/\\./, "string.escape"],
        [/"/, "string", "@pop"],
      ],
      ...shaderlabStates,
    },
  };
}

// Hover's code lines (a declaration's title) are a ```hlsl-hover block, so
// Monaco draws them as it draws any code block (editor font, theme colors).
// Monaco colors a code block with its language's tokenizer only, and the
// grammar cannot tell a struct's name from any other name; this language is
// the HLSL grammar with the analyzer's type spans of the line laid over it.
export const HOVER_CODE_LANGUAGE = "hlsl-hover";
type TypeSpans = ReadonlyArray<readonly [number, number]>;
const hoverLineTypes = new Map<string, TypeSpans>();

/** The type spans ([start, length]) of the code lines of the hover being shown. */
export function setHoverCodeTypes(lines: ReadonlyArray<{ text: string; types: TypeSpans }>): void {
  hoverLineTypes.clear();
  for (const line of lines) hoverLineTypes.set(line.text, line.types);
}

function registerHoverCodeLanguage(monaco: MonacoLike): void {
  ensureLanguage(monaco, HOVER_CODE_LANGUAGE);
  const state: languages.IState = { clone: () => state, equals: () => true };
  monaco.languages.setTokensProvider(HOVER_CODE_LANGUAGE, {
    getInitialState: () => state,
    tokenize: (line) => {
      const scopes: string[] = new Array(line.length).fill("");
      const grammar = monaco.editor.tokenize(line, "hlsl")[0] ?? [];
      grammar.forEach((token, i) => scopes.fill(token.type, token.offset, grammar[i + 1]?.offset ?? line.length));
      for (const [start, length] of hoverLineTypes.get(line) ?? []) scopes.fill("type", start, start + length);
      const tokens: languages.IToken[] = [];
      scopes.forEach((scope, i) => { if (i === 0 || scope !== scopes[i - 1]) tokens.push({ startIndex: i, scopes: scope }); });
      return { tokens, endState: state };
    },
  });
}

export function registerShaderLanguages(
  monaco: MonacoLike,
  catalog: UnityLanguageCatalog,
  options?: ShaderThemeOptions,
): void {
  const resolvedThemeOptions: Required<ShaderThemeOptions> = {
    ...DEFAULT_THEME_OPTIONS,
    ...(options || {}),
  };
  ensureLanguage(monaco, "hlsl");
  ensureLanguage(monaco, "shaderlab");

  monaco.languages.setMonarchTokensProvider("hlsl", createShaderTokenProvider(catalog, "hlsl"));
  monaco.languages.setMonarchTokensProvider("shaderlab", createShaderTokenProvider(catalog, "shaderlab"));
  registerHoverCodeLanguage(monaco);

  monaco.editor.defineTheme(SHADER_IDE_THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: VSC_DARK_PLUS.comment },
      { token: "keyword", foreground: VSC_DARK_PLUS.keyword },
      { token: "keyword.preprocessor", foreground: VSC_DARK_PLUS.keyword },
      { token: "keyword.directive", foreground: VSC_DARK_PLUS.keyword },
      { token: "keyword.attribute", foreground: VSC_DARK_PLUS.keyword },
      { token: "keyword.property-attribute", foreground: VSC_DARK_PLUS.keyword },
      { token: "keyword.render-state", foreground: VSC_DARK_PLUS.keyword },
      { token: "constant.render-state", foreground: VSC_DARK_PLUS.constant },
      { token: "variable.property", foreground: VSC_DARK_PLUS.variable },
      { token: "type", foreground: VSC_DARK_PLUS.type },
      { token: "identifier.intrinsic", foreground: VSC_DARK_PLUS.function },
      { token: "identifier.function", foreground: VSC_DARK_PLUS.function },
      { token: "identifier.attribute", foreground: VSC_DARK_PLUS.variable },
      { token: "identifier.semantic", foreground: VSC_DARK_PLUS.variable },
      { token: "identifier.macro", foreground: VSC_DARK_PLUS.keyword },
      { token: "string", foreground: VSC_DARK_PLUS.string },
      { token: "string.include", foreground: VSC_DARK_PLUS.string },
      { token: "meta.attribute.args", foreground: VSC_DARK_PLUS.string },
      { token: "number", foreground: VSC_DARK_PLUS.number },
      { token: "number.float", foreground: VSC_DARK_PLUS.number },
      { token: "number.hex", foreground: VSC_DARK_PLUS.number },
      // Semantic token types (analysis-core SEMANTIC_LEGEND). Monaco's standalone
      // theme styles semantic tokens from these rules alone ("type.modifier"
      // matching); it does not read VS Code's `semanticTokenColors`.
      { token: "type", foreground: VSC_DARK_PLUS.type },
      { token: "struct", foreground: VSC_DARK_PLUS.type },
      { token: "function", foreground: VSC_DARK_PLUS.function },
      { token: "method", foreground: VSC_DARK_PLUS.function },
      { token: "variable", foreground: VSC_DARK_PLUS.variable },
      { token: "parameter", foreground: VSC_DARK_PLUS.variable },
      { token: "property", foreground: VSC_DARK_PLUS.variable },
      { token: "macro", foreground: VSC_DARK_PLUS.keyword },
      ...(resolvedThemeOptions.dimInactiveSemanticTokens
        ? [
            ...Object.entries(INACTIVE_SEMANTIC_COLORS).map(([type, color]) => ({ token: `${type}.inactive`, foreground: color })),
            { token: "macro.disabled", foreground: DISABLED_MACRO_COLOR },
          ]
        : []),
    ],
    colors: {},
  });
  monaco.editor.setTheme(SHADER_IDE_THEME);
}
