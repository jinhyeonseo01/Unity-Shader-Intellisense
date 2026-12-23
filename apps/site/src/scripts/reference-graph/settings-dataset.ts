// The graph root's `data-rg-settings` carries the graph's settings between the graph and the
// IDE, which keeps them with its session (recent history).

import { parseReferenceGraphSettingsValue, type ReferenceGraphSettings } from "@clerin/shader-include-graph/graph-settings";

type DatasetHost = { dataset: DOMStringMap };

const DATASET_KEY = "rgSettings";

export function readReferenceGraphSettingsDataset(root: DatasetHost): ReferenceGraphSettings | null {
  const raw = String(root.dataset[DATASET_KEY] || "").trim();
  if (!raw) return null;
  try {
    return parseReferenceGraphSettingsValue(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeReferenceGraphSettingsDataset(root: DatasetHost, settings: ReferenceGraphSettings | null): void {
  if (!settings) {
    delete root.dataset[DATASET_KEY];
    return;
  }
  root.dataset[DATASET_KEY] = JSON.stringify(settings);
}
