// How many variants of a shader the last build of a player had before and
// after stripping. Unity's render pipelines write it into the project's Temp
// folder, which Unity deletes when it quits.
import fs from "node:fs";
import path from "node:path";
import type { BuiltStage } from "../protocol";
import { isRecord } from "./files";

const FILE = path.join("Temp", "shader-stripping.json");
/** The file, or the folder that goes with it. */
export const isBuildVariantsFile = (uriOrPath: string) => /[\\/]Temp(?:[\\/]shader-stripping\.json)?$/.test(uriOrPath);

/** A pass as the file names it: by its name, or else by its place in the SubShader. */
export type BuiltPass = { shader: string; subShader: number; pass: string };
/** `passes`: the stages of each pass, by `keyOf`. Null: the file has another form. */
export type BuildVariants = { builtAt: number; passes: ReadonlyMap<string, BuiltStage[]> | null };

const VARIANT = /^(.*) \(\w+\) \(SubShader: (\d+)\) \(ShaderType: (\w+)\)$/;
const keyOf = ({ shader, subShader, pass }: BuiltPass) => JSON.stringify([shader, subShader, pass.toLowerCase()]);

function passesOf(content: unknown): BuildVariants["passes"] {
  if (!isRecord(content) || !Array.isArray(content.shaders)) return null;
  const passes = new Map<string, BuiltStage[]>();
  for (const { name: shader, pipelines } of content.shaders) {
    if (typeof shader !== "string" || !Array.isArray(pipelines)) return null;
    for (const { variantName, inputVariants: before, outputVariants: after } of pipelines.flatMap(({ variants }) => variants ?? [])) {
      const [, pass, subShader, type] = VARIANT.exec(variantName) ?? [];
      if (type === undefined || typeof before !== "number" || typeof after !== "number") return null;
      const key = keyOf({ shader, subShader: Number(subShader), pass });
      const stages = passes.get(key) ?? [];
      passes.set(key, stages);
      // A stage comes again for each graphics API of the build.
      const stage = type.toLowerCase();
      const known = stages.find((row) => row.stage === stage);
      if (known) {
        known.before += before;
        known.after += after;
      } else stages.push({ stage, before, after });
    }
  }
  return passes;
}

const read = new Map<string, BuildVariants>();

/** Null: the project has no such file. */
export function readBuildVariants(projectRoot: string): BuildVariants | null {
  const file = path.join(projectRoot, FILE);
  try {
    const { mtimeMs: builtAt } = fs.statSync(file);
    const known = read.get(file);
    if (known?.builtAt === builtAt) return known;
    let passes: BuildVariants["passes"] = null;
    try {
      passes = passesOf(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch (error) {
      // A `null` or a number where the file had an object, or a file that is cut off.
      if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
    }
    const found = { builtAt, passes };
    read.set(file, found);
    return found;
  } catch {
    read.delete(file);
    return null;
  }
}

export const stagesOf = ({ passes }: BuildVariants, pass: BuiltPass): BuiltStage[] => passes?.get(keyOf(pass)) ?? [];

/** Whether one of the files is newer than the build. */
export const changedSince = (builtAt: number, files: Iterable<string>): boolean =>
  [...files].some((file) => (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0) > builtAt);
