// Has the Unity editor compile one combination of keywords of a pass, a stage
// at a time, and puts together what its compilers made of the stages.
import { fileUri } from "./features/positions";
import type { CheckedPass } from "./indexing/variant-check";
import { assetOfShader } from "./project/graph-shaders";
import type { ProjectFiles } from "./project/project-files";
import { compiledVariant, type CompiledVariant, type UnityAnswer, type UnityVariantRequest } from "./project/unity-bridge";
import { unityPlatform } from "./project/unity-platforms";
import type { CompiledStage, UnityRefusal } from "./protocol";

/** `id` is null for a program without passes, which Unity does not compile when asked. */
type CompiledProgram = Pick<CheckedPass, "shader" | "id" | "name" | "stages">;
export type Compiled = { refused: UnityRefusal } | { refused: null; stages: CompiledStage[] };

/** `platform`: the engine's id of it. Null for a pass that Unity cannot be asked for. */
export async function compileInUnity({ shader, id, name, stages }: CompiledProgram, keywords: string[], platform: string, files: ProjectFiles,
  ask: (stage: UnityVariantRequest) => Promise<UnityAnswer>,
): Promise<Compiled | null> {
  if (!id) return null;
  const target = unityPlatform(platform);
  if (!target) return { refused: "platform" };
  const answers = await Promise.all(stages.map(({ stage }) => ask({ asset: assetOfShader(shader), ...id, passName: name ?? "", stage, keywords, ...target })));
  const refused = answers.find(({ error }) => error !== null);
  if (refused) return { refused: refused.error! };
  return { refused: null, stages: compiledStages(stages.map(({ stage }, at) => ({ stage, ...compiledVariant(answers[at].content!) })), files) };
}

/** The compilers of some platforms take all stages with the first one, and give nothing for the others. */
function compiledStages(made: (CompiledVariant & { stage: string })[], files: ProjectFiles): CompiledStage[] {
  const results: CompiledStage[] = [];
  for (const { stage, messages, ...result } of made) {
    if (results.length && result.success && result.size === 0) {
      results[0].stages.push(stage);
      continue;
    }
    results.push({ stages: [stage], ...result, messages: messages.flatMap(({ file, line, severity, message }) =>
      // As for the diagnostics: a warning about a file that Unity keeps is none its user can act on.
      files.readOnly(file) && severity !== "Error" ? [] : [{ fileId: file, uri: fileUri(files, file), line: Math.max(0, line - 1), severity: severity === "Error" ? "error" : "warning", message }]) });
  }
  return results;
}
