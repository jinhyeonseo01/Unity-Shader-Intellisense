// What the editor shows above each pass of a .shader.
import type { DocumentContext } from "../project/project-analyses";
import type { PassSummary } from "../protocol";

export async function passSummaries({ service, fileId, profile }: DocumentContext, current: () => boolean): Promise<PassSummary[]> {
  const counted = await service.passVariants(fileId, profile, current);
  return (await service.programPasses(fileId)).map(({ subShader, pass: index, label, lines }) => {
    const found = counted.find(({ pass }) => pass.subShader === subShader && pass.pass === index);
    return { label, line: lines[0] - 1, variants: !found?.stages.length ? null
      : { stages: found.stages.map(({ stage, count }) => ({ stage, count: String(count) })), partial: found.uncounted.length > 0 } };
  });
}
