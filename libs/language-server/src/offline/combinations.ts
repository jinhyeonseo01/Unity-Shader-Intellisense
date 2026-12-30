// A file under other keywords than those it is shown with: what the analyzer
// finds in the combinations it tries, how many there are, and what Unity
// makes of them.
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isProgram, isUnifiedRayTracingShader } from "@clerin/shader-engine/unit/file-kind";
import { variantProblem } from "../features/file-view";
import { groupContext } from "../features/keywords";
import { messageText } from "../messages";
import type { CheckedPass, VariantResult } from "../indexing/variant-check";
import { isShaderHeader, type UnityRefusal, type VariantCombination } from "../protocol";
import { compileInUnity } from "../unity-compile";
import type { OpenedProject } from "./opened-project";
import type { CompileAnswer, FileCheck, Finding, Gap, PassVariants, VariantsAnswer } from "./types";

const NEVER = new AbortController().signal;
const LIMITS = { time: "the time limit", analyses: "the limit of analyses", memory: "the memory limit" };
const INDEX_MISSING = "the project index is not ready, which knows the materials and the shaders that include a header";

const check = (opened: OpenedProject, fileId: string): Promise<VariantResult | null> =>
  opened.withContext(fileId, (context) => opened.analyses.checkVariants(context, true, NEVER));

function gapsOf(fileId: string, { checked, total, passes, totalPasses, limit, materials }: VariantResult): Gap[] {
  const why = limit ? LIMITS[limit] : "they were not reached";
  return [
    ...(total > checked ? [{ what: `${total - checked} keyword combinations of ${fileId}`, why }] : []),
    ...(totalPasses > passes ? [{ what: `${totalPasses - passes} passes of ${fileId} under other keywords`, why }] : []),
    ...(materials.unknown ? [{ what: `the keywords of ${materials.unknown} materials of ${fileId}`, why: "their files do not tell them" }] : []),
  ];
}

/** The problems that only other keywords, or passes the file is not shown in, bring out. `analyzed`: the combinations that were read. */
export async function checkCombinations(opened: OpenedProject, fileId: string): Promise<FileCheck> {
  if (!opened.analyses.indexScope(opened.project.root)?.signal) return { analyzed: [], findings: [], notChecked: [{ what: `${fileId} under other keywords`, why: INDEX_MISSING }] };
  const result = await check(opened, fileId);
  if (!result) return { analyzed: [], findings: [], notChecked: [{ what: `${fileId} under other keywords`, why: "its files changed meanwhile" }] };
  const { files } = opened;
  const findings = await opened.withContext(fileId, async (context) => result.findings.flatMap(({ fileId: at, found, shader, pass, changes, keywords, material }): Finding[] => {
    // `checkFile` reads every pass of a program as it is shown.
    if (isProgram(fileId) && !changes.length) return [];
    const problem = variantProblem(context, at, found, "warning");
    if (!problem || files.readOnly(at)) return [];
    return [{ ...opened.place(at, found.line, found.col), by: "analyzer", severity: problem.severity, code: problem.code, message: problem.message,
      related: (found.related ?? []).map((other) => ({ ...opened.place(other.fileId, other.line, other.col), message: messageText(other.message) })), members: [], fixes: [],
      under: { shader, pass, keywords, changed: changes.map(({ keyword, on }) => (on ? keyword : `!${keyword}`)), material } }];
  })) ?? [];
  const analyzed = result.checkedPasses.flatMap(({ shader, pass, combinations }) => combinations.filter(({ source }) => source !== "shown").map(({ keywords }) =>
    ({ file: fileId, ...(shader === fileId ? {} : { shader }), ...(pass ? { pass } : {}), keywords })));
  const notChecked = gapsOf(fileId, result);
  if (isUnifiedRayTracingShader(fileId) && analyzed.length) notChecked.push({ what: `other keywords of ${fileId} as a ray tracing shader`, why: "they are tried as the compute shader alone" });
  return { analyzed, findings, notChecked };
}

export async function countVariants(opened: OpenedProject, fileId: string): Promise<VariantsAnswer | null> {
  if (!isShaderFile(fileId)) return { file: fileId, passes: [], notChecked: [{ what: `the variants of ${fileId}`, why: "they are counted for the passes of a .shader" }] };
  return opened.withContext(fileId, async (context) => {
    const { service, profile } = context;
    const counted = await service.passVariants(fileId, profile);
    const passes = await Promise.all((await service.programPasses(fileId)).map(async ({ subShader, pass, label, lines }): Promise<PassVariants> => {
      const found = counted.find((each) => each.pass.subShader === subShader && each.pass.pass === pass);
      const declared = await service.passKeywords(fileId, lines[0], profile);
      const groups = (declared?.groups ?? []).map(groupContext(context, fileId, declared!.passName));
      return {
        pass: label, line: lines[0], uncounted: found?.uncounted ?? [],
        stages: (found?.stages ?? []).map(({ stage, count }) => ({ stage, variants: String(count) })),
        groups: groups.map(({ directive, options, declared: at }) => ({ directive, options, declared: opened.place(at.fileId, at.line + 1, 1) })).sort((a, b) => b.options.length - a.options.length),
      };
    }));
    return { file: fileId, passes, notChecked: [] };
  });
}

const REFUSALS: Record<string, string> = {
  closed: "no Unity editor with the bridge package has the project open",
  unread: "Unity has not read the files as they are on disk yet. Bring its window to the front, or run `unity recompile` if the project has the Pipeline package, and ask again",
  missing: "Unity does not find the shader",
  pass: "Unity does not have the pass",
  platform: "Unity cannot be asked for the project's platform",
  unknown: "the bridge package in Unity does not know the request. Update it",
};
const reasonOf = (refusal: UnityRefusal) => REFUSALS[refusal] ?? `Unity refused: ${refusal}`;

const ORDER: VariantCombination["source"][] = ["shown", "material", "initial", "sample"];

/** The combinations of the passes, one of each pass before a second of any: what is shown, what materials have, and then the others. */
function combinationsOf(passes: readonly CheckedPass[]): { program: CheckedPass; keywords: string[] }[] {
  const sorted = passes.filter(({ id, stages }) => id && stages.length).map((program) =>
    [...program.combinations].sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source)).map(({ keywords }) => ({ program, keywords })));
  const rows = Math.max(0, ...sorted.map(({ length }) => length));
  return Array.from({ length: rows }, (_, row) => sorted.flatMap((list) => list[row] ?? [])).flat();
}

/** Has Unity compile the file for as long as `limitMs`. */
export async function compileFile(opened: OpenedProject, fileId: string, limitMs: number): Promise<CompileAnswer> {
  const platform = opened.project.rendering.platform.id;
  const answer: CompileAnswer = { platform, compiled: [], findings: [], notChecked: [] };
  const none = (why: string): CompileAnswer => ({ ...answer, notChecked: [{ what: `${fileId} with Unity's compiler`, why }] });
  if (opened.unity.state(opened.project.root) !== "connected") return none(reasonOf("closed"));
  if (!isShaderFile(fileId) && !isShaderHeader(fileId)) return none("Unity compiles only a .shader when asked. What it said when it imported the file is among the problems of `check`");
  const result = await check(opened, fileId);
  if (!result) return none(INDEX_MISSING);
  const wanted = combinationsOf(result.checkedPasses);
  if (!wanted.length) return none(isShaderHeader(fileId) ? "no pass of a shader includes it" : "it has no pass with a program");
  const cancel = AbortSignal.timeout(Math.ceil(limitMs));
  const findings = new Map<string, Finding>();
  let done = 0;
  for (const { program, keywords } of wanted) {
    if (cancel.aborted) break;
    const made = await compileInUnity(program, keywords, platform, opened.files, (stage) => opened.ask({ operation: "compile", ...stage }, cancel));
    if (cancel.aborted) break;
    if (made && made.refused !== null) return { ...none(reasonOf(made.refused)), compiled: answer.compiled, findings: [...findings.values()] };
    done++;
    if (!made) continue;
    answer.compiled.push({ shader: program.shader, pass: program.pass, keywords, succeeded: made.stages.every(({ success }) => success) });
    for (const { messages } of made.stages) for (const { fileId: at, line, severity, message } of messages) {
      const key = JSON.stringify([at, line, message]);
      if (!findings.has(key)) findings.set(key, { ...opened.place(at, line + 1, 1), by: "unity", severity: severity === "error" ? "error" : "warning", code: "UNITY", message, related: [], members: [], fixes: [],
        under: { shader: program.shader, pass: program.pass, keywords, changed: [], material: null } });
    }
  }
  if (done < wanted.length) answer.notChecked.push({ what: `${wanted.length - done} of ${wanted.length} combinations with Unity's compiler`, why: `the time limit of ${Math.round(limitMs / 1000)} s` });
  return { ...answer, findings: [...findings.values()] };
}
