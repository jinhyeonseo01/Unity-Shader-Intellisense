import { isMap, metaGuid, parseUnityYaml, unityGuid, type YamlValue } from "../project/unity-yaml";
import type { ProjectMaterial, ProjectMaterialResult, ProjectShaderMaterials, UnityAssetReference } from "../protocol";

type MaterialFields = Pick<ProjectMaterial, "fileId" | "name" | "validKeywords" | "shader" | "parent">;
type IndexedMaterial = MaterialFields & { validParent: boolean; validShader: boolean };
export type MaterialIndex = {
  guids: ReadonlyMap<string, string[]>;
  materials: ReadonlyMap<string, IndexedMaterial[] | null>;
  byShader: ReadonlyMap<string, { guid: string; fileId: string }[]>;
  complete: boolean;
};

function reference(value: YamlValue | undefined): UnityAssetReference | null | undefined {
  if (!isMap(value) || typeof value.fileID !== "string" || !/^-?\d+$/.test(value.fileID)) return undefined;
  if (value.fileID === "0") return null;
  const guid = unityGuid(value.guid);
  return value.guid === undefined || guid ? { guid, fileId: value.fileID } : undefined;
}

export function indexMaterials(inputs: ReadonlyMap<string, string | null>): MaterialIndex {
  const guids = new Map<string, string[]>();
  const materials = new Map<string, IndexedMaterial[] | null>();
  let complete = true;
  for (const [file, text] of inputs) {
    if (!/\.meta$/i.test(file) && !inputs.has(file + ".meta")) complete = false;
    if (/\.meta$/i.test(file)) {
      const asset = file.slice(0, -".meta".length);
      if (!inputs.has(asset)) continue;
      const guid = text === null ? null : metaGuid(text);
      if (!guid) {
        complete = false;
        continue;
      }
      const paths = guids.get(guid) ?? [];
      paths.push(asset);
      guids.set(guid, paths);
    } else if (/\.mat$/i.test(file)) {
      const objects = text === null ? null : parseUnityYaml(text);
      const rows = objects?.filter(({ classId, className }) => classId === 21 && className === "Material").map(({ fileId, fields }) => {
        const parent = fields.m_Parent === undefined ? null : reference(fields.m_Parent);
        const shader = reference(fields.m_Shader);
        const keywords = fields.m_ValidKeywords;
        return { fileId, name: typeof fields.m_Name === "string" ? fields.m_Name : null,
          validKeywords: Array.isArray(keywords) && keywords.every((keyword) => typeof keyword === "string") ? keywords : null,
          shader: shader ?? null, parent: parent ?? null, validParent: parent !== undefined, validShader: shader !== undefined };
      });
      if (!rows?.length || rows.some(({ validShader }) => !validShader) || new Set(rows.map(({ fileId }) => fileId)).size !== rows.length) {
        complete = false;
      }
      materials.set(file, rows?.length ? rows : null);
    }
  }
  const byShader = new Map<string, { guid: string; fileId: string }[]>();
  for (const [guid, [path, duplicate]] of guids) {
    if (duplicate !== undefined) {
      complete = false;
      continue;
    }
    for (const row of materials.get(path) ?? []) {
      const shader = row.shader?.guid;
      if (!shader) continue;
      const found = byShader.get(shader) ?? [];
      found.push({ guid, fileId: row.fileId });
      byShader.set(shader, found);
    }
  }
  return { guids, materials, byShader, complete };
}

export function shaderMaterials(index: MaterialIndex, shaderGuid: string): ProjectShaderMaterials {
  const materials = (index.byShader.get(shaderGuid) ?? []).flatMap(({ guid, fileId }) =>
    materialChain(index, guid, fileId).chain.slice(0, 1));
  return { materials, complete: index.complete };
}

export function materialChain(index: MaterialIndex, guid: string, fileId?: string): ProjectMaterialResult {
  const chain: ProjectMaterial[] = [];
  const finish = (status: ProjectMaterialResult["status"]) => ({ chain, status });
  const visited = new Set<string>();
  for (;;) {
    const paths = index.guids.get(guid);
    if (!paths?.length) return finish(index.complete ? "missing" : "incomplete");
    if (paths.length !== 1) return finish("ambiguous");
    const [path] = paths;
    const rows = index.materials.get(path);
    if (!rows) return finish(index.materials.has(path) ? "unsupported" : "missing");
    const matches = fileId === undefined ? rows : rows.filter((row) => row.fileId === fileId);
    if (!matches.length) return finish("missing");
    if (matches.length !== 1) return finish("ambiguous");
    const [{ validParent, validShader, ...row }] = matches;
    const key = JSON.stringify([guid, row.fileId]);
    if (visited.has(key)) return finish("cycle");
    visited.add(key);
    const shaderGuid = row.shader?.guid;
    const shaders = shaderGuid ? index.guids.get(shaderGuid) : undefined;
    const candidate = shaders?.length === 1 ? shaders[0] : null;
    const shaderPath = candidate && (/\.shadergraph$/i.test(candidate) ||
      /\.shader$/i.test(candidate) && row.shader?.fileId === "4800000") ? candidate : null;
    chain.push({ ...row, path, guid, shaderPath });
    if (!validParent || !validShader) return finish("unsupported");
    if (!row.parent) return finish("resolved");
    guid = row.parent.guid ?? guid;
    fileId = row.parent.fileId;
  }
}
