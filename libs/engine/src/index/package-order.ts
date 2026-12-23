// Display order of the package scopes: URP first, its config
// package next, then Core, then the built-in CGIncludes. Below the scope,
// lists stay in name order. Display only: the index keeps its own file order.

import { BUILTIN_INCLUDE_ROOT, fileIdRoot } from "../preprocess/include-resolver";

/** Package scopes (file id roots, fileIdRoot) in display order. */
export const PACKAGE_SCOPE_ORDER: string[] = [
  "Packages/com.unity.render-pipelines.universal",
  "Packages/com.unity.render-pipelines.universal-config",
  "Packages/com.unity.render-pipelines.core",
  BUILTIN_INCLUDE_ROOT,
];

/** Position of an id's scope (`Packages/com.unity.render-pipelines.core/...`), unknown scopes last. */
export function packageRank(id: string): number {
  const rank = PACKAGE_SCOPE_ORDER.indexOf(fileIdRoot(id));
  return rank < 0 ? PACKAGE_SCOPE_ORDER.length : rank;
}

/** Comparator by scope only; combine with a name comparator (`|| ...`). */
export const comparePackageOrder = (a: string, b: string): number => packageRank(a) - packageRank(b);
