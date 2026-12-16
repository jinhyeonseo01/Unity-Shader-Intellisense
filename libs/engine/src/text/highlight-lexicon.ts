// What the grammars that color shader code before the analysis answers (the
// site's Monarch grammar, the VS Code extension's TextMate grammars) know
// beyond the language catalog (data/unity-language-catalog.json), which lists
// the names Unity and HLSL document. Patterns are regular expression sources
// that both grammar engines read the same way.

/**
 * ShaderLab commands whose values follow on the rest of their line
 * (`ZTest NotEqual`, `Offset -1, -1`, `ZWrite [_ZWrite]`).
 */
export const RENDER_STATE_COMMANDS = ["Cull", "ZClip", "ZTest", "ZWrite", "Offset", "Blend", "BlendOp", "AlphaToMask", "Conservative", "ColorMask"];

/**
 * The commands of a `Stencil { ... }` block. Inside it `Pass` is the stencil
 * operation command (`Pass Keep`), not the SubShader `Pass` block.
 */
export const STENCIL_COMMANDS = [
  "Ref",
  "ReadMask",
  "WriteMask",
  ...["Comp", "Pass", "Fail", "ZFail"].flatMap((command) => [command, `${command}Back`, `${command}Front`]),
];

/** HLSL keywords that declare (the catalog lists control flow and qualifiers). */
export const HLSL_DECLARATION_KEYWORDS = ["cbuffer", "struct", "typedef", "namespace"];

export const HLSL_CONSTANTS = ["true", "false"];

/**
 * Scalar types and their vectors and matrices (`half3`, `float4x4`): the
 * catalog may miss a generated variant, so a pattern covers them all.
 */
const SCALAR_BASES = ["bool", "int", "uint", "half", "float", "double", "real", "min16float", "min16int", "min16uint", "min10float", "snorm", "unorm"];
export const HLSL_VECTOR_MATRIX_TYPE = `(?:${SCALAR_BASES.join("|")})(?:[2-4](?:x[2-4])?)`;

export const HLSL_OTHER_TYPES = ["float16_t", "int16_t", "uint16_t", "int64_t", "uint64_t", "dword"];

export const HLSL_RESOURCE_TYPE =
  "(?:Texture(?:1D|1DArray|2D|2DArray|2DMS|2DMSArray|3D|Cube|CubeArray)|RWTexture(?:1D|1DArray|2D|2DArray|3D)|Buffer|RWBuffer|ByteAddressBuffer|RWByteAddressBuffer|StructuredBuffer|RWStructuredBuffer|AppendStructuredBuffer|ConsumeStructuredBuffer|InputPatch|OutputPatch|PointStream|LineStream|TriangleStream|RasterizerOrderedTexture(?:1D|1DArray|2D|2DArray|3D)|RasterizerOrderedBuffer|RasterizerOrderedByteAddressBuffer|RasterizerOrderedStructuredBuffer)";

export const HLSL_SAMPLER_TYPES = ["sampler", "sampler1D", "sampler2D", "sampler3D", "samplerCUBE", "SamplerState", "SamplerComparisonState"];

/**
 * Names colored as macros before the analysis says what they are: Unity's
 * prefixes only, so that other all-caps constants are not taken for macros.
 */
export const UNITY_MACRO_NAME = "(?:UNITY_|SHADER_)[A-Za-z0-9_]+";
