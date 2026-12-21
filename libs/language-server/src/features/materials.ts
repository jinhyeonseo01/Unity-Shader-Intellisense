import type { ProjectAnalyses } from "../project/project-analyses";
import { isUnityFileId, unityGuid } from "../project/unity-yaml";
import type { ProjectMaterialParams, ProjectMaterialResult, ProjectShaderMaterialsParams, ProjectShaderMaterials } from "../protocol";

export async function projectMaterial(analyses: ProjectAnalyses, { projectRoot, guid, fileId }: ProjectMaterialParams,
  signal: AbortSignal, current: () => boolean,
): Promise<ProjectMaterialResult | null> {
  const key = unityGuid(guid);
  if (!key || (fileId !== undefined && !isUnityFileId(fileId))) return null;
  const scope = analyses.indexScope(projectRoot);
  if (!scope?.signal || !current()) return null;
  const result = await analyses.searchIndex(scope, { kind: "material", guid: key, fileId }, signal);
  return current() && !scope.signal.aborted && result?.kind === "material" ? result.material : null;
}

export async function projectShaderMaterials(analyses: ProjectAnalyses, { projectRoot, shaderGuid }: ProjectShaderMaterialsParams,
  signal: AbortSignal, current: () => boolean,
): Promise<ProjectShaderMaterials | null> {
  const key = unityGuid(shaderGuid);
  const scope = analyses.indexScope(projectRoot);
  if (!key || !scope?.signal || !current()) return null;
  const result = await analyses.searchIndex(scope, { kind: "shaderMaterials", shaderGuid: key }, signal);
  return current() && !scope.signal.aborted && result?.kind === "shaderMaterials" ? result.found : null;
}
