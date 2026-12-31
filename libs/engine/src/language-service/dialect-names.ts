// Names of GLSL and of the older Cg, with what HLSL writes for them.

const DIALECT_NAMES: ReadonlyMap<string, readonly string[]> = new Map(Object.entries({
  vec2: ["float2"], vec3: ["float3"], vec4: ["float4"], ivec2: ["int2"], ivec3: ["int3"], ivec4: ["int4"],
  mix: ["lerp"], fract: ["frac"], inversesqrt: ["rsqrt"], dFdx: ["ddx"], dFdy: ["ddy"],
  // HLSLSupport.cginc defines these for Built-in shaders; elsewhere they are unknown.
  fixed: ["half"], fixed2: ["half2"], fixed3: ["half3"], fixed4: ["half4"],
  // No HLSL name means the same: `fmod` differs for negative numbers, and a GLSL matrix is written by columns.
  mod: [], mat2: [], mat3: [], mat4: [],
}));

/**
 * Functions of the Built-in render pipeline (UnityCG.cginc) and the ones of
 * the Core package that compute the same. Not the view direction, which URP
 * takes from the camera's projection too.
 */
export const BUILT_IN_FUNCTIONS: ReadonlyMap<string, string> = new Map(Object.entries({
  UnityObjectToClipPos: "TransformObjectToHClip",
  UnityObjectToWorldNormal: "TransformObjectToWorldNormal",
  UnityObjectToWorldDir: "TransformObjectToWorldDir",
}));

/** What HLSL writes for a name that nothing declares; undefined for a name of no other language, which may be misspelled. */
export const dialectNames = (name: string): readonly string[] | undefined => DIALECT_NAMES.get(name);
