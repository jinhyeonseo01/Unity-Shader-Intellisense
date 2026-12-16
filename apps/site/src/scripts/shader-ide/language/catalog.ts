import type { ViewerManifest } from "../types";
import unityLanguageCatalog from "@clerin/shader-engine/data/unity-language-catalog.json";

export type UnityLanguageCatalog = {
  schemaVersion: string;
  generatedAt: string;
  versionDir: string;
  extensions: {
    fullSemantic: string[];
    phase2: string[];
    tokenOnly: string[];
  };
  keywords: {
    hlsl: {
      core: string[];
      qualifiers: string[];
      types: string[];
      interpolation: string[];
      attributes: string[];
    };
    shaderlab: {
      commands: string[];
      propertyAttributes: string[];
    };
    pragmaDirectives: string[];
    semantics: string[];
  };
  definitions: {
    symbolKinds: string[];
    builtinKinds: string[];
    referenceKinds: string[];
  };
};

function createNumericTypeVariants(base: string): string[] {
  const variants: string[] = [base];
  for (let n = 2; n <= 4; n += 1) {
    variants.push(`${base}${n}`);
  }
  for (let rows = 2; rows <= 4; rows += 1) {
    for (let cols = 2; cols <= 4; cols += 1) {
      variants.push(`${base}${rows}x${cols}`);
    }
  }
  return variants;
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

export const DEFAULT_UNITY_LANGUAGE_CATALOG: UnityLanguageCatalog = {
  schemaVersion: "1.0",
  generatedAt: "1970-01-01T00:00:00.000Z",
  versionDir: "unknown",
  extensions: {
    fullSemantic: [".shader", ".hlsl", ".hlsli", ".cginc", ".compute", ".urtshader"],
    phase2: [".raytrace"],
    tokenOnly: [".shadergraph", ".shadersubgraph"],
  },
  keywords: {
    hlsl: {
      core: [
        "if",
        "else",
        "for",
        "while",
        "do",
        "switch",
        "case",
        "default",
        "break",
        "continue",
        "return",
        "discard",
      ],
      qualifiers: [
        "in",
        "out",
        "inout",
        "uniform",
        "const",
        "static",
        "inline",
        "extern",
        "volatile",
        "groupshared",
        "shared",
        "register",
        "packoffset",
        "row_major",
        "column_major",
        "precise",
      ],
      types: [
        "void",
        ...createNumericTypeVariants("bool"),
        ...createNumericTypeVariants("int"),
        ...createNumericTypeVariants("uint"),
        ...createNumericTypeVariants("half"),
        ...createNumericTypeVariants("float"),
        ...createNumericTypeVariants("double"),
        ...createNumericTypeVariants("real"),
        ...createNumericTypeVariants("min16float"),
        ...createNumericTypeVariants("min16int"),
        ...createNumericTypeVariants("min16uint"),
        ...createNumericTypeVariants("min10float"),
        ...createNumericTypeVariants("snorm"),
        ...createNumericTypeVariants("unorm"),
        "float16_t",
        "int16_t",
        "uint16_t",
        "int64_t",
        "uint64_t",
        "dword",
        "sampler",
        "sampler1D",
        "sampler2D",
        "sampler3D",
        "samplerCUBE",
        "Texture1D",
        "Texture1DArray",
        "Texture2D",
        "Texture2DArray",
        "Texture2DMS",
        "Texture2DMSArray",
        "Texture3D",
        "TextureCube",
        "TextureCubeArray",
        "RWTexture1D",
        "RWTexture1DArray",
        "RWTexture2D",
        "RWTexture2DArray",
        "RWTexture3D",
        "RasterizerOrderedTexture1D",
        "RasterizerOrderedTexture1DArray",
        "RasterizerOrderedTexture2D",
        "RasterizerOrderedTexture2DArray",
        "RasterizerOrderedTexture3D",
        "StructuredBuffer",
        "RWStructuredBuffer",
        "AppendStructuredBuffer",
        "ConsumeStructuredBuffer",
        "Buffer",
        "RWBuffer",
        "ByteAddressBuffer",
        "RWByteAddressBuffer",
        "RasterizerOrderedBuffer",
        "RasterizerOrderedByteAddressBuffer",
        "RasterizerOrderedStructuredBuffer",
        "InputPatch",
        "OutputPatch",
        "PointStream",
        "LineStream",
        "TriangleStream",
        "SamplerState",
        "SamplerComparisonState",
        "cbuffer",
        "struct",
        "typedef",
        "namespace",
      ],
      interpolation: ["centroid", "linear", "noperspective", "nointerpolation", "sample"],
      attributes: [
        "branch",
        "call",
        "flatten",
        "loop",
        "unroll",
        "fastopt",
        "allow_uav_condition",
        "clipplanes",
        "numthreads",
        "earlydepthstencil",
        "domain",
        "outputcontrolpoints",
        "outputtopology",
        "partitioning",
        "patchconstantfunc",
        "maxtessfactor",
        "maxvertexcount",
        "instance",
      ],
    },
    shaderlab: {
      commands: [
        "Shader",
        "Properties",
        "Category",
        "SubShader",
        "Pass",
        "UsePass",
        "GrabPass",
        "Tags",
        "PackageRequirements",
        "LOD",
        "Cull",
        "ZClip",
        "Blend",
        "BlendOp",
        "AlphaToMask",
        "Conservative",
        "ColorMask",
        "ZTest",
        "ZWrite",
        "Offset",
        "Stencil",
        "HLSLINCLUDE",
        "HLSLPROGRAM",
        "ENDHLSL",
        "CGINCLUDE",
        "CGPROGRAM",
        "ENDCG",
        "Fallback",
        "FallBack",
        "CustomEditor",
        "Name",
      ],
      propertyAttributes: [
        "HideInInspector",
        "NoScaleOffset",
        "Normal",
        "Gamma",
        "HDR",
        "NonModifiableTextureData",
        "MainTexture",
        "MainColor",
        "PerRendererData",
        "Toggle",
        "ToggleUI",
        "ToggleOff",
        "KeywordEnum",
        "Enum",
        "PowerSlider",
        "IntRange",
        "Header",
        "Space",
        "MaterialToggle",
        "MaterialEnum",
      ],
    },
    pragmaDirectives: [
      "target",
      "require",
      "vertex",
      "fragment",
      "geometry",
      "hull",
      "domain",
      "kernel",
      "surface",
      "debug",
      "multi_compile",
      "multi_compile_fwdbase",
      "multi_compile_fwdbasealpha",
      "multi_compile_fwdadd",
      "multi_compile_fwdadd_fullshadows",
      "multi_compile_fog",
      "multi_compile_instancing",
      "multi_compile_lightpass",
      "multi_compile_particles",
      "multi_compile_prepassfinal",
      "multi_compile_shadowcaster",
      "multi_compile_shadowcollector",
      "multi_compile_fragment",
      "multi_compile_vertex",
      "multi_compile_local",
      "multi_compile_local_fragment",
      "multi_compile_local_vertex",
      "shader_feature",
      "shader_feature_local",
      "shader_feature_local_fragment",
      "shader_feature_local_vertex",
      "dynamic_branch",
      "dynamic_branch_local",
      "dynamic_branch_local_fragment",
      "dynamic_branch_local_vertex",
      "skip_variants",
      "hardware_tier_variants",
      "only_renderers",
      "exclude_renderers",
      "instancing_options",
      "editor_sync_compilation",
      "once",
      "enable_d3d11_debug_symbols",
      "pssl_target_output_format",
      "skip_optimizations",
      "hlslcc_bytecode_disassembly",
      "disable_fastmath",
      "enable_cbuffer",
      "warning",
      "never_use_dxc",
    ],
    semantics: [
      "SV_Position",
      "SV_POSITION",
      "SV_Target",
      "SV_TARGET",
      "SV_Target0",
      "SV_TARGET0",
      "SV_Target1",
      "SV_TARGET1",
      "SV_Target2",
      "SV_TARGET2",
      "SV_Target3",
      "SV_TARGET3",
      "SV_Depth",
      "SV_DEPTH",
      "SV_VertexID",
      "SV_VERTEXID",
      "SV_InstanceID",
      "SV_INSTANCEID",
      "SV_IsFrontFace",
      "SV_ISFRONTFACE",
      "SV_PrimitiveID",
      "SV_PRIMITIVEID",
      "SV_ClipDistance",
      "SV_CLIPDISTANCE",
      "SV_CullDistance",
      "SV_CULLDISTANCE",
      "SV_Coverage",
      "SV_COVERAGE",
      "SV_InnerCoverage",
      "SV_INNERCOVERAGE",
      "SV_OutputControlPointID",
      "SV_OUTPUTCONTROLPOINTID",
      "SV_InsideTessFactor",
      "SV_INSIDETESSFACTOR",
      "SV_DispatchThreadID",
      "SV_GroupID",
      "SV_GroupThreadID",
      "SV_GroupIndex",
      "SV_SampleIndex",
      "SV_RenderTargetArrayIndex",
      "TEXCOORD0",
      "TEXCOORD1",
      "TEXCOORD2",
      "TEXCOORD3",
      "COLOR",
      "POSITION",
      "NORMAL",
      "TANGENT",
      "BINORMAL",
      "BLENDINDICES",
      "BLENDWEIGHT",
      "VFACE",
      "VPOS",
      "DEPTH",
      "SAMPLE",
      "FOG",
      "PSIZE",
    ],
  },
  definitions: {
    symbolKinds: [
      "function",
      "macro",
      "struct",
      "field",
      "cbuffer",
      "parameter",
      "variable",
      "type-alias",
      "pragma",
      "include",
      "pass",
      "subshader",
      "properties",
      "intrinsic",
      "semantic",
      "unity-macro",
      "unity-shader-variable",
    ],
    builtinKinds: ["intrinsic", "semantic", "unity-macro", "unity-shader-variable"],
    referenceKinds: ["definition", "read", "write", "call", "include", "attribute"],
  },
};

export function normalizeCatalog(input: Partial<UnityLanguageCatalog>, versionDir: string): UnityLanguageCatalog {
  const next: UnityLanguageCatalog = {
    ...DEFAULT_UNITY_LANGUAGE_CATALOG,
    ...input,
    schemaVersion: input.schemaVersion || DEFAULT_UNITY_LANGUAGE_CATALOG.schemaVersion,
    generatedAt: input.generatedAt || DEFAULT_UNITY_LANGUAGE_CATALOG.generatedAt,
    versionDir,
    extensions: {
      fullSemantic: unique(input.extensions?.fullSemantic || DEFAULT_UNITY_LANGUAGE_CATALOG.extensions.fullSemantic),
      phase2: unique(input.extensions?.phase2 || DEFAULT_UNITY_LANGUAGE_CATALOG.extensions.phase2),
      tokenOnly: unique(input.extensions?.tokenOnly || DEFAULT_UNITY_LANGUAGE_CATALOG.extensions.tokenOnly),
    },
    keywords: {
      hlsl: {
        core: unique(input.keywords?.hlsl?.core || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.hlsl.core),
        qualifiers: unique(input.keywords?.hlsl?.qualifiers || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.hlsl.qualifiers),
        types: unique(input.keywords?.hlsl?.types || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.hlsl.types),
        interpolation: unique(
          input.keywords?.hlsl?.interpolation || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.hlsl.interpolation,
        ),
        attributes: unique(input.keywords?.hlsl?.attributes || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.hlsl.attributes),
      },
      shaderlab: {
        commands: unique(input.keywords?.shaderlab?.commands || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.shaderlab.commands),
        propertyAttributes: unique(
          input.keywords?.shaderlab?.propertyAttributes
            || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.shaderlab.propertyAttributes,
        ),
      },
      pragmaDirectives: unique(
        input.keywords?.pragmaDirectives || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.pragmaDirectives,
      ),
      semantics: unique(input.keywords?.semantics || DEFAULT_UNITY_LANGUAGE_CATALOG.keywords.semantics),
    },
    definitions: {
      symbolKinds: unique(input.definitions?.symbolKinds || DEFAULT_UNITY_LANGUAGE_CATALOG.definitions.symbolKinds),
      builtinKinds: unique(input.definitions?.builtinKinds || DEFAULT_UNITY_LANGUAGE_CATALOG.definitions.builtinKinds),
      referenceKinds: unique(input.definitions?.referenceKinds || DEFAULT_UNITY_LANGUAGE_CATALOG.definitions.referenceKinds),
    },
  };
  return next;
}

// Keywords and definitions for highlighting (`unity-language-catalog.json`,
// scanned once from the URP/Core packages and the Unity / HLSL references).
export function loadUnityLanguageCatalog(manifest: ViewerManifest): UnityLanguageCatalog {
  return normalizeCatalog(unityLanguageCatalog as Partial<UnityLanguageCatalog>, manifest.versionDir);
}
