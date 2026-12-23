// Whole-structure view: every file the focus reaches on one side, laid out
// in layers by dagre (network-simplex ranks, barycenter ordering, Brandes–Köpf coordinates),
// left to right or top to bottom. Only the transitive reduction is laid out: redundant includes
// (another include also brings the file in) are drawn over it afterwards, so showing them
// moves no file. Folders are boxes around their files (dagre clusters, the name on the top edge); past
// STRUCTURE_COLLAPSE_LIMIT files the folders start closed.
// Loaded on demand: dagre stays out of the neighbourhood view's chunk.

import dagre from "@dagrejs/dagre";
import {
  closure,
  includesOf,
  linkKey,
  type IncludeGraph,
  type IncludeLink,
  type Subgraph,
} from "./include-graph-model";
import { ROW_HEIGHT, type GraphLayout, type LayoutBox, type LayoutEdge, type LayoutRow } from "./neighbor-layout";

/** Files above which folders are drawn closed (one row each) until opened. */
export const STRUCTURE_COLLAPSE_LIMIT = 150;
const MIN_ROW_WIDTH = 140;
const MAX_ROW_WIDTH = 260;
const ROW_CHROME = 46;

export type StructureOptions = {
  side: "down" | "up";
  direction: "LR" | "TB";
  groupFolders: boolean;
  /** Include lines of the focus to follow (one Pass of a `.shader`); all when absent. */
  focusLines?: ReadonlySet<number>;
  /** Folders opened while folders start closed. */
  openFolders: ReadonlySet<string>;
  measure: (text: string) => number;
};

export type StructureLayout = GraphLayout & { subgraph: Subgraph; collapsed: boolean };

/** The files and links of the view: the focus's closure on one side, one Pass when asked. */
export function structureSubgraph(graph: IncludeGraph, focus: string, options: Pick<StructureOptions, "side" | "focusLines">): Subgraph {
  if (options.side === "up" || !options.focusLines) return closure(graph, focus, options.side, false);
  // One Pass: only the focus's include lines in it, then everything those files reach.
  const lines = options.focusLines;
  const first = includesOf(graph, focus).filter((link) => link.lines.some((line) => lines.has(line)));
  const nodes = new Set<string>([focus]);
  for (const link of first) for (const fileId of closure(graph, link.target, "down", false).nodes) nodes.add(fileId);
  const reach = new Map(first.map((link) => [link.target, closure(graph, link.target, "down", false).nodes]));
  const links: IncludeLink[] = [];
  for (const fileId of nodes) {
    for (const link of includesOf(graph, fileId)) {
      if (!nodes.has(link.target)) continue;
      if (fileId === focus) {
        if (!first.includes(link)) continue;
        // Redundant within this Pass: another of its includes brings the file in.
        const redundant = first.some((other) => other.target !== link.target && reach.get(other.target)!.has(link.target));
        links.push(redundant === link.redundant ? link : { ...link, redundant });
        continue;
      }
      links.push(link);
    }
  }
  return { nodes, links };
}

export function layoutStructure(graph: IncludeGraph, focus: string, options: StructureOptions): StructureLayout {
  const subgraph = structureSubgraph(graph, focus, options);
  const files = [...subgraph.nodes];
  const collapsed = options.groupFolders && files.length > STRUCTURE_COLLAPSE_LIMIT;

  // Which row draws each file: its own, or its closed folder's.
  const byFolder = new Map<string, string[]>();
  for (const fileId of files) {
    const folder = graph.files.get(fileId)!.folder;
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), fileId]);
  }
  const rowOfFile = new Map<string, string>();
  const rows: LayoutRow[] = [];
  const base = { x: 0, y: 0, width: 0, column: 0 };
  for (const [folder, fileIds] of byFolder) {
    const closed = collapsed && fileIds.length > 1 && !options.openFolders.has(folder);
    if (closed) {
      const members = fileIds.filter((fileId) => fileId !== focus);
      const key = `folder:s|${folder}`;
      rows.push({ ...base, key, kind: "folder", groupKey: `s|${folder}`, folder, fileIds: members, open: false });
      for (const fileId of members) rowOfFile.set(fileId, key);
      if (members.length === fileIds.length) continue;
    }
    for (const fileId of closed ? [focus] : fileIds) {
      rows.push({ ...base, key: fileId, kind: "file", fileId, line: null, inGroup: false });
      rowOfFile.set(fileId, fileId);
    }
  }

  // dagre graph: rows as nodes, folders as parents when they are boxes.
  // Left to right a layer is a tall stack of rows, so edges travel far vertically: a
  // wider gap keeps them from running almost vertical on top of each other.
  const g = new dagre.graphlib.Graph({ compound: options.groupFolders && !collapsed, multigraph: false });
  g.setGraph({ rankdir: options.direction, ranker: "network-simplex", nodesep: 14, ranksep: options.direction === "LR" ? 144 : 64, edgesep: 6, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  const labelOf = (row: LayoutRow): string => (row.kind === "file" ? graph.files.get(row.fileId)!.name : row.kind === "folder" ? row.folder : "");
  for (const row of rows) {
    row.width = Math.min(MAX_ROW_WIDTH, Math.max(MIN_ROW_WIDTH, Math.ceil(options.measure(labelOf(row)) + ROW_CHROME)));
    g.setNode(row.key, { width: row.width, height: ROW_HEIGHT });
  }
  const boxFolders = new Set<string>();
  if (options.groupFolders && !collapsed) {
    for (const [folder, fileIds] of byFolder) {
      if (fileIds.length < 2) continue;
      boxFolders.add(folder);
      g.setNode(`box:${folder}`, { width: 0, height: 0 });
      for (const fileId of fileIds) g.setParent(fileId, `box:${folder}`);
    }
  }
  const byPair = new Map<string, { from: string; to: string; redundant: boolean; links: string[]; line: number | null }>();
  for (const link of subgraph.links) {
    const from = rowOfFile.get(link.source);
    const to = rowOfFile.get(link.target);
    if (!from || !to || from === to) continue;
    const key = `${from}\u0000${to}`;
    const edge = byPair.get(key);
    if (edge) {
      edge.links.push(linkKey(link.source, link.target));
      edge.redundant &&= link.redundant;
      edge.line = null;
      continue;
    }
    byPair.set(key, { from, to, redundant: link.redundant, links: [linkKey(link.source, link.target)], line: link.lines[0] ?? null });
  }
  // The reduction keeps every file reachable, so each row still gets an edge into it.
  for (const edge of byPair.values()) if (!edge.redundant) g.setEdge(edge.from, edge.to, { weight: 1, minlen: 1 });
  dagre.layout(g);

  // dagre centres every layer on one x. Left to right, the rows of a layer start at the
  // left edge of its widest row instead, so names line up like a file list.
  const leftAlign = options.direction === "LR";
  const layerLeft = new Map<number, number>();
  // dagre's centre of each layer along the layout direction: where an edge passing
  // through the layer has its bend point.
  const layerCentre = new Map<number, number>();
  for (const row of rows) {
    const node = g.node(row.key) as { x: number; y: number; rank?: number };
    row.x = node.x - row.width / 2;
    row.y = node.y - ROW_HEIGHT / 2;
    row.column = node.rank ?? 0;
    layerCentre.set(row.column, leftAlign ? node.x : node.y);
    if (leftAlign) layerLeft.set(row.column, Math.min(layerLeft.get(row.column) ?? Infinity, row.x));
  }
  const shiftOf = new Map<string, number>();
  if (leftAlign) {
    for (const row of rows) {
      const shift = layerLeft.get(row.column)! - row.x;
      if (shift === 0) continue;
      shiftOf.set(row.key, shift);
      row.x += shift;
    }
  }
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  const boxes: LayoutBox[] = [...boxFolders].map((folder) => {
    const node = g.node(`box:${folder}`) as { x: number; y: number; width: number; height: number };
    const box = { key: `box:${folder}`, label: folder, x: node.x - node.width / 2, y: node.y - node.height / 2, width: node.width, height: node.height };
    if (!leftAlign) return box;
    // Keep dagre's padding around the moved rows.
    const members = (byFolder.get(folder) ?? []).map((fileId) => rowByKey.get(fileId)).filter((row): row is LayoutRow => !!row);
    if (members.length === 0) return box;
    const before = { left: Infinity, right: -Infinity };
    const after = { left: Infinity, right: -Infinity };
    for (const row of members) {
      const shift = shiftOf.get(row.key) ?? 0;
      before.left = Math.min(before.left, row.x - shift);
      before.right = Math.max(before.right, row.x - shift + row.width);
      after.left = Math.min(after.left, row.x);
      after.right = Math.max(after.right, row.x + row.width);
    }
    const left = after.left - (before.left - box.x);
    const right = after.right + (box.x + box.width - before.right);
    return { ...box, x: left, width: right - left };
  });
  // The span of each layer across the layout direction's axis, after the rows moved.
  const layerSpan = new Map<number, { start: number; end: number }>();
  for (const row of rows) {
    const [start, end] = leftAlign ? [row.x, row.x + row.width] : [row.y, row.y + ROW_HEIGHT];
    const span = layerSpan.get(row.column);
    layerSpan.set(row.column, span ? { start: Math.min(span.start, start), end: Math.max(span.end, end) } : { start, end });
  }
  // Of dagre's bend points only those inside a layer route the edge between its rows;
  // the rest are the room dagre keeps between layers for edge labels, stacked wherever
  // they fit, and following them bends short edges into loops.
  const lanesOf = (points: ReadonlyArray<{ x: number; y: number }>): Lane[] => {
    const lanes: Lane[] = [];
    for (const point of points.slice(1, -1)) {
      const along = leftAlign ? point.x : point.y;
      for (const [column, centre] of layerCentre) {
        if (Math.abs(along - centre) > 0.5) continue;
        const span = layerSpan.get(column)!;
        lanes.push({ across: leftAlign ? point.y : point.x, start: span.start, end: span.end });
        break;
      }
    }
    return lanes;
  };
  const edges: LayoutEdge[] = [...byPair].map(([key, edge]) => {
    const from = rowByKey.get(edge.from)!;
    const to = rowByKey.get(edge.to)!;
    const points = edge.redundant ? [] : ((g.edge(edge.from, edge.to) as { points?: Array<{ x: number; y: number }> } | undefined)?.points ?? []);
    return { key, ...edge, path: edgePath(from, to, lanesOf(points), options.direction) };
  });

  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const item of [...rows.map((row) => ({ x: row.x, y: row.y, width: row.width, height: ROW_HEIGHT })), ...boxes]) {
    bounds.minX = Math.min(bounds.minX, item.x);
    bounds.minY = Math.min(bounds.minY, item.y);
    bounds.maxX = Math.max(bounds.maxX, item.x + item.width);
    bounds.maxY = Math.max(bounds.maxY, item.y + item.height);
  }
  const columns = [...new Set(rows.map((row) => row.column))].sort((a, b) => a - b);
  return { rows, boxes, rowByKey, rowOfFile, edges, columns, bounds, subgraph, collapsed };
}

/** Where an edge passes through a layer: its place across the layout direction and the layer's span along it. */
type Lane = { across: number; start: number; end: number };

/**
 * An edge from the source's outgoing border (right, or bottom top to bottom) to the
 * target's incoming one, leaving and entering along the layout direction, so every
 * arrow meets its row the same way. Through each layer it passes on its lane, a
 * straight stretch across the layer between the rows; redundant links have no lanes.
 */
function edgePath(from: LayoutRow, to: LayoutRow, lanes: readonly Lane[], direction: "LR" | "TB"): string {
  const lr = direction === "LR";
  // Points as (along, across): along the layout direction and across it.
  const start = lr ? [from.x + from.width, from.y + ROW_HEIGHT / 2] : [from.y + ROW_HEIGHT, from.x + from.width / 2];
  const end = lr ? [to.x, to.y + ROW_HEIGHT / 2] : [to.y, to.x + to.width / 2];
  const xy = (along: number, across: number): string => (lr ? `${along},${across}` : `${across},${along}`);
  let d = `M${xy(start[0]!, start[1]!)}`;
  let [along, across] = start as [number, number];
  const curveTo = (nextAlong: number, nextAcross: number): void => {
    const pull = Math.max(24, Math.abs(nextAlong - along) * 0.5);
    d += ` C${xy(along + pull, across)} ${xy(nextAlong - pull, nextAcross)} ${xy(nextAlong, nextAcross)}`;
    along = nextAlong;
    across = nextAcross;
  };
  for (const lane of lanes) {
    curveTo(lane.start, lane.across);
    d += ` L${xy(lane.end, lane.across)}`;
    along = lane.end;
  }
  curveTo(end[0]!, end[1]!);
  return d;
}
