// The words before a type: which there are, where Unity's compilers take
// them, and which go together. Measured in tests/hlsl-rules.unity.json.

export type ModifierPlace = "global" | "local" | "field" | "parameter" | "function";

/** How a value gets from the corners of a triangle to its pixels. */
export const INTERPOLATION_MODIFIERS = ["linear", "noperspective", "centroid", "sample", "nointerpolation"];

/** `point`, `line`, `triangle` and the like say what a geometry shader reads. */
export const MODIFIERS: ReadonlySet<string> = new Set([
  "in", "out", "inout", "uniform", "static", "const", "extern", "volatile", "precise", "shared", "groupshared", "row_major", "column_major", "inline",
  "snorm", "unorm", "point", "line", "triangle", "lineadj", "triangleadj", "globallycoherent", "export", ...INTERPOLATION_MODIFIERS,
]);

const words = (list: string): ReadonlySet<string> => new Set(list.split(" "));
/** What neither compiler takes there. */
export const REFUSED_MODIFIERS: Record<ModifierPlace, ReadonlySet<string>> = {
  global: words("volatile in out inout inline"),
  local: words("extern uniform groupshared in out inout inline shared"),
  field: words("const uniform extern volatile groupshared in out inout inline shared"),
  parameter: words("static extern inline shared"),
  function: words("uniform extern in out inout"),
};

/** Pairs that no declaration can have. */
export const EXCLUSIVE_MODIFIERS: ReadonlyArray<readonly [string, string]> = [
  ["static", "uniform"], ["static", "extern"], ["row_major", "column_major"], ["snorm", "unorm"], ["uniform", "out"], ["out", "inout"], ["in", "in"],
  ["nointerpolation", "linear"], ["nointerpolation", "centroid"], ["nointerpolation", "noperspective"],
];

/** Of each of these one says it all, though compilers take more. */
const ONE_OF = [["in", "out", "inout"], ["centroid", "sample", "nointerpolation"]];

/** What is worth writing there. A declaration at file scope can be that of a function. */
export const USUAL_MODIFIERS: Record<Exclude<ModifierPlace, "function">, readonly string[]> = {
  global: ["static", "const", "uniform", "groupshared", "inline", "precise", "row_major", "column_major", "globallycoherent"],
  local: ["static", "const", "precise"],
  field: [...INTERPOLATION_MODIFIERS, "precise", "row_major", "column_major"],
  parameter: ["in", "out", "inout", "uniform", "const", "precise", ...INTERPOLATION_MODIFIERS],
};

/** Those of the place that can still be added to what is written. */
export function nextModifiers(place: keyof typeof USUAL_MODIFIERS, written: readonly string[]): string[] {
  const excluded = [...EXCLUSIVE_MODIFIERS, ...ONE_OF].filter((group) => written.some((word) => group.includes(word))).flat();
  return USUAL_MODIFIERS[place].filter((word) => !written.includes(word) && !excluded.includes(word));
}
