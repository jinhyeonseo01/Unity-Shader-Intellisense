// What the HLSL intrinsics and object methods do, in a sentence of our own
// each, and the page of Microsoft's reference that describes them. The words
// of the languages (language-hover.ts) are described in the same file, under
// keys that no function can have.
import descriptions from "../../data/builtin-descriptions.json" with { type: "json" };

const DESCRIPTIONS: Readonly<Record<string, string>> = descriptions;

/** What the intrinsic, or the method of a builtin object, does, and the name it is described under. A RayQuery has the values of a ray for its candidate and its committed hit. */
export function builtinDescription(name: string): { name: string; text: string } | null {
  const described = [name, name.replace(/^(?:Candidate|Committed)(?=.)/, "")].find((entry) => Object.hasOwn(DESCRIPTIONS, entry));
  return described === undefined ? null : { name: described, text: DESCRIPTIONS[described] };
}

/** What a hover and a signature say of a function of the language. */
export function builtinFacts(name: string): { kind: string; doc?: string; describedAs?: string } {
  const described = builtinDescription(name);
  return { kind: "function", ...(described ? { doc: described.text, describedAs: described.name } : {}) };
}

/** The names described under keys that start with the prefix, without it. */
export const describedNames = (prefix: string): string[] => Object.keys(DESCRIPTIONS).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));

const REFERENCE = "https://learn.microsoft.com/windows/win32/direct3dhlsl/";
export const SEMANTICS_PAGE = `${REFERENCE}dx-graphics-hlsl-semantics`;
/** The attributes that the page of a statement describes; the others have pages of their own. */
const ATTRIBUTE_PAGES: Record<string, string> = {
  unroll: "dx-graphics-hlsl-for", loop: "dx-graphics-hlsl-for", fastopt: "dx-graphics-hlsl-for", allow_uav_condition: "dx-graphics-hlsl-for",
  branch: "dx-graphics-hlsl-if", flatten: "dx-graphics-hlsl-if", call: "dx-graphics-hlsl-switch",
  maxvertexcount: "dx-graphics-hlsl-geometry-shader", clipplanes: "user-clip-planes-on-10level9",
};

/** The page of Microsoft's reference that describes the attribute; ray tracing and `reducetempregusage` have none. */
export function attributePage(name: string): string | undefined {
  return name === "shader" || name === "reducetempregusage" ? undefined : REFERENCE + (ATTRIBUTE_PAGES[name] ?? `sm5-attributes-${name}`);
}

// The pages whose names are not made as the others' are.
const PAGES: Record<string, string> = {
  WaveActiveAnyTrue: "waveanytrue", WaveActiveAllTrue: "wavealltrue", WaveActiveBallot: "waveballot", WaveReadLaneFirst: "wavereadfirstlane",
  WaveActiveBitAnd: "waveallbitand", WaveActiveBitOr: "waveallbitor", WaveActiveBitXor: "waveallbitxor", WaveActiveMax: "waveallmax", WaveActiveMin: "waveallmin",
  WaveActiveProduct: "waveallproduct", WaveActiveSum: "waveallsum", WavePrefixCountBits: "waveprefixcountbytes", QuadReadAcrossX: "quadswapx", QuadReadAcrossY: "quadswapy",
};
const PLAIN_PAGE = /^(?:abort|asdouble|CheckAccessFullyMapped|countbits|dst|errorf|printf|Evaluate\w+|f16tof32|f32tof16|firstbit\w+|\w*MemoryBarrier\w*|Interlocked\w+|mad|Process\w+|rcp|reversebits|Wave\w+|Quad\w+)$/;
/** Ray tracing is described elsewhere, and `select` has no page. */
const NO_PAGE = /^(?:select|TraceRay|ReportHit|CallShader|AcceptHit\w+|IgnoreHit|DispatchRays\w+|\w*Ray(?:Origin|Direction)|RayT\w+|RayFlags|\w+Index|InstanceID|HitKind|ObjectToWorld\w+|WorldToObject\w+)$/;

/** The page of Microsoft's reference that describes the intrinsic. */
export function intrinsicPage(name: string): string | null {
  if (NO_PAGE.test(name) && name !== "WaveGetLaneIndex") return null;
  const plain = name.toLowerCase().replace(/_/g, "-");
  return REFERENCE + (PAGES[name] ?? (PLAIN_PAGE.test(name) || /^dd[xy]_/.test(name) ? plain : `dx-graphics-hlsl-${plain}`));
}
