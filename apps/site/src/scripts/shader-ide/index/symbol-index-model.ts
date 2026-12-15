import type { ViewerIndexSymbolEntry } from "../ui/symbol-index-page";

export function collectIndexKindOptions(entries: ViewerIndexSymbolEntry[]): string[] {
  return [
    "all",
    ...new Set(
      entries
        .map((entry) => String(entry.kind || "").trim().toLowerCase())
        .filter((value) => value.length > 0),
    ),
  ];
}
