// The names that nothing in a unit declares, and the include whose header uses them.
import { tokenLocation } from "../bind/binder";
import type { IncludeRecord } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";

export type UndeclaredName = { token: number; name: string; type: boolean };

/** The names that nothing in the unit declares, the types first: other names can follow from them. */
export function undeclaredNames({ unit: { bound, result } }: UnitServices): UndeclaredName[] {
  const types = bound.issues.flatMap((issue) => (issue.kind === "unknownType" ? [{ token: issue.token, name: issue.name, type: true }] : []));
  const others = bound.unresolved.map((token) => ({ token, name: result.tokens[token].text, type: false }));
  return [...types, ...others].sort((a, b) => Number(b.type) - Number(a.type) || a.token - b.token);
}

/** The include written in `fileId` that brings `target` into the unit. Null for the file itself, and for one that it does not bring. */
export function includeBringing({ unit: { result } }: UnitServices, fileId: string, target: string): IncludeRecord | null {
  for (const passed = new Set([fileId]); !passed.has(target);) {
    passed.add(target);
    const include = result.includes.find((each) => each.targetFileId === target && !each.skippedByGuard);
    if (!include || include.fromFileId === fileId) return include ?? null;
    target = include.fromFileId;
  }
  return null;
}

/** What the headers included in `fileId` use and nothing declares, for each include that has some. */
export function headerNeeds(services: UnitServices, fileId: string): Map<IncludeRecord, UndeclaredName[]> {
  const needs = new Map<IncludeRecord, UndeclaredName[]>();
  const bringing = new Map<string, IncludeRecord | null>();
  for (const undeclared of undeclaredNames(services)) {
    const { fileId: user } = tokenLocation(services.unit.result.tokens[undeclared.token]);
    // A header that lacks another one can use thousands of names.
    if (!bringing.has(user)) bringing.set(user, includeBringing(services, fileId, user));
    const include = bringing.get(user);
    if (include) needs.set(include, [...needs.get(include) ?? [], undeclared]);
  }
  return needs;
}
