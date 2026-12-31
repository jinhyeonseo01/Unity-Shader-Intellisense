// Which headers to include for a name, as the index of the project tells it:
// where the name is declared, and how the passes of packages come to it. What
// of it works is for a trial to find out (auto-include.ts).
import { setImmediate } from "node:timers/promises";
import type { IncludeDeclaration } from "@clerin/shader-engine/language-service/include-trial";
import { isDeprecatedFile } from "@clerin/shader-engine/preprocess/include-resolver";
import type { IncludeRecord } from "@clerin/shader-engine/preprocess/preprocessor";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isShaderHeader } from "../protocol";
import type { ProjectIndex } from "./project-index";

const catalogs = new WeakMap<ProjectIndex, Map<string, IncludeDeclaration[]>>();
const packageOf = (id: string) => /^Packages\/[^/]+/.exec(id)?.[0];
/** Whether a package has the header for the shaders of others. */
export const isPublicHeader = (id: string) => /^Packages\/[^/]+\/ShaderLibrary\//.test(id);
/** Whether a package's shader declares it for itself, such as the `_MainTex` of the terrain. */
export const isShadersVariable = ({ fileId, kind }: IncludeDeclaration) => kind === "variable" && fileId.startsWith("Packages/") && !isPublicHeader(fileId);
/** The headers that declare the material of a shader. */
export const materialHeadersOf = (known: ReadonlyMap<string, readonly IncludeDeclaration[]>) => new Set(known.get("UnityPerMaterial")?.map(({ fileId }) => fileId));

/** Populate the worker's derived lookup before publishing a snapshot, without serializing it. */
export async function includeCatalog(index: ProjectIndex, current: () => boolean, yieldAnalysis: () => Promise<void> = setImmediate): Promise<Map<string, IncludeDeclaration[]> | null> {
  const cached = catalogs.get(index);
  if (cached) return cached;
  const names = new Map<string, Map<string, IncludeDeclaration>>();
  for (const [i, unit] of index.units.entries()) {
    if (i && i % 4 === 0) await yieldAnalysis();
    if (!current()) return null;
    for (const [fileId, rows] of unit.files) {
      if (!isShaderHeader(fileId)) continue;
      for (const { name, kind } of rows) {
        if (kind === "keyword") continue;
        const declarations = names.get(name) ?? new Map<string, IncludeDeclaration>();
        const key = `${fileId}:${kind}`;
        if (declarations.has(key)) continue;
        declarations.set(key, { fileId, kind });
        names.set(name, declarations);
      }
    }
  }
  const result = new Map([...names].map(([name, declarations]) => [name, [...declarations.values()]]));
  catalogs.set(index, result);
  return result;
}

const plansOf = new WeakMap<ProjectIndex, Map<string, string[][]>>();

/** Whether a pass reads the header by its own choice: its shader or the shader's own headers include it. */
const isEntry = (shader: string, { fromFileId, targetFileId, skippedByGuard }: IncludeRecord): boolean => targetFileId !== null && !skippedByGuard && isShaderHeader(targetFileId) &&
  (fromFileId === shader || (isPublicHeader(targetFileId) && !isPublicHeader(fromFileId)));

const bases = new WeakMap<ProjectIndex, ReadonlySet<string>>();

/** The headers that most passes of their package begin with, such as URP's Core.hlsl: a shader of that pipeline has them anyway. */
function baseHeaders(index: ProjectIndex): ReadonlySet<string> {
  const known = bases.get(index);
  if (known) return known;
  const passes = new Map<string, number>();
  const readers = new Map<string, number>();
  for (const { fileId, includes } of index.units) {
    const owner = isShaderFile(fileId) && packageOf(fileId);
    if (!owner) continue;
    passes.set(owner, (passes.get(owner) ?? 0) + 1);
    for (const id of new Set(includes.flatMap((edge) => (isEntry(fileId, edge) && packageOf(edge.targetFileId!) === owner ? [edge.targetFileId!] : [])))) readers.set(id, (readers.get(id) ?? 0) + 1);
  }
  const found = new Set([...readers].flatMap(([id, count]) => (count * 2 > passes.get(packageOf(id)!)! ? [id] : [])));
  bases.set(index, found);
  return found;
}

/** The headers to include for a name of the `declarations`, the likeliest first. Names of the same files share them. */
export function entryPlans(index: ProjectIndex, declarations: readonly IncludeDeclaration[], materialHeaders: ReadonlySet<string>): string[][] {
  const known = plansOf.get(index) ?? new Map<string, string[][]>();
  plansOf.set(index, known);
  const origins = new Set(declarations.map(({ fileId }) => fileId));
  const key = [...origins].sort().join("\n");
  const plans = known.get(key) ?? findPlans(index, origins, materialHeaders);
  known.set(key, plans);
  return plans;
}

function findPlans(index: ProjectIndex, origins: ReadonlySet<string>, materialHeaders: ReadonlySet<string>): string[][] {
  // By pass, not by shader: a header of one special pass must not weigh as much as one that every pass reads.
  type Users = Set<ProjectIndex["units"][number]>;
  const base = baseHeaders(index);
  const entries = new Map<string, { users: Users; earlier: Map<string, Users> }>();
  for (const unit of index.units) {
    // Any package's passes: URP's show that the names of Core come with URP's own Core.hlsl.
    if (!isShaderFile(unit.fileId) || !unit.fileId.startsWith("Packages/") || ![...origins].some((id) => unit.files.has(id))) continue;
    // Follow actual edges in this pass, including imports made by its implementation headers.
    const routes = new Set([...origins].filter((id) => unit.files.has(id)));
    for (let i = unit.includes.length - 1; i >= 0; i--) {
      const edge = unit.includes[i];
      if (edge.targetFileId && routes.has(edge.targetFileId)) routes.add(edge.fromFileId);
    }
    const earlier = new Set<string>();
    for (const edge of unit.includes) {
      if (!isEntry(unit.fileId, edge)) continue;
      const targetFileId = edge.targetFileId!;
      if (routes.has(targetFileId)) {
        const fact = entries.get(targetFileId) ?? { users: new Set(), earlier: new Map<string, Users>() };
        fact.users.add(unit);
        for (const header of earlier) {
          if (header === targetFileId || routes.has(header) || !isPublicHeader(header) || (packageOf(header) !== packageOf(targetFileId) && !base.has(header))) continue;
          const users = fact.earlier.get(header) ?? new Set();
          users.add(unit);
          fact.earlier.set(header, users);
        }
        entries.set(targetFileId, fact);
      }
      earlier.add(targetFileId);
    }
  }
  const usersOf = (header: string) => [...entries.get(header)?.users ?? []];
  // A public header that one shader alone enters is that shader's: SSAO.hlsl also brings the normals texture. The header with the declaration goes before it.
  const place = (header: string) => {
    // Blit.hlsl of the Core package lies in another folder, and the shaders of URP include it.
    if (!isPublicHeader(header) && !usersOf(header).some(({ fileId }) => packageOf(fileId) !== packageOf(header))) return entries.has(header) ? 3 : 4;
    if (new Set(usersOf(header).map(({ fileId }) => fileId)).size > 1) return 0;
    return origins.has(header) ? 1 : 2;
  };
  // One that shaders include for its own declaration goes before one that also brings it: more
  // passes read GBufferOutput.hlsl than the header that packs normals, for what else it has.
  const order = (header: string) => (base.has(header) ? 0 : origins.has(header) ? 1 : 2);
  const plans: string[][] = [];
  // Never a deprecated header, or one that brings the UnityPerMaterial of another shader.
  const offered = [...new Set([...entries.keys(), ...origins])].filter((header) => !isDeprecatedFile(header) && (origins.has(header) || !materialHeaders.has(header)));
  // Where the likeliest kind of header is refused, a less likely one that works would be a guess. The project's own headers are no guess.
  const best = Math.min(...offered.map(place));
  const ranked = offered.filter((header) => place(header) === best || !packageOf(header)).sort((a, b) => place(a) - place(b) || order(a) - order(b) || usersOf(b).length - usersOf(a).length ||
    (index.files.get(a)?.length ?? 0) - (index.files.get(b)?.length ?? 0) || a.localeCompare(b));
  for (const header of ranked) {
    plans.push([header]);
    const previous = [...entries.get(header)?.earlier ?? []].sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b))[0]?.[0];
    if (previous) plans.push([previous, header]);
  }
  return plans;
}
