// Layout of the neighbourhood view: one column per step from the focus file,
// includes to the right and includers to the left, left to right in include order.
// Column +1 keeps the focus's line order, column −1 package/folder order; columns further out
// are sorted by the barycenter of their links into the column nearer the focus (fewer
// crossings). Big columns show folder groups; an opened group lists its first files.

import {
  FOLDER_PREVIEW_COUNT,
  columnFiles,
  groupColumn,
  includersOf,
  includesOf,
  linkKey,
  type IncludeGraph,
  type Neighborhood,
} from "./include-graph-model";

export const ROW_HEIGHT = 26;
const ROW_GAP = 6;
const COLUMN_GAP = 96;
const MIN_ROW_WIDTH = 168;
const MAX_ROW_WIDTH = 300;
/** Icon, paddings and the line-number slot around a row's name. */
const ROW_CHROME = 64;

export type LayoutRow = {
  key: string;
  /** Neighbourhood: steps from the focus (includers negative). Structure: dagre rank. */
  column: number;
  x: number;
  y: number;
  width: number;
} & (
  | { kind: "file"; fileId: string; line: number | null; inGroup: boolean }
  | { kind: "folder"; groupKey: string; folder: string; fileIds: string[]; open: boolean }
  | { kind: "more"; groupKey: string; count: number }
);

export type LayoutEdge = {
  key: string;
  from: string;
  to: string;
  /** Every link drawn by this edge is redundant (another include brings the file in). */
  redundant: boolean;
  /** Links this edge stands for (more than one when it reaches a folder group), as linkKey. */
  links: string[];
  /** The include line when the edge stands for one link. */
  line: number | null;
  path: string;
};

/** A folder drawn as a box around its files (structure view). */
export type LayoutBox = { key: string; label: string; x: number; y: number; width: number; height: number };

/** What the view draws: rows (files, folder groups), boxes behind them, curves between rows. */
export type GraphLayout = {
  rows: LayoutRow[];
  boxes: LayoutBox[];
  rowByKey: Map<string, LayoutRow>;
  /** The row a visible file is drawn in: its own, or its folder group's. */
  rowOfFile: Map<string, string>;
  edges: LayoutEdge[];
  columns: number[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
};

export type NeighborLayoutOptions = {
  groupFolders: boolean;
  showRedundant: boolean;
  /** Folder groups (`groupKey`) shown open, and those listing every file. */
  openGroups: ReadonlySet<string>;
  fullGroups: ReadonlySet<string>;
  /** Width of a row's label in pixels. */
  measure: (text: string) => number;
};

export function groupKeyOf(column: number, folder: string): string {
  return `${column}|${folder}`;
}

type ColumnItem =
  | { type: "file"; fileId: string }
  | { type: "folder"; folder: string; fileIds: string[] };

export function layoutNeighborhood(graph: IncludeGraph, view: Neighborhood, options: NeighborLayoutOptions): GraphLayout {
  const columns = [...new Set(view.columns.values())].sort((a, b) => a - b);
  const itemsByColumn = new Map<number, ColumnItem[]>();
  for (const column of columns) {
    const files = column === 0 ? [view.focus] : columnFiles(graph, view, column);
    itemsByColumn.set(column, options.groupFolders && column !== 0 ? groupColumn(graph, files) : files.map((fileId) => ({ type: "file", fileId })));
  }

  // Columns further than one step: order by where their links land in the nearer column.
  const indexInColumn = new Map<string, number>();
  const indexColumn = (column: number): void => {
    (itemsByColumn.get(column) ?? []).forEach((item, i) => {
      for (const fileId of item.type === "file" ? [item.fileId] : item.fileIds) indexInColumn.set(fileId, i);
    });
  };
  indexColumn(0);
  indexColumn(1);
  indexColumn(-1);
  for (const side of [1, -1] as const) {
    for (let column = 2 * side; itemsByColumn.has(column); column += side) {
      const nearer = column - side;
      const barycenter = (fileId: string): number[] => {
        const links = side > 0 ? includersOf(graph, fileId) : includesOf(graph, fileId);
        return links
          .map((link) => (side > 0 ? link.source : link.target))
          .filter((other) => view.columns.get(other) === nearer)
          .map((other) => indexInColumn.get(other)!);
      };
      const items = itemsByColumn.get(column)!;
      const keyed = items.map((item, i) => {
        const positions = (item.type === "file" ? [item.fileId] : item.fileIds).flatMap(barycenter);
        const center = positions.length > 0 ? positions.reduce((a, b) => a + b, 0) / positions.length : Number.POSITIVE_INFINITY;
        return { item, center, i };
      });
      keyed.sort((a, b) => a.center - b.center || a.i - b.i);
      itemsByColumn.set(column, keyed.map((entry) => entry.item));
      indexColumn(column);
    }
  }

  // Rows per column.
  const focusLines = new Map(includesOf(graph, view.focus).map((link) => [link.target, link.lines[0] ?? null]));
  const includerLines = new Map(includersOf(graph, view.focus).map((link) => [link.source, link.lines[0] ?? null]));
  const lineFor = (fileId: string, column: number): number | null =>
    column === 1 ? (focusLines.get(fileId) ?? null) : column === -1 ? (includerLines.get(fileId) ?? null) : null;
  const rowsByColumn = new Map<number, LayoutRow[]>();
  const rowOfFile = new Map<string, string>();
  const base = { x: 0, y: 0, width: 0 };
  for (const column of columns) {
    const rows: LayoutRow[] = [];
    for (const item of itemsByColumn.get(column)!) {
      if (item.type === "file") {
        rows.push({ ...base, key: item.fileId, column, kind: "file", fileId: item.fileId, line: lineFor(item.fileId, column), inGroup: false });
        rowOfFile.set(item.fileId, item.fileId);
        continue;
      }
      const groupKey = groupKeyOf(column, item.folder);
      const open = options.openGroups.has(groupKey);
      rows.push({ ...base, key: `folder:${groupKey}`, column, kind: "folder", groupKey, folder: item.folder, fileIds: item.fileIds, open });
      for (const fileId of item.fileIds) rowOfFile.set(fileId, `folder:${groupKey}`);
      if (!open) continue;
      const shown = options.fullGroups.has(groupKey) ? item.fileIds : item.fileIds.slice(0, FOLDER_PREVIEW_COUNT);
      for (const fileId of shown) {
        rows.push({ ...base, key: fileId, column, kind: "file", fileId, line: lineFor(fileId, column), inGroup: true });
        rowOfFile.set(fileId, fileId);
      }
      if (shown.length < item.fileIds.length) {
        rows.push({ ...base, key: `more:${groupKey}`, column, kind: "more", groupKey, count: item.fileIds.length - shown.length });
      }
    }
    rowsByColumn.set(column, rows);
  }

  // Sizes and positions: column widths from their labels, each column centered on the focus row.
  const labelOf = (row: LayoutRow): string =>
    row.kind === "file" ? graph.files.get(row.fileId)!.name : row.kind === "folder" ? row.folder : "0000 more";
  const widths = new Map<number, number>();
  for (const [column, rows] of rowsByColumn) {
    const widest = Math.max(0, ...rows.map((row) => options.measure(labelOf(row))));
    widths.set(column, Math.min(MAX_ROW_WIDTH, Math.max(MIN_ROW_WIDTH, Math.ceil(widest + ROW_CHROME))));
  }
  const columnX = new Map<number, number>([[0, -widths.get(0)! / 2]]);
  for (let column = 1; widths.has(column); column += 1) {
    columnX.set(column, columnX.get(column - 1)! + widths.get(column - 1)! + COLUMN_GAP);
  }
  for (let column = -1; widths.has(column); column -= 1) {
    columnX.set(column, columnX.get(column + 1)! - COLUMN_GAP - widths.get(column)!);
  }
  const rows: LayoutRow[] = [];
  for (const column of columns) {
    const list = rowsByColumn.get(column)!;
    const height = list.length * ROW_HEIGHT + Math.max(0, list.length - 1) * ROW_GAP;
    list.forEach((row, i) => {
      row.x = columnX.get(column)!;
      row.y = -height / 2 + i * (ROW_HEIGHT + ROW_GAP);
      row.width = widths.get(column)!;
      rows.push(row);
    });
  }
  const rowByKey = new Map(rows.map((row) => [row.key, row]));

  // Edges: one per pair of drawn rows.
  const byPair = new Map<string, { from: string; to: string; redundant: boolean; links: string[]; line: number | null }>();
  for (const link of view.links) {
    if (link.redundant && !options.showRedundant) continue;
    const from = rowOfFile.get(link.source);
    const to = rowOfFile.get(link.target);
    if (!from || !to || from === to) continue;
    const key = `${from}\u0000${to}`;
    const edge = byPair.get(key);
    if (edge) {
      edge.links.push(linkKey(link.source, link.target));
      edge.redundant &&= link.redundant;
      edge.line = null;
    } else {
      byPair.set(key, { from, to, redundant: link.redundant, links: [linkKey(link.source, link.target)], line: link.lines[0] ?? null });
    }
  }
  const edges: LayoutEdge[] = [...byPair].map(([key, edge]) => ({
    key,
    ...edge,
    path: edgePath(rowByKey.get(edge.from)!, rowByKey.get(edge.to)!),
  }));

  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const row of rows) {
    bounds.minX = Math.min(bounds.minX, row.x);
    bounds.minY = Math.min(bounds.minY, row.y);
    bounds.maxX = Math.max(bounds.maxX, row.x + row.width);
    bounds.maxY = Math.max(bounds.maxY, row.y + ROW_HEIGHT);
  }
  return { rows, boxes: [], rowByKey, rowOfFile, edges, columns, bounds };
}

/** Horizontal curve from the including row to the included one (a loop beside the column when both share it). */
function edgePath(from: LayoutRow, to: LayoutRow): string {
  const fy = from.y + ROW_HEIGHT / 2;
  const ty = to.y + ROW_HEIGHT / 2;
  if (from.column === to.column) {
    const rightSide = from.column >= 0;
    const x = rightSide ? from.x + from.width : from.x;
    const bend = (rightSide ? 1 : -1) * (18 + Math.min(56, Math.abs(ty - fy) * 0.18));
    return `M${x},${fy} C${x + bend},${fy} ${x + bend},${ty} ${x},${ty}`;
  }
  if (to.column > from.column) {
    const sx = from.x + from.width;
    const tx = to.x;
    const dx = Math.max(32, (tx - sx) * 0.5);
    return `M${sx},${fy} C${sx + dx},${fy} ${tx - dx},${ty} ${tx},${ty}`;
  }
  // Against the column order: leave from the left, arrive at the right.
  const sx = from.x;
  const tx = to.x + to.width;
  return `M${sx},${fy} C${sx - 48},${fy} ${tx + 48},${ty} ${tx},${ty}`;
}
