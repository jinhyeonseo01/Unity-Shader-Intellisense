// Analysis hosts of the built-in CGIncludes. The packages ship
// no Built-in pipeline .shader, so without these a built-in header is analyzed
// alone or inside an unrelated URP tool shader. Each pass here includes the
// headers the way Built-in pipeline shaders do and declares their keywords.
// The text is written for this repository (no Unity shader source). They are
// analysis contexts only: not package files, no pages, never compiled by Unity.

import { BUILTIN_INCLUDE_ROOT } from "../preprocess/include-resolver";

export const ANALYSIS_HOST_PREFIX = "<unity>/AnalysisHosts/";

type HostPassSpec = { name: string; lightMode?: string; keywords: string[]; includes: string[] };

const multi = (...groups: string[]) => groups.map((group) => `multi_compile ${group}`);
const feature = (...groups: string[]) => groups.map((group) => `shader_feature_local ${group}`);

const COMMON = ["multi_compile_fog", "multi_compile_instancing"];
const FORWARD_BASE = multi(
  "DIRECTIONAL", "_ SHADOWS_SCREEN", "_ LIGHTMAP_ON", "_ DIRLIGHTMAP_COMBINED",
  "_ DYNAMICLIGHTMAP_ON", "_ LIGHTPROBE_SH", "_ VERTEXLIGHT_ON",
);
const FORWARD_ADD = multi("DIRECTIONAL POINT SPOT DIRECTIONAL_COOKIE POINT_COOKIE", "_ SHADOWS_DEPTH SHADOWS_CUBE", "_ SHADOWS_SOFT");
const MATERIAL = feature(
  "_NORMALMAP", "_ALPHATEST_ON _ALPHABLEND_ON _ALPHAPREMULTIPLY_ON", "_METALLICGLOSSMAP",
  "_DETAIL_MULX2", "_PARALLAXMAP", "_EMISSION",
);
// What Unity includes before a surface shader's own headers.
const SURFACE = ["UnityCG.cginc", "Lighting.cginc", "UnityPBSLighting.cginc"];

// In priority order: a header takes the first of these hosts that includes it.
const HOSTS: ReadonlyArray<[string, HostPassSpec[]]> = [
  ["Standard", [
    { name: "FORWARD", lightMode: "ForwardBase", keywords: [...FORWARD_BASE, ...MATERIAL, ...COMMON], includes: ["UnityStandardCoreForward.cginc"] },
    { name: "FORWARD_DELTA", lightMode: "ForwardAdd", keywords: [...FORWARD_ADD, ...MATERIAL, ...COMMON], includes: ["UnityStandardCoreForward.cginc"] },
    { name: "ShadowCaster", lightMode: "ShadowCaster", keywords: [...multi("SHADOWS_DEPTH SHADOWS_CUBE"), ...MATERIAL], includes: ["UnityStandardShadow.cginc"] },
    { name: "DEFERRED", lightMode: "Deferred", keywords: [...multi("_ UNITY_HDR_ON"), ...FORWARD_BASE, ...MATERIAL], includes: ["UnityStandardCore.cginc"] },
    { name: "META", lightMode: "Meta", keywords: [...multi("_ EDITOR_VISUALIZATION"), ...MATERIAL], includes: ["UnityStandardMeta.cginc"] },
  ]],
  ["UI", [
    { name: "Default", keywords: [...multi("_ UNITY_UI_CLIP_RECT", "_ UNITY_UI_ALPHACLIP"), ...COMMON], includes: ["UnityCG.cginc", "UnityUI.cginc"] },
  ]],
  ["Sprite", [
    { name: "Default", keywords: [...multi("_ PIXELSNAP_ON", "_ ETC1_EXTERNAL_ALPHA"), ...COMMON], includes: ["UnitySprites.cginc"] },
  ]],
  ["Particles", [
    { name: "FORWARD", keywords: [...feature("_NORMALMAP", "_EMISSION", "_FADING_ON", "_REQUIRE_UV2"), ...COMMON], includes: ["UnityStandardParticles.cginc"] },
    { name: "ShadowCaster", keywords: multi("SHADOWS_DEPTH SHADOWS_CUBE"), includes: ["UnityStandardParticleShadow.cginc"] },
    { name: "ScenePickingPass", keywords: [], includes: ["UnityStandardParticleEditor.cginc"] },
  ]],
  ["Terrain", [
    { name: "FORWARD", keywords: [...multi("_ _ALPHATEST_ON"), ...COMMON], includes: [...SURFACE, "TerrainSplatmapCommon.cginc"] },
    { name: "Vegetation", keywords: COMMON, includes: ["UnityCG.cginc", "TerrainEngine.cginc"] },
  ]],
  ["SpeedTree", [
    { name: "FORWARD", keywords: [...multi("GEOM_TYPE_BRANCH GEOM_TYPE_FROND GEOM_TYPE_LEAF GEOM_TYPE_MESH"), ...COMMON], includes: [...SURFACE, "SpeedTreeCommon.cginc"] },
    { name: "SpeedTree8", keywords: [...feature("_WINDQUALITY_BEST"), ...COMMON], includes: [...SURFACE, "SpeedTree8Common.cginc"] },
    { name: "Billboard", keywords: COMMON, includes: [...SURFACE, "SpeedTreeBillboardCommon.cginc"] },
  ]],
  ["Deferred", [
    { name: "Light", keywords: FORWARD_ADD, includes: ["UnityCG.cginc", "UnityDeferredLibrary.cginc"] },
  ]],
];

const shaderText = (name: string, passes: HostPassSpec[]) => [
  `Shader "Hidden/AnalysisHost/${name}"`,
  "{",
  "    SubShader",
  "    {",
  ...passes.flatMap((pass) => [
    "        Pass",
    "        {",
    `            Name "${pass.name}"`,
    ...(pass.lightMode ? [`            Tags { "LightMode" = "${pass.lightMode}" }`] : []),
    "            CGPROGRAM",
    ...pass.keywords.map((keyword) => `            #pragma ${keyword}`),
    ...pass.includes.map((include) => `            #include "${include}"`),
    "            ENDCG",
    "        }",
  ]),
  "    }",
  "}",
  "",
].join("\n");

const BY_FILE_ID = new Map(HOSTS.map(([name, passes], rank) => [
  `${ANALYSIS_HOST_PREFIX}${name}.shader`,
  { rank, text: shaderText(name, passes), includes: [...new Set(passes.flatMap((pass) => pass.includes))] },
]));

export const ANALYSIS_HOST_FILE_IDS: readonly string[] = [...BY_FILE_ID.keys()];

export const isAnalysisHost = (fileId: string): boolean => BY_FILE_ID.has(fileId);

/** Source of an analysis host, or null for any other file. */
export const analysisHostSource = (fileId: string): string | null => BY_FILE_ID.get(fileId)?.text ?? null;

/** Priority of an analysis host (0 first), or null for any other file. */
export const analysisHostRank = (fileId: string): number | null => BY_FILE_ID.get(fileId)?.rank ?? null;

/** Headers an analysis host includes itself (they are not in the index's include graph). */
export const analysisHostIncludes = (fileId: string): string[] =>
  (BY_FILE_ID.get(fileId)?.includes ?? []).map((include) => `${BUILTIN_INCLUDE_ROOT}/${include}`);
