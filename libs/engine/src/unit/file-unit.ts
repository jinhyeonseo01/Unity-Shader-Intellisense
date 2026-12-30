// The unit of a file that is not a .shader: a program that Unity compiles as a
// whole, or a header read alone. The index generator, the checks and
// WorkspaceAnalyzer share it, so they see the same unit.

import { preprocessSteps, type PreprocessInput, type PreprocessResult, type Segment } from "../preprocess/preprocessor";
import type { UnitProgram } from "../services/services";
import type { SourceFile } from "../text/source-file";
import { finishSteps } from "./analysis-steps";
import { distinctKernels, kernelsOf, sameMacros } from "./kernels";
import { unifiedRayTracingSegments, type UnifiedRayTracingBackend } from "./unified-ray-tracing";
import { CG_PROLOGUE, DEFAULT_UNITY_PLATFORM, preprocessUnityProgramSteps, unityPredefines,
  type PassId, type UnityPlatformId, type UnitySettings, type WholeFileStage } from "./unity-pass-unit";

/** A source Unity compiles as one program, not as the passes of a .shader. */
export const isWholeFileProgram = (fileId: string) => /\.(?:compute|raytrace|urtshader)$/i.test(fileId);

/** A kernel of a compute shader, by its place in `kernelsOf`. */
export const kernelPass = (index: number): PassId => ({ subShader: 0, pass: index });

/** What to analyze to read all that Unity compiles of the file: a kernel for each set of kernel macros, or null for a program that names none. */
export function wholeFilePasses(file: SourceFile): Array<PassId | null> {
  const kernels = /\.compute$/i.test(file.fileId) ? distinctKernels(file) : [];
  return kernels.length ? kernels.map(kernelPass) : [null];
}

export type FileUnitInput = Pick<PreprocessInput, "resolveInclude" | "loadFile" | "incremental"> & {
  file: SourceFile;
  /** The kernel of a compute shader (`kernelPass`); without it, or when it is not there, the first. */
  pass?: PassId | null;
  /** What compiles a .urtshader. */
  backend?: UnifiedRayTracingBackend;
  platform?: UnityPlatformId;
  settings?: UnitySettings;
  editorVersion?: string;
  keywords?: readonly string[];
  defines?: Readonly<Record<string, string>>;
  /** Code read after the file. */
  after?: readonly Segment[];
};
export type FileUnit = { result: PreprocessResult; program: UnitProgram | null };

export const preprocessFile = (input: FileUnitInput): FileUnit => finishSteps(preprocessFileSteps(input, false));

export function* preprocessFileSteps(input: FileUnitInput, interruptible = true): Generator<void, FileUnit> {
  const { file, pass, backend = "compute", platform = DEFAULT_UNITY_PLATFORM, settings, editorVersion, keywords = [], defines, after = [], ...hooks } = input;
  if (!isWholeFileProgram(file.fileId)) {
    const result = yield* preprocessSteps({
      ...hooks,
      segments: [...standaloneSegments(file), ...after],
      predefined: { ...standaloneDefines(platform, settings, editorVersion), ...Object.fromEntries(keywords.map((k) => [k, "1"])), ...defines },
    }, interruptible);
    return { result, program: null };
  }
  const unified = /\.urtshader$/i.test(file.fileId);
  const stage: WholeFileStage = /\.compute$/i.test(file.fileId) || (unified && backend === "compute") ? "compute" : "raytracing";
  const { result, facts, kernel } = yield* preprocessUnityProgramSteps({
    ...hooks, wholeFile: true, stage, kernel: pass ? kernelsOf(file)[pass.pass]?.name : undefined, platform, settings, editorVersion,
    segments: [...(unified ? unifiedRayTracingSegments(file, backend) : [{ file }]), ...after], keywords: [...keywords], extraDefines: defines,
  }, interruptible);
  const own = kernel ? kernelsOf(file).findIndex(({ name }) => name === kernel.name) : -1;
  return { result, program: {
    fileId: file.fileId, stage, pass: own < 0 ? null : kernelPass(own),
    kernels: kernel ? facts.kernels.filter((other) => sameMacros(other, kernel)).map(({ name }) => name) : [],
  } };
}

/** Segments of a file analyzed on its own. A `.cginc` is CG code that Unity only compiles inside a CGPROGRAM, so it gets the same prologue as a CG pass. */
export function standaloneSegments(file: SourceFile): Segment[] {
  return file.fileId.toLowerCase().endsWith(".cginc") ? [{ file: CG_PROLOGUE }, { file }] : [{ file }];
}

/** Predefined macros for a header analyzed alone: the platform, the fragment stage, target 4.5. */
export function standaloneDefines(platform: UnityPlatformId = DEFAULT_UNITY_PLATFORM, settings?: UnitySettings, editorVersion?: string): Record<string, string> {
  return unityPredefines({ platform, stage: "fragment", shaderTarget: 45, settings, editorVersion });
}
