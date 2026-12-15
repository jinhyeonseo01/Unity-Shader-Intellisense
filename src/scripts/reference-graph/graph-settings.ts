// Graph page settings kept with the IDE session (recent history): the view, how many columns
// the neighbourhood opens on each side, the structure view's side and direction, whether
// redundant includes are drawn and whether folders group files (each view its own; both
// views start with folders off, the structure view with redundant includes off too).
// The graph root's `data-rg-settings` carries them between the graph and the IDE.

import { DEFAULT_INCLUDERS_DEPTH, DEFAULT_INCLUDES_DEPTH, MAX_NEIGHBOR_DEPTH } from "./include-graph-model";

export type GraphViewKind = "neighbors" | "structure";

export type ReferenceGraphSettings = {
  view: GraphViewKind;
  /** Columns opened on the includes side (right) and the includers side (left). */
  down: number;
  up: number;
  /** Draw includes another include already brings in (dashed). */
  showRedundant: boolean;
  /** Fold a column with many files into folder groups. */
  groupFolders: boolean;
  /** Structure view: the includes (down) or the includers (up) of the focus, and the layer direction. */
  structureSide: "down" | "up";
  direction: "LR" | "TB";
  /** Structure view: draw redundant includes too (off: transitive reduction). */
  structureRedundant: boolean;
  /** Structure view: files in folder boxes. */
  structureGroupFolders: boolean;
};

type DatasetHost = { dataset: DOMStringMap };

const DATASET_KEY = "rgSettings";

export function defaultReferenceGraphSettings(): ReferenceGraphSettings {
  return {
    view: "neighbors",
    down: DEFAULT_INCLUDES_DEPTH,
    up: DEFAULT_INCLUDERS_DEPTH,
    showRedundant: true,
    groupFolders: false,
    structureSide: "down",
    direction: "LR",
    structureRedundant: false,
    structureGroupFolders: false,
  };
}

export function clampNeighborDepth(value: number): number {
  return Math.min(MAX_NEIGHBOR_DEPTH, Math.max(0, Math.round(value)));
}

export function parseReferenceGraphSettingsValue(value: unknown): ReferenceGraphSettings | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<ReferenceGraphSettings>;
  const isDepth = (depth: unknown): depth is number => typeof depth === "number" && Number.isFinite(depth);
  if (!isDepth(candidate.down) || !isDepth(candidate.up)) return null;
  if (typeof candidate.showRedundant !== "boolean" || typeof candidate.groupFolders !== "boolean") return null;
  if (candidate.view !== "neighbors" && candidate.view !== "structure") return null;
  if (candidate.structureSide !== "down" && candidate.structureSide !== "up") return null;
  if (candidate.direction !== "LR" && candidate.direction !== "TB") return null;
  if (typeof candidate.structureRedundant !== "boolean" || typeof candidate.structureGroupFolders !== "boolean") return null;
  return {
    view: candidate.view,
    down: clampNeighborDepth(candidate.down),
    up: clampNeighborDepth(candidate.up),
    showRedundant: candidate.showRedundant,
    groupFolders: candidate.groupFolders,
    structureSide: candidate.structureSide,
    direction: candidate.direction,
    structureRedundant: candidate.structureRedundant,
    structureGroupFolders: candidate.structureGroupFolders,
  };
}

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
