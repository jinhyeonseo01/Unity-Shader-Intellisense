// The object types of HLSL: what kind each one is, who can write to it and what
// shape a texture has. A rule asks for these traits here, not for how the name
// is spelled.

/** `untyped`: `texture` and `Texture`, which stand for a texture of any kind. */
export type ObjectFamily =
  | "texture" | "buffer" | "structured" | "bytes" | "constants" | "feedback" | "untyped"
  | "sampler" | "patch" | "stream" | "rayTracing";
/** `ordered`: written to in the order of the triangles, as `RasterizerOrdered...` is. */
export type ObjectAccess = "read" | "write" | "ordered" | "append" | "consume";
export type ObjectTraits = {
  family: ObjectFamily;
  access: ObjectAccess;
  /** The name without what says who writes to it: `Texture2D` of `RWTexture2D`. */
  plain: string;
  texture?: { dimensions: 1 | 2 | 3; cube: boolean; array: boolean; samples: boolean };
};

const OBJECTS = new Map<string, ObjectTraits>();
const define = (family: ObjectFamily, names: string, access: ObjectAccess = "read") => {
  for (const plain of names.split(" ")) OBJECTS.set(plain, { family, access, plain });
};

define("buffer", "Buffer");
define("structured", "StructuredBuffer");
define("bytes", "ByteAddressBuffer");
for (const [plain, dimensions, more] of [
  ["Texture1D", 1], ["Texture1DArray", 1], ["Texture2D", 2], ["Texture2DArray", 2], ["Texture3D", 3],
  ["TextureCube", 2, { cube: true }], ["TextureCubeArray", 2, { cube: true }], ["Texture2DMS", 2, { samples: true }], ["Texture2DMSArray", 2, { samples: true }],
] as const) {
  OBJECTS.set(plain, { family: "texture", access: "read", plain, texture: { dimensions, cube: false, samples: false, ...more, array: plain.endsWith("Array") } });
}
for (const [name, traits] of [...OBJECTS]) {
  if (traits.texture?.cube) continue;
  OBJECTS.set(`RW${name}`, { ...traits, access: "write" });
  if (!traits.texture?.samples) OBJECTS.set(`RasterizerOrdered${name}`, { ...traits, access: "ordered" });
}
OBJECTS.set("AppendStructuredBuffer", { family: "structured", access: "append", plain: "StructuredBuffer" });
OBJECTS.set("ConsumeStructuredBuffer", { family: "structured", access: "consume", plain: "StructuredBuffer" });
define("constants", "ConstantBuffer");
define("feedback", "FeedbackTexture2D FeedbackTexture2DArray", "write");
define("untyped", "texture Texture");
define("sampler", "SamplerState SamplerComparisonState sampler sampler1D sampler2D sampler3D samplerCUBE");
define("patch", "InputPatch OutputPatch");
define("stream", "PointStream LineStream TriangleStream", "append");
define("rayTracing", "RaytracingAccelerationStructure RayQuery RayDesc BuiltInTriangleIntersectionAttributes");

export const objectNames = (family: ObjectFamily): string[] => [...OBJECTS].filter(([, traits]) => traits.family === family).map(([name]) => name);
export const isObjectName = (name: string): boolean => OBJECTS.has(name);
export const objectTraits = (name: string): ObjectTraits | undefined => OBJECTS.get(name);

/** Whether values of one type lie in it, which is what its brackets say: `Texture2D<float4>`. */
export const holdsElements = ({ family }: ObjectTraits): boolean => family === "texture" || family === "buffer" || family === "structured" || family === "constants";
/** Whether its elements are read in one of the formats of a texture. */
export const isFormatted = ({ family }: ObjectTraits): boolean => family === "texture" || family === "buffer";
/** Whether it is bound as a texture or a buffer that is not one of constants. */
export const isResource = ({ family }: ObjectTraits): boolean => ["texture", "buffer", "structured", "bytes", "feedback"].includes(family);

/** How many numbers an index into it has. Null: it has none. Undefined: not known here. */
export function indexComponents({ family, access, texture }: ObjectTraits): number | null | undefined {
  if (texture) return texture.cube ? null : texture.dimensions + (texture.array ? 1 : 0);
  switch (family) {
    case "structured": return access === "append" || access === "consume" ? null : 1;
    case "buffer": case "constants": case "patch": return 1;
    case "bytes": case "sampler": return null;
    default: return undefined;
  }
}
