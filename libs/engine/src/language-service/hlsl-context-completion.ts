import catalog from "../../data/unity-language-catalog.json" with { type: "json" };
import { scopeAt } from "../bind/binder";
import { fileTokens } from "../lexer/lexer";
import { parseKeywordGroups } from "../profile/build-profile";
import type { UnitServices } from "../services/services";
import { isShaderFile } from "../shaderlab/shaderlab-parser";
import type { SourceFile } from "../text/source-file";
import { prefixItems, type CompletionItem } from "./completion";

const SEMANTICS = [...new Map([...catalog.keywords.semantics, "COLOR1",
  ...Array.from({ length: 16 }, (_, i) => "TEXCOORD" + i),
  ...Array.from({ length: 8 }, (_, i) => "SV_Target" + i),
].reverse().map((name) => [name.toLowerCase(), name])).values()];

export function semanticCompletions(services: UnitServices, file: SourceFile, line: number, col: number): CompletionItem[] | undefined {
  const text = file.lineText(line);
  const hit = /:\s*(\w*)$/.exec(text.slice(0, col - 1));
  if (!hit) return;
  const offset = file.lineStartOffset(line) + hit.index;
  const { ast, result } = services.unit;
  const site = ast.semanticSites.find(({ colon }) => {
    const token = result.tokens[colon];
    return !token.expansion && token.fileId === file.fileId && token.start === offset;
  });
  if (!site) return;
  const dxrSemantic = /^sv_(?:raypayload|intersectionattributes)$/i;
  if (services.unit.rayTracing && site.role === "parameter") {
    return prefixItems(SEMANTICS, "value", hit[1], /^\w*/.exec(text.slice(col - 1))![0], col,
      (name) => dxrSemantic.test(name) ? 0 : 1);
  }
  const stages = new Set(result.pragmas.flatMap((pragma) => {
    const [stage, entry] = pragma.text.split(/\s+/);
    return pragma.honored && entry === site.owner ? [stage] : [];
  }));
  const fragmentReturn = site.role === "return" && stages.has("fragment");
  const preferred = site.role === "return"
    ? fragmentReturn ? /^sv_(?:depth|coverage)/i : /^sv_position$/i
    : stages.has("fragment") ? /^sv_(?:position|isfrontface|sampleindex)|^texcoord/i
    : stages.has("kernel") ? /^sv_(?:dispatchthreadid|groupid|groupindex|groupthreadid)$/i
    : /^(?:position|normal|tangent|texcoord|color|sv_vertexid|sv_instanceid)/i;
  return prefixItems(SEMANTICS.filter((name) => !dxrSemantic.test(name)), "value", hit[1], /^\w*/.exec(text.slice(col - 1))![0], col,
    (name) => (fragmentReturn && /^sv_target/i.test(name)) ? 0 : preferred.test(name) ? 1 : 2);
}

export function snippet(label: string, text: string, col: number, endCol = col): CompletionItem {
  return { label, kind: "snippet", detail: "", sortText: "9" + label, snippet: true,
    edit: { startCol: col, endCol, text } };
}

const MAIN_LIGHT_KEYWORDS = `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
#pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
$0`;
const ADDITIONAL_LIGHT_KEYWORDS = `#pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX
#pragma multi_compile_fragment _ _ADDITIONAL_LIGHTS
#pragma multi_compile_fragment _ _ADDITIONAL_LIGHT_SHADOWS
#pragma multi_compile_fragment _ _CLUSTER_LIGHT_LOOP
$0`;
const VERTEX_STRUCTS = `struct Attributes
{
    float4 positionOS : POSITION;
    float3 normalOS : NORMAL;
    float2 uv : TEXCOORD0;
};

struct Varyings
{
    float4 positionCS : SV_POSITION;
    float2 uv : TEXCOORD0;
    float3 positionWS : TEXCOORD1;
    float3 normalWS : TEXCOORD2;
};
$0`;
// URP's loop macro reads `inputData` by that name when lights are clustered,
// where the directional lights beyond the main one are not in the clusters.
const INPUT_DATA = `InputData inputData = (InputData)0;
inputData.positionWS = \${1:input.positionWS};
inputData.normalizedScreenSpaceUV = GetNormalizedScreenSpaceUV(\${2:input.positionCS});
`;
const ADDITIONAL_LIGHTS = `#if defined(_ADDITIONAL_LIGHTS)
#if USE_CLUSTER_LIGHT_LOOP
[loop] for (uint lightIndex = 0; lightIndex < min(URP_FP_DIRECTIONAL_LIGHTS_COUNT, MAX_VISIBLE_LIGHTS); lightIndex++)
{
    Light light = GetAdditionalLight(lightIndex, inputData.positionWS, half4(1, 1, 1, 1), true);
    \${3:color += light.color * light.distanceAttenuation * light.shadowAttenuation;}
}
#endif
uint lightCount = GetAdditionalLightsCount();
LIGHT_LOOP_BEGIN(lightCount)
    Light light = GetAdditionalLight(lightIndex, inputData.positionWS, half4(1, 1, 1, 1), true);
    $3
LIGHT_LOOP_END
#endif
$0`;

export function hlslSnippets(services: UnitServices, file: SourceFile, line: number, cursorCol: number): CompletionItem[] {
  // On a line of their own, with at most the start of a name before the cursor.
  const typed = /^(\s*)\w*$/.exec(file.lineText(line));
  if (!typed || cursorCol <= typed[1].length && typed[0].length > typed[1].length) return [];
  const col = Math.min(cursorCol, typed[1].length + 1);
  const offset = file.offsetOf({ line, col });
  const before = services.tokenBefore(file.fileId, offset);
  const { result, bound, ast } = services.unit;
  let priorEnd = 0;
  for (const token of fileTokens(file)) {
    if (token.kind === "eof" || token.end > offset) break;
    priorEnd = token.end;
  }
  const trivia = file.text.slice(priorEnd, offset);
  if (/\/\*(?:(?!\*\/)[\s\S])*$/.test(trivia)) return [];
  const snippets: CompletionItem[] = [];
  const add = (label: string, text: string) => snippets.push(snippet(label, text, col, cursorCol));
  const calls = (name: string) => bound.globals.get(name)?.some(({ kind }) => kind === "function") === true;
  if (scopeAt(bound, before) !== 0) {
    const inBody = ast.decls.some((decl) => decl.kind === "FunctionDecl" && decl.body && decl.body.first <= before && before < decl.body.last);
    if (inBody && result.finalMacros.has("LIGHT_LOOP_BEGIN") && calls("GetAdditionalLightsCount") && calls("GetNormalizedScreenSpaceUV")) {
      const known = services.visibleAt(file.fileId, offset).some(({ name, kind }) => name === "inputData" && kind !== "function");
      add("URP additional lights", (known ? "" : INPUT_DATA) + ADDITIONAL_LIGHTS);
    }
    return snippets;
  }
  if (result.finalMacros.has("CBUFFER_START") && result.finalMacros.has("CBUFFER_END")) {
    add("CBUFFER_START(UnityPerMaterial)", "CBUFFER_START(UnityPerMaterial)\n    $0\nCBUFFER_END");
  }
  if (result.finalMacros.has("TEXTURE2D") && result.finalMacros.has("SAMPLER")) {
    add("TEXTURE2D / SAMPLER", "TEXTURE2D(\${1:_BaseMap});\nSAMPLER(sampler$1);\n$0");
  }
  if (calls("TransformObjectToHClip") && !bound.globals.has("Attributes") && !bound.globals.has("Varyings")) add("struct Attributes / Varyings", VERTEX_STRUCTS);
  // Unity reads the #pragma lines of a header only through #include_with_pragmas.
  if (isShaderFile(file.fileId) && calls("GetMainLight")) {
    const declared = new Set(parseKeywordGroups(result.pragmas.filter(({ honored }) => honored)).flatMap(({ options }) => options));
    if (!declared.has("_MAIN_LIGHT_SHADOWS")) add("#pragma URP main light shadows", MAIN_LIGHT_KEYWORDS);
    if (!declared.has("_ADDITIONAL_LIGHTS")) add("#pragma URP additional lights", ADDITIONAL_LIGHT_KEYWORDS);
  }
  return snippets;
}
