import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { assetOfShader } from "../project/graph-shaders";
import { isMap, isUnityFileId, metaGuid, parseUnityYaml, unityGuid, type YamlValue } from "../project/unity-yaml";
import type { ProjectMaterial, ProjectMaterialResult, ProjectShaderMaterials, UnityAssetReference } from "../protocol";

type MaterialFields = Pick<ProjectMaterial, "fileId" | "name" | "validKeywords" | "invalidKeywords" | "shader" | "parent">;
type IndexedMaterial = MaterialFields & { validParent: boolean; validShader: boolean };
export type MaterialIndex = {
  guids: ReadonlyMap<string, string[]>;
  materials: ReadonlyMap<string, IndexedMaterial[] | null>;
  byShader: ReadonlyMap<string, { guid: string; fileId: string }[]>;
  complete: boolean;
};

function reference(value: YamlValue | undefined): UnityAssetReference | null | undefined {
  if (!isMap(value) || !isUnityFileId(value.fileID)) return undefined;
  if (value.fileID === "0") return null;
  const guid = unityGuid(value.guid);
  return value.guid === undefined || guid ? { guid, fileId: value.fileID } : undefined;
}

const keywordList = (value: YamlValue | undefined): string[] | null =>
  Array.isArray(value) && value.every((keyword) => typeof keyword === "string") ? value : null;

export function indexMaterials(inputs: ReadonlyMap<string, string | null>): MaterialIndex {
  const guids = new Map<string, string[]>();
  const materials = new Map<string, IndexedMaterial[] | null>();
  let complete = true;
  for (const [file, text] of inputs) {
    // Unity imports nothing below such a folder: its files have no GUID to be missing.
    if (file.includes("~/")) continue;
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
      // Without a GUID it cannot be told from its shader. Any other file that has
      // none is new: no material can name it before Unity imported it.
      if (!inputs.has(file + ".meta")) complete = false;
      const objects = text === null ? null : parseUnityYaml(text);
      const rows = objects?.filter(({ classId, className }) => classId === 21 && className === "Material").map(({ fileId, fields }) => {
        const parent = fields.m_Parent === undefined ? null : reference(fields.m_Parent);
        const shader = reference(fields.m_Shader);
        return { fileId, name: typeof fields.m_Name === "string" ? fields.m_Name : null,
          validKeywords: keywordList(fields.m_ValidKeywords), invalidKeywords: keywordList(fields.m_InvalidKeywords),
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

export function shaderMaterials(index: MaterialIndex, shader: string): ProjectShaderMaterials {
  const asset = assetOfShader(shader);
  const guids = [...index.guids].flatMap(([guid, paths]) => (paths.length === 1 && paths[0] === asset ? [guid] : []));
  const materials = guids.flatMap((guid) => index.byShader.get(guid) ?? []).flatMap(({ guid, fileId }) =>
    materialChain(index, guid, fileId).chain.slice(0, 1));
  return { materials, complete: index.complete };
}

/**
 * The keywords a material turns on. Unity takes them from the material's own
 * file, a variant's too (material-keywords.unity.json): the parent's
 * keywords do not reach it. Both lists count, because Unity sorts them when it
 * saves and a shader edited since may declare a keyword listed as invalid. A
 * pass then takes those it declares.
 */
function materialKeywords({ validKeywords, invalidKeywords }: ProjectMaterial): string[] | null {
  return validKeywords && invalidKeywords && [...new Set([...validKeywords, ...invalidKeywords])].sort();
}

export function materialChain(index: MaterialIndex, guid: string, fileId?: string): ProjectMaterialResult {
  const chain: ProjectMaterial[] = [];
  const finish = (status: Exclude<ProjectMaterialResult["status"], "resolved">) => ({ chain, status });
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
      isShaderFile(candidate) && row.shader?.fileId === "4800000") ? candidate : null;
    chain.push({ ...row, path, guid, shaderPath });
    if (!validParent || !validShader) return finish("unsupported");
    // Unity draws a variant with its parent's shader, so files that disagree
    // are not a state Unity saved.
    const [{ shader }] = chain;
    if (row.shader?.guid !== shader?.guid || row.shader?.fileId !== shader?.fileId) return finish("shaderMismatch");
    if (!row.parent) {
      const keywords = shader && materialKeywords(chain[0]);
      return keywords ? { chain, status: "resolved", keywords } : finish("unsupported");
    }
    guid = row.parent.guid ?? guid;
    fileId = row.parent.fileId;
  }
}
