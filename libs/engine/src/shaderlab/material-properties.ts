// The names of material properties as ShaderLab writes them: in Properties,
// and in the commands that take a value from one (`Cull [_Cull]`).

import type { SourceFile } from "../text/source-file";
import type { PropertyDecl, ShaderDocument, ShaderLabCommandNode } from "./shaderlab-parser";

/** What Unity fills in for a texture property besides the texture, by the end of the variable's name. */
export const TEXTURE_HELPERS = ["_ST", "_TexelSize", "_HDR"];

/** The variables Unity ties to a texture by its name alone: its sampler and what it fills in for it. */
export const textureVariables = (name: string): string[] => ["sampler" + name, ...TEXTURE_HELPERS.map((end) => name + end)];

export type PropertySite = { name: string; start: number; end: number; declaration: PropertyDecl | null };

/** Where the shader writes the names of properties, in source order. */
export function propertySites(doc: ShaderDocument): PropertySite[] {
  const sites = new Map<number, PropertySite>();
  for (const property of doc.properties) sites.set(property.nameStart, { name: property.name, start: property.nameStart, end: property.nameEnd, declaration: property });
  const visit = (commands: readonly ShaderLabCommandNode[]): void => {
    for (const { args, block } of commands) {
      for (const { property: name, text, start } of args) {
        if (name === null) continue;
        const at = start + text.indexOf(name);
        sites.set(at, { name, start: at, end: at + name.length, declaration: null });
      }
      if (block) visit(block);
    }
  };
  for (const sub of doc.subShaders) {
    visit(sub.commands);
    for (const pass of sub.passes) visit(pass.commands);
  }
  return [...sites.values()].sort((a, b) => a.start - b.start);
}

export function propertySiteAt(doc: ShaderDocument, offset: number): PropertySite | null {
  return propertySites(doc).find(({ start, end }) => start <= offset && offset <= end) ?? null;
}

/** A `Color` default a color picker can show and change: its parentheses, `start` to `end`, and its values. */
export type PropertyColor = { start: number; end: number; values: number[] };

/** The `Color` defaults of the shader. A picker has no brightness above 1, so an `[HDR]` color or a value it cannot show is left out. */
export function propertyColors(file: SourceFile, doc: ShaderDocument): PropertyColor[] {
  return doc.properties.flatMap(({ type, default: value, attributes, end }) => {
    if (type !== "Color" || value?.kind !== "vector" || attributes.some(({ name }) => name === "HDR")) return [];
    if (![3, 4].includes(value.values.length) || value.values.some((part) => part < 0 || part > 1) || file.text[end - 1] !== ")") return [];
    return [{ start: file.text.lastIndexOf("(", end), end, values: value.values }];
  });
}

/** The declaration as written, on one line. */
export function propertyTitle(file: SourceFile, { start, end }: PropertyDecl): string {
  return file.text.slice(start, end).replace(/\s+/g, " ").trim();
}
