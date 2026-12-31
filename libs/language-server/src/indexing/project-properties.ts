// The shaders of a project whose Properties set an HLSL variable, and what
// outside shader code holds a property by its name. Unity keeps those names
// in materials, animations and C# strings, where a rename would lose them.
import type { ReferenceTarget } from "@clerin/shader-engine/language-service/language-service";
import type { ProjectRenameTarget } from "@clerin/shader-engine/language-service/rename";
import { propertySites, type PropertySite } from "@clerin/shader-engine/shaderlab/material-properties";
import { isShaderFile, parseShaderLab, type ShaderDocument } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isCSharpFile, type ProjectFiles } from "../project/project-files";
import type { ProjectIndex } from "./project-index";

export type PropertyShader = { file: SourceFile; doc: ShaderDocument; sites: PropertySite[] };

/** Every shader with a property of the target's name that has a pass reading the file that declares the variable. */
export function propertyShaders(index: ProjectIndex, target: ReferenceTarget): PropertyShader[] {
  if (!target.property) return [];
  const { inventory, sources } = index.observations;
  const shaders = new Set(index.units.filter((unit) => isShaderFile(unit.fileId) && unit.files.has(target.fileId)).map(({ fileId }) => fileId));
  return [...shaders].flatMap((id) => {
    const text = sources.get(id) ?? inventory.get(id);
    if (!text?.includes(target.name)) return [];
    const file = new SourceFile(id, text);
    const doc = parseShaderLab(file);
    const sites = propertySites(doc).filter(({ name }) => name === target.name);
    return sites.some(({ declaration }) => declaration) ? [{ file, doc, sites }] : [];
  });
}

/** Text assets that can hold a material's values or animate them. */
const isValueHolder = (id: string) => /\.(?:anim|playable|prefab|unity|asset)$/i.test(id);
/** What the search of those assets reads at most. Above it, a use can go unseen. */
export const MAX_HOLDER_BYTES = 1 << 30;

/**
 * A file outside shader code that names the property, or a variable Unity
 * ties to it (`tied`), which animations and C# can set too: its path, or the
 * empty string when the project is too large to be sure there is none.
 */
export async function outsidePropertyUse(index: ProjectIndex, files: ProjectFiles, { name, tied = [] }: Pick<ProjectRenameTarget, "name" | "tied">, shaders: readonly PropertyShader[],
  current: () => boolean, maxBytes = MAX_HOLDER_BYTES,
): Promise<string | null> {
  const { assets, inventory } = index.observations;
  for (const [id, text] of assets) if (isCSharpFile(id) && [name, ...tied].some((held) => text?.includes(`"${held}"`))) return id;
  if (!shaders.length) return null;

  const saved = new RegExp(`^\\s*- ${name}:`, "m");
  const guids = [...index.materials.guids].flatMap(([guid, paths]) => (paths.some((path) => shaders.some(({ file }) => file.fileId === path)) ? [guid] : []));
  const holds = (text: string) => saved.test(text) && guids.some((guid) => text.includes(guid));
  for (const [id, text] of assets) if (/\.mat$/i.test(id) && text && holds(text)) return id;

  // `UsePass` draws with this shader's pass and the other shader's properties.
  const changed = new Set(shaders.map(({ file }) => file.fileId));
  const passes = shaders.flatMap(({ doc }) => (doc.name === null ? [] : [`${doc.name}/`.toLowerCase()]));
  for (const [id, text] of inventory) {
    if (changed.has(id) || !isShaderFile(id) || !text?.includes("UsePass") || !text.includes(name)) continue;
    const doc = parseShaderLab(new SourceFile(id, text));
    if (doc.properties.some((property) => property.name === name) && doc.subShaders.some((sub) =>
      sub.passes.some(({ usePass }) => passes.some((shader) => usePass?.toLowerCase().startsWith(shader))))) return id;
  }

  const animated = new RegExp(`\\bmaterial\\.(?:${[name, ...tied].join("|")})\\b`);
  let left = maxBytes;
  for (const id of (await files.sourceFileIds(current, true, isValueHolder)).filter((id) => !files.readOnly(id))) {
    if (!current()) return "";
    const found = await files.readText(id, left);
    if (found === null) return "";
    left -= found.length;
    if (animated.test(found) || holds(found)) return id;
  }
  return null;
}
