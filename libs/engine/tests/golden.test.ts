// Golden cases for go-to-definition / hover / variant behaviour.
// All cases are real assertions now; the "other variant" notice is covered
// in services.test.ts. Lines are found by their text (packageLineWith).

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SourceFile } from "../../src/analysis-core/text/source-file";
import { createIncludeResolver, PACKAGE_SOURCE_DIRS } from "../../src/analysis-core/preprocess/include-resolver";
import { preprocessUnityPass, UNITY_PLATFORM_IDS, unityPlatformSource } from "../../src/analysis-core/unit/unity-pass-unit";
import { parseHlsl } from "../../src/analysis-core/hlsl/parser";
import { bindMacros, bindUnit, tokenLocation } from "../../src/analysis-core/bind/binder";
import { parseKeywordGroups } from "../../src/analysis-core/profile/build-profile";
import { packageLineWith as lineWith } from "../../src/lib/package-lines";

const LIT_INPUT = "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl";
const LIT_FORWARD = "Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl";
const REALTIME_LIGHTS = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/RealtimeLights.hlsl";
const INPUT = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Input.hlsl";
const COMMON = "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl";

const DIRS = PACKAGE_SOURCE_DIRS;
const files = new Map<string, SourceFile | null>();
const load = (id: string): SourceFile | null => {
  if (files.has(id)) return files.get(id)!;
  const root = Object.keys(DIRS).find((a) => id.startsWith(`${a}/`));
  const abs = root ? path.join(process.cwd(), DIRS[root], id.slice(root.length + 1)) : "";
  const file = root && fs.existsSync(abs) ? new SourceFile(id, fs.readFileSync(abs, "utf8")) : null;
  files.set(id, file);
  return file;
};

// Lit ForwardLit, fragment, default profile: preprocess + parse + bind.
const analyzeLitForward = (platform: string, extraDefines: Record<string, string> = {}) => {
  const unit = preprocessUnityPass({
    file: load("Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader")!, subShaderIndex: 0, passIndex: 0, platform, stage: "fragment", keywords: [], extraDefines,
    resolveInclude: createIncludeResolver({ exists: (id) => load(id) !== null }), loadFile: load,
  })!;
  const ast = parseHlsl(unit.result.tokens);
  const bound = bindUnit(ast, unit.result.tokens);
  const macros = bindMacros(unit.result);
  return { tokens: unit.result.tokens, bound, macros, result: unit.result };
};
const litForward = analyzeLitForward("d3d");
const litForwardMobile = analyzeLitForward("gles3");

const isInactive = (unit: ReturnType<typeof analyzeLitForward>, fileId: string, line: number) =>
  (unit.result.inactiveRanges.get(fileId) ?? []).some((r) => line >= r.startLine && line <= r.endLine);

const where = (loc: { fileId: string; start: number }) => `${loc.fileId}:${load(loc.fileId)!.lineOf(loc.start)}`;

// Occurrence of identifier `name` spelled on fileId:line (role filter optional).
function occurrenceAt(unit: ReturnType<typeof analyzeLitForward>, fileId: string, line: number, name: string, role?: string) {
  return unit.bound.occurrences.find((o) => {
    const t = unit.tokens[o.token];
    return (role ? o.role === role : o.role !== "decl") && t.text === name && t.fileId === fileId && load(fileId)!.lineOf(t.start) === line;
  });
}

// Go-to-definition at the first identifier `name` spelled on `fileId:line`.
function definitionAt(fileId: string, line: number, name: string): string | null {
  const { tokens, bound } = litForward;
  const occurrence = bound.occurrences.find((o) => {
    const t = tokens[o.token];
    return o.role !== "decl" && t.text === name && t.fileId === fileId && load(fileId)!.lineOf(t.start) === line;
  });
  if (!occurrence) return null;
  const symbol = bound.symbols.get(occurrence.symbolId)!;
  return `${symbol.location.fileId}:${load(symbol.location.fileId)!.lineOf(symbol.location.start)}`;
}

test("golden: function call -> definition (InitializeStandardLitSurfaceData)", () => {
  assert.equal(definitionAt(LIT_FORWARD, lineWith(LIT_FORWARD, "InitializeStandardLitSurfaceData("), "InitializeStandardLitSurfaceData"),
    `${LIT_INPUT}:${lineWith(LIT_INPUT, "void InitializeStandardLitSurfaceData(")}`);
});

test("golden: texture declared by macro (_BaseMap -> TEXTURE2D(_BaseMap))", () => {
  assert.equal(definitionAt(LIT_INPUT, lineWith(LIT_INPUT, "SAMPLE_TEXTURE2D(_BaseMap"), "_BaseMap"), `${LIT_INPUT}:${lineWith(LIT_INPUT, "TEXTURE2D(_BaseMap);")}`);
  void tokenLocation;
});

test("golden: macro name -> its #define (TEXTURE2D_ARGS)", () => {
  const { macros } = litForward;
  const file = load("Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lightmaps.hlsl")!;
  const line = lineWith(file.fileId, "TEXTURE2D_ARGS(unity_DynamicLightmap");
  const use = macros.occurrences.find((o) => o.role === "use" && o.location.fileId === file.fileId && file.lineOf(o.location.start) === line
    && file.text.slice(o.location.start, o.location.end) === "TEXTURE2D_ARGS");
  assert.ok(use?.symbolId, "TEXTURE2D_ARGS use not found");
  const def = macros.symbols.get(use!.symbolId!)!;
  const defFile = load(def.location.fileId)!;
  assert.ok(defFile.lineText(defFile.lineOf(def.location.start)).replace(/\s+/g, " ").startsWith("#define TEXTURE2D_ARGS("));
});

test("golden: struct field (inputData.positionWS -> InputData.positionWS)", () => {
  const o = occurrenceAt(litForward, LIT_FORWARD, lineWith(LIT_FORWARD, "inputData.positionWS = "), "positionWS", "write");
  assert.ok(o, "member occurrence not bound");
  const field = litForward.bound.symbols.get(o!.symbolId)!;
  assert.equal(field.kind, "field");
  assert.equal(where(field.location), `${INPUT}:${lineWith(INPUT, /^\s*float3\s+positionWS;/)}`); // the first, InputData's
});

test("golden: semantic field (input.positionOS -> Attributes.positionOS : POSITION)", () => {
  const o = occurrenceAt(litForward, LIT_FORWARD, lineWith(LIT_FORWARD, "(input.positionOS"), "positionOS");
  assert.ok(o, "member occurrence not bound");
  assert.equal(where(litForward.bound.symbols.get(o!.symbolId)!.location), `${LIT_FORWARD}:${lineWith(LIT_FORWARD, ": POSITION;")}`);
});

test("golden: overloads by arity/types (GetMainLight)", () => {
  const target = (file: string, line: number) => {
    const o = occurrenceAt(litForward, file, line, "GetMainLight", "call");
    return o ? where(litForward.bound.symbols.get(o.symbolId)!.location) : null;
  };
  const definition = (text: string) => `${REALTIME_LIGHTS}:${lineWith(REALTIME_LIGHTS, text)}`;
  assert.equal(target(REALTIME_LIGHTS, lineWith(REALTIME_LIGHTS, "= GetMainLight();")), definition("Light GetMainLight()"));
  // A prototype of the same signature in RealtimeLights.deprecated.hlsl comes first; the call goes to the definition.
  assert.equal(target(REALTIME_LIGHTS, lineWith(REALTIME_LIGHTS, "= GetMainLight(inputData.shadowCoord, inputData.positionWS, shadowMask,")),
    definition("Light GetMainLight(float4 shadowCoord, float3 positionWS, half4 shadowMask, bool"));
  const lighting = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl";
  assert.equal(target(lighting, lineWith(lighting, "= GetMainLight(inputData, shadowMask, aoFactor,")),
    definition("Light GetMainLight(InputData inputData, half4 shadowMask, AmbientOcclusionFactor aoFactor, bool"));
});

test("golden: swizzle type (albedoAlpha.a is half)", () => {
  const { tokens, bound } = litForward;
  const file = load(LIT_INPUT)!;
  const line = lineWith(LIT_INPUT, "albedoAlpha.a");
  const entry = [...bound.tokenTypes].find(([i]) => tokens[i].text === "a" && tokens[i].fileId === file.fileId && file.lineOf(tokens[i].start) === line);
  assert.equal(entry?.[1].key, "half");
});

test("golden: object method (SAMPLE_TEXTURE2D -> Texture2D.SampleBias returns float4)", () => {
  // URP maps SAMPLE_TEXTURE2D to SampleBias(sampler, uv, _GlobalMipBias.x)
  const { tokens, bound } = litForward;
  const entry = [...bound.tokenTypes].find(([i]) => tokens[i].text === "SampleBias" && tokens[i].expansion?.fileId === LIT_INPUT);
  assert.equal(entry?.[1].key, "float4");
});

test("golden: real alias follows the platform (real3 v2 in CommonLighting.hlsl)", () => {
  const typeOf = (unit: ReturnType<typeof analyzeLitForward>) => {
    const file = "Packages/com.unity.render-pipelines.core/ShaderLibrary/CommonLighting.hlsl";
    const o = occurrenceAt(unit, file, lineWith(file, "real3 v2 = v * v;"), "v2", "decl");
    return o ? unit.bound.symbols.get(o.symbolId)!.type.key : null;
  };
  assert.equal(typeOf(litForward), "float3"); // desktop: REAL_IS_HALF 0
  // mobile: REAL_IS_HALF 1 -> real = half, and Common.hlsl maps half to min16float
  assert.equal(typeOf(analyzeLitForward("gles3")), "min16float3");
});

test("golden: include literal -> target file", () => {
  const inc = litForward.result.includes.find((i) => i.fromFileId === LIT_FORWARD && i.line === lineWith(LIT_FORWARD, "ShaderLibrary/Lighting.hlsl\""));
  assert.equal(inc?.literal, "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl");
  assert.equal(inc?.targetFileId, "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl");
});

test("golden: REAL_IS_HALF branch per platform (Common.hlsl #if REAL_IS_HALF)", () => {
  const line = lineWith(COMMON, "#define half min16float");
  assert.equal(isInactive(litForward, COMMON, line), true); // d3d: REAL_IS_HALF 0
  assert.equal(isInactive(litForwardMobile, COMMON, line), false); // gles3: REAL_IS_HALF 1
});

test("golden: #if comparisons use macro values (Input.hlsl #if MAX_VISIBLE_LIGHTS <= 16)", () => {
  // desktop: MAX_VISIBLE_LIGHTS = 256; Android GLES3 (SHADER_API_MOBILE + SHADER_API_GLES30, measured): 16;
  // other mobile (Vulkan Android): 32
  const vulkanAndroid = analyzeLitForward("vulkan-android");
  const upTo16 = lineWith(INPUT, "#if MAX_VISIBLE_LIGHTS <= 16") + 1;
  const upTo32 = lineWith(INPUT, "#elif MAX_VISIBLE_LIGHTS <= 32") + 1;
  assert.equal(isInactive(litForward, INPUT, upTo16), true);
  assert.equal(isInactive(litForwardMobile, INPUT, upTo16), false);
  assert.equal(isInactive(vulkanAndroid, INPUT, upTo16), true);
  assert.equal(isInactive(litForward, INPUT, upTo32), true);
  assert.equal(isInactive(litForwardMobile, INPUT, upTo32), true);
  assert.equal(isInactive(vulkanAndroid, INPUT, upTo32), false);
});

test("golden: inactive branch and overload by variant (DistanceAttenuation, UNITY_PLATFORM_META_QUEST)", () => {
  const file = REALTIME_LIGHTS;
  const target = (unit: ReturnType<typeof analyzeLitForward>, line: number) => {
    const o = occurrenceAt(unit, file, line, "DistanceAttenuation", "call");
    return o ? where(unit.bound.symbols.get(o.symbolId)!.location) : null;
  };
  const questCall = lineWith(file, "DistanceAttenuation(distanceSqr, distanceAndSpotAttenuation.xy, distRsqrt)");
  const call = lineWith(file, "DistanceAttenuation(distanceSqr, distanceAndSpotAttenuation.xy);");
  // default profile: the Quest call sits in an inactive branch and binds nothing
  assert.equal(isInactive(litForward, file, questCall), true);
  assert.equal(target(litForward, questCall), null);
  assert.equal(target(litForward, call), `${file}:${lineWith(file, "float DistanceAttenuation(float distanceSqr, half2 distanceAttenuation)")}`);
  const quest = analyzeLitForward("vulkan-quest");
  assert.equal(target(quest, questCall), `${file}:${lineWith(file, "float DistanceAttenuation(float distanceSqr, half2 distanceAttenuation, float distRsqrt)")}`);
  assert.equal(target(quest, call), null);
});

test("golden: every platform (measured and inferred) preprocesses and parses Lit ForwardLit cleanly", () => {
  for (const platform of UNITY_PLATFORM_IDS) {
    const unit = analyzeLitForward(platform);
    assert.deepEqual(unit.result.diagnostics.map((d) => d.message), [], `${platform} (${unityPlatformSource(platform)}) preprocess`);
    assert.equal(parseHlsl(unit.result.tokens).errors.length, 0, `${platform} parse`);
  }
  // Consoles: Core's Common.hlsl includes a licensed API header; Core's D3D11.hlsl stands in.
  const ps5 = analyzeLitForward("ps5");
  assert.ok(ps5.result.includes.some((i) => i.literal === "UnityPlatforms/PS5/ShaderLibrary/API/PSSL.hlsl" && i.targetFileId === "Packages/com.unity.render-pipelines.core/ShaderLibrary/API/D3D11.hlsl"), "ps5 reads the D3D11.hlsl stand-in");
  assert.equal(isInactive(ps5, COMMON, lineWith(COMMON, "ShaderLibrary/API/D3D11.hlsl\"")), true); // the SHADER_API_D3D11 branch is skipped
});

test("golden: keyword group exclusivity on real Lit pragmas", () => {
  const groups = parseKeywordGroups(litForward.result.pragmas);
  const shadows = groups.find((g) => g.options.includes("_MAIN_LIGHT_SHADOWS"));
  assert.ok(shadows?.options.includes("_MAIN_LIGHT_SHADOWS_CASCADE"), "both main-light shadow modes are options of one group");
});
