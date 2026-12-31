// What Unity does with a file, by its name.

import { isShaderFile } from "../shaderlab/shaderlab-parser";

export const isComputeShader = (fileId: string): boolean => /\.compute$/i.test(fileId);
/** Whether the file is compiled as a compute shader or as a ray tracing shader, as the project chooses. */
export const isUnifiedRayTracingShader = (fileId: string): boolean => /\.urtshader$/i.test(fileId);
/** A source Unity compiles as one program, not as the passes of a .shader. */
export const isWholeFileProgram = (fileId: string): boolean => /\.(?:compute|raytrace|urtshader)$/i.test(fileId);
/** Whether Unity compiles the file itself, so that a header can be analyzed in it. */
export const isProgram = (fileId: string): boolean => isShaderFile(fileId) || isWholeFileProgram(fileId);
/** Whether the file is read as one of its passes or kernels, which can be chosen. */
export const hasPassChoice = (fileId: string): boolean => isShaderFile(fileId) || isComputeShader(fileId);
