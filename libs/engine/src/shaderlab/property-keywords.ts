// The keywords that ShaderLab properties set through their drawers: `[Toggle]`,
// `[ToggleOff]` and `[KeywordEnum]`. Unity gives a new material the ones its
// default values turn on, whether or not a pass declares them. The rules are
// measured (tests/material-defaults.unity.json).

import type { PropertyAttribute, PropertyDecl, ShaderDocument } from "./shaderlab-parser";

export type PropertyKeywords = {
  attribute: PropertyAttribute;
  /** Every keyword the drawer can turn on, in the order of its values. */
  keywords: string[];
  /** The one the default value turns on. */
  initial: string | null;
};

const NUMBER_TYPES = new Set(["Float", "Range", "Int", "Integer"]);

/** What the last drawer of a property does, which is the one Unity uses; null when it sets no keyword. */
export function propertyKeywords(property: PropertyDecl): PropertyKeywords | null {
  if (!NUMBER_TYPES.has(property.type)) return null;
  const value = property.default?.kind === "number" ? property.default.value : 0;
  let last: PropertyKeywords | null = null;
  for (const attribute of property.attributes) {
    const args = attribute.args?.split(",").map((arg) => arg.trim()) ?? [];
    switch (attribute.name) {
      case "Toggle":
      case "MaterialToggle":
      case "ToggleOff": {
        if (args.length > 1) break;
        const off = attribute.name === "ToggleOff";
        const keyword = args[0] || `${property.name}_${off ? "OFF" : "ON"}`.toUpperCase();
        last = { attribute, keywords: [keyword], initial: (Math.abs(value) > 0.001) !== off ? keyword : null };
        break;
      }
      case "KeywordEnum": {
        const keywords = args.map((arg) => `${property.name}_${arg}`.replaceAll(" ", "_").toUpperCase());
        last = { attribute, keywords, initial: keywords[Math.trunc(value)] ?? null };
        break;
      }
      // Drawers that set no keyword, in place of an earlier one.
      case "ToggleUI":
      case "Enum":
      case "IntRange":
      case "PowerSlider":
        last = null;
    }
  }
  return last;
}

/** The keywords Unity turns on in a material made with the shader. */
export function newMaterialKeywords({ properties }: Pick<ShaderDocument, "properties">): string[] {
  return [...new Set(properties.flatMap((property) => propertyKeywords(property)?.initial ?? []))];
}
