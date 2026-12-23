// The include graph as the Graph page reads it:
// files and `#include` links from the viewer manifest, which links other includes already
// bring in (transitive reduction), the neighbourhood of a focus file in columns, folder
// groups, a `.shader`'s passes, the preprocessing-order tree and the paths between two files.
// Pure functions over plain data: no DOM, the same input gives the same output.

import { comparePackageOrder } from "@clerin/shader-engine/index/package-order";
import { passListLabel } from "@clerin/shader-engine/shaderlab/shaderlab-outline";
import type { ReferenceGraphManifest } from "./types";

/** Columns the neighbourhood opens at first: three on the includes side, two on the includers side. */
export const DEFAULT_INCLUDES_DEPTH = 3;
export const DEFAULT_INCLUDERS_DEPTH = 2;
export const MAX_NEIGHBOR_DEPTH = 6;
/** A column with more files than this shows them as folder groups. */
export const FOLDER_GROUP_LIMIT = 20;
/** Files an opened folder group lists before "N more". */
export const FOLDER_PREVIEW_COUNT = 12;

export type IncludeFileKind = "shader" | "hlsl" | "compute";

export type IncludeFile = {
  fileId: string;
  displayPath: string;
  language: "hlsl" | "shaderlab";
  kind: IncludeFileKind;
  workspace: boolean;
  /** What to tell about an include that found no file; null for a file. */
  missing: string | null;
  /** File name, and its folder (`Packages/com.unity.render-pipelines.universal/ShaderLibrary`; a workspace file's `Assets/...` folder). */
  name: string;
  folder: string;
};

export type IncludeLink = {
  source: string;
  target: string;
  /** The source's `#include` lines (1-based) that name the target, ascending. */
  lines: number[];
  /** Another include of the source already brings the target in (transitive reduction). */
  redundant: boolean;
  /** What to tell about includes that are not compiled in the pass the graph is of; null when one of them is. */
  inactive: string | null;
};

export type IncludeGraph = {
  files: Map<string, IncludeFile>;
  /** A file's includes, in source order (first line). */
  includes: Map<string, IncludeLink[]>;
  /** A file's includers, in package, folder and name order. */
  includers: Map<string, IncludeLink[]>;
};

const NO_LINKS: readonly IncludeLink[] = [];

function kindOf(fileId: string): IncludeFileKind {
  const lower = fileId.toLowerCase();
  if (lower.endsWith(".shader")) return "shader";
  if (lower.endsWith(".compute")) return "compute";
  return "hlsl";
}

function splitPath(path: string): { name: string; folder: string } {
  const normalized = path.replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  return slash < 0
    ? { name: normalized, folder: "" }
    : { name: normalized.slice(slash + 1), folder: normalized.slice(0, slash) };
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Package scope, then folder, then name: the order of file lists and folder groups. */
export function compareFiles(a: IncludeFile, b: IncludeFile): number {
  return comparePackageOrder(a.fileId, b.fileId)
    || compareText(a.folder, b.folder)
    || compareText(a.name, b.name)
    || compareText(a.fileId, b.fileId);
}

export function includesOf(graph: IncludeGraph, fileId: string): readonly IncludeLink[] {
  return graph.includes.get(fileId) ?? NO_LINKS;
}

export function includersOf(graph: IncludeGraph, fileId: string): readonly IncludeLink[] {
  return graph.includers.get(fileId) ?? NO_LINKS;
}

export function buildIncludeGraph(manifest: ReferenceGraphManifest): IncludeGraph {
  const files = new Map<string, IncludeFile>();
  for (const entry of manifest.files) {
    const fileId = String(entry.fileId || "").trim();
    if (!fileId || files.has(fileId)) continue;
    const workspace = entry.workspace === true;
    const { name, folder } = splitPath(workspace || entry.missing ? String(entry.displayPath || fileId) : fileId);
    files.set(fileId, {
      fileId,
      displayPath: String(entry.displayPath || fileId),
      language: entry.language,
      kind: kindOf(fileId),
      workspace,
      missing: entry.missing ?? null,
      name,
      folder,
    });
  }

  const byPair = new Map<string, IncludeLink>();
  for (const edge of manifest.includeGraph || []) {
    const source = String(edge.sourceFileId || edge.fileId || "").trim();
    const target = String(edge.target || "").trim();
    if (!files.has(source) || !files.has(target)) continue;
    const key = `${source}\u0000${target}`;
    let link = byPair.get(key);
    if (!link) {
      link = { source, target, lines: [], redundant: false, inactive: edge.inactive ?? null };
      byPair.set(key, link);
    } else if (edge.inactive === undefined && link.inactive !== null) {
      // The lines of a link are those that bring the file in, when one does.
      link.inactive = null;
      link.lines = [];
    } else if (edge.inactive !== undefined && link.inactive === null) {
      continue;
    }
    const line = Number(edge.range?.start?.line);
    if (Number.isFinite(line) && line > 0 && !link.lines.includes(line)) link.lines.push(line);
  }

  const includes = new Map<string, IncludeLink[]>();
  const includers = new Map<string, IncludeLink[]>();
  for (const link of byPair.values()) {
    link.lines.sort((a, b) => a - b);
    let out = includes.get(link.source);
    if (!out) includes.set(link.source, (out = []));
    out.push(link);
    let into = includers.get(link.target);
    if (!into) includers.set(link.target, (into = []));
    into.push(link);
  }
  const firstLine = (link: IncludeLink): number => link.lines[0] ?? Number.MAX_SAFE_INTEGER;
  for (const list of includes.values()) {
    list.sort((a, b) => firstLine(a) - firstLine(b) || compareText(a.target, b.target));
  }
  for (const list of includers.values()) {
    list.sort((a, b) => compareFiles(files.get(a.source)!, files.get(b.source)!));
  }

  const graph: IncludeGraph = { files, includes, includers };
  markRedundantLinks(graph);
  return graph;
}

// ---- transitive reduction ----
// A link u → v is redundant when another include w of u reaches v (w strictly above v, and
// not in a cycle with u): the preprocessor gets v through w anyway. An include that is not
// compiled brings nothing in. Reachability is per strongly connected component, so workspace files that include each other stay correct.
function markRedundantLinks(graph: IncludeGraph): void {
  const ids = [...graph.files.keys()];
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  const adjacency = ids.map((id) => includesOf(graph, id).filter((link) => link.inactive === null).map((link) => indexOf.get(link.target)!));
  const component = stronglyConnectedComponents(adjacency);
  const componentCount = component.count;
  const words = Math.ceil(componentCount / 32);
  const reach = Array.from({ length: componentCount }, () => new Uint32Array(words));
  const has = (from: number, to: number): boolean => (reach[from]![to >>> 5]! & (1 << (to & 31))) !== 0;

  // Components come out of Tarjan's algorithm sinks first: fill each from its successors.
  const membersByComponent: number[][] = Array.from({ length: componentCount }, () => []);
  component.of.forEach((c, node) => membersByComponent[c]!.push(node));
  for (let c = 0; c < componentCount; c += 1) {
    const bits = reach[c]!;
    for (const node of membersByComponent[c]!) {
      for (const next of adjacency[node]!) {
        const d = component.of[next]!;
        if (d === c) continue;
        bits[d >>> 5]! |= 1 << (d & 31);
        const other = reach[d]!;
        for (let w = 0; w < words; w += 1) bits[w]! |= other[w]!;
      }
    }
  }

  for (const [u, id] of ids.entries()) {
    const links = includesOf(graph, id);
    const cu = component.of[u]!;
    for (const link of links) {
      const cv = component.of[indexOf.get(link.target)!]!;
      link.redundant = link.inactive === null && links.some((other) => {
        if (other === link || other.inactive !== null) return false;
        const cw = component.of[indexOf.get(other.target)!]!;
        return cw !== cu && cw !== cv && has(cw, cv);
      });
    }
  }
}

/** Tarjan's algorithm, iterative. `of[node]` is the node's component; components are numbered sinks first. */
function stronglyConnectedComponents(adjacency: number[][]): { of: number[]; count: number } {
  const n = adjacency.length;
  const index = new Array<number>(n).fill(-1);
  const low = new Array<number>(n).fill(0);
  const of = new Array<number>(n).fill(-1);
  const onStack = new Array<boolean>(n).fill(false);
  const stack: number[] = [];
  let nextIndex = 0;
  let nextComponent = 0;
  for (let start = 0; start < n; start += 1) {
    if (index[start] !== -1) continue;
    const work: Array<[node: number, edge: number]> = [[start, 0]];
    index[start] = low[start] = nextIndex++;
    stack.push(start);
    onStack[start] = true;
    while (work.length > 0) {
      const top = work[work.length - 1]!;
      const [node, edge] = top;
      if (edge < adjacency[node]!.length) {
        top[1] = edge + 1;
        const next = adjacency[node]![edge]!;
        if (index[next] === -1) {
          index[next] = low[next] = nextIndex++;
          stack.push(next);
          onStack[next] = true;
          work.push([next, 0]);
        } else if (onStack[next]) {
          low[node] = Math.min(low[node]!, index[next]!);
        }
        continue;
      }
      work.pop();
      if (work.length > 0) {
        const parent = work[work.length - 1]![0];
        low[parent] = Math.min(low[parent]!, low[node]!);
      }
      if (low[node] === index[node]) {
        let member: number;
        do {
          member = stack.pop()!;
          onStack[member] = false;
          of[member] = nextComponent;
        } while (member !== node);
        nextComponent += 1;
      }
    }
  }
  return { of, count: nextComponent };
}

// ---- a `.shader`'s passes ----
// Each pass of a `.shader` is preprocessed on its own; includes in the shader's head or a
// SubShader's head (before its first pass: `HLSLINCLUDE`) come first in each of its passes.

export type ShaderStructureRow = {
  kind: "subshader" | "pass";
  /** The outline name (`shaderlab-outline.ts`): a Pass's `?pass=` value. */
  name: string;
  lightMode: string | null;
  /** 1-based line where the block starts (Index v6 unit `structure` rows). */
  line: number;
};

export type ShaderPass = {
  name: string;
  /** How lists show the pass (`passListLabel`). */
  label: string;
  subshader: number;
  /** The shader's include lines this pass preprocesses, ascending. */
  lines: number[];
};

export function shaderPasses(rows: readonly ShaderStructureRow[], includeLines: readonly number[]): ShaderPass[] {
  const sorted = [...rows].sort((a, b) => a.line - b.line);
  const lines = [...new Set(includeLines)].sort((a, b) => a - b);
  const blockOf = (line: number): number => {
    let found = -1;
    for (const [i, row] of sorted.entries()) if (row.line <= line) found = i;
    return found;
  };
  const shaderHead: number[] = [];
  const subshaderHead = new Map<number, number[]>();
  const passLines = new Map<number, number[]>();
  for (const line of lines) {
    const block = blockOf(line);
    if (block < 0) shaderHead.push(line);
    else if (sorted[block]!.kind === "subshader") push(subshaderHead, block, line);
    else push(passLines, block, line);
  }

  const passes: ShaderPass[] = [];
  let subshader = -1;
  let subshaderRow = -1;
  const subshaderCount = sorted.filter((row) => row.kind === "subshader").length;
  for (const [i, row] of sorted.entries()) {
    if (row.kind === "subshader") {
      subshader += 1;
      subshaderRow = i;
      continue;
    }
    passes.push({
      name: row.name,
      label: passListLabel({ name: row.name, lightMode: row.lightMode, subShader: Math.max(0, subshader) }, subshaderCount),
      subshader: Math.max(0, subshader),
      lines: [...shaderHead, ...(subshaderHead.get(subshaderRow) ?? []), ...(passLines.get(i) ?? [])],
    });
  }
  return passes;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

// ---- neighbourhood (the default view) ----

export type NeighborhoodOptions = {
  /** Columns to open on the include side (right) and the includer side (left). */
  down: number;
  up: number;
  /** Files whose next column is opened beyond the depth (`+N` badges). */
  expandedDown?: ReadonlySet<string>;
  expandedUp?: ReadonlySet<string>;
  /** Only the focus's include lines of one pass of a `.shader` focus. */
  focusLines?: ReadonlySet<number>;
};

export type Neighborhood = {
  focus: string;
  /** Column of each visible file: 0 the focus, + its includes side, − its includers side. */
  columns: Map<string, number>;
  /** Links between visible files, includes side first. */
  links: IncludeLink[];
  /** Includes / includers of a visible file that are not visible (the `+N` badges). */
  hiddenDown: Map<string, number>;
  hiddenUp: Map<string, number>;
};

export function neighborhood(graph: IncludeGraph, focus: string, options: NeighborhoodOptions): Neighborhood {
  const columns = new Map<string, number>();
  if (!graph.files.has(focus)) {
    return { focus, columns, links: [], hiddenDown: new Map(), hiddenUp: new Map() };
  }
  columns.set(focus, 0);
  const focusLinks = (links: readonly IncludeLink[]): readonly IncludeLink[] =>
    options.focusLines ? links.filter((link) => link.lines.some((line) => options.focusLines!.has(line))) : links;

  const open = (side: 1 | -1, depth: number, expanded: ReadonlySet<string> | undefined): void => {
    const next = (fileId: string): readonly IncludeLink[] => {
      const links = side > 0 ? includesOf(graph, fileId) : includersOf(graph, fileId);
      return fileId === focus && side > 0 ? focusLinks(links) : links;
    };
    // Breadth first, so a file sits in the column of its shortest distance from the focus.
    const queue = [focus];
    for (let head = 0; head < queue.length; head += 1) {
      const fileId = queue[head]!;
      const column = columns.get(fileId)!;
      if (Math.abs(column) >= depth && !expanded?.has(fileId)) continue;
      for (const link of next(fileId)) {
        const other = side > 0 ? link.target : link.source;
        if (columns.has(other)) continue;
        columns.set(other, column + side);
        queue.push(other);
      }
    }
  };
  open(1, Math.max(0, options.down), options.expandedDown);
  open(-1, Math.max(0, options.up), options.expandedUp);

  const links: IncludeLink[] = [];
  const hiddenDown = new Map<string, number>();
  const hiddenUp = new Map<string, number>();
  for (const fileId of columns.keys()) {
    let hiddenOut = 0;
    const outgoing = fileId === focus ? focusLinks(includesOf(graph, fileId)) : includesOf(graph, fileId);
    for (const link of outgoing) {
      if (columns.has(link.target)) links.push(link);
      else hiddenOut += 1;
    }
    if (hiddenOut > 0) hiddenDown.set(fileId, hiddenOut);
    const hiddenIn = includersOf(graph, fileId).filter((link) => !columns.has(link.source)).length;
    if (hiddenIn > 0) hiddenUp.set(fileId, hiddenIn);
  }
  return { focus, columns, links, hiddenDown, hiddenUp };
}

/**
 * The files of one column, in order: the focus's includes by source line, every other
 * column by package, folder and name (the layout reorders deeper columns to cut crossings).
 */
export function columnFiles(graph: IncludeGraph, view: Neighborhood, column: number): string[] {
  const fileIds = [...view.columns].filter(([, c]) => c === column).map(([fileId]) => fileId);
  if (column === 1) {
    const order = new Map(includesOf(graph, view.focus).map((link, i) => [link.target, i]));
    return fileIds.sort((a, b) => order.get(a)! - order.get(b)!);
  }
  return fileIds.sort((a, b) => compareFiles(graph.files.get(a)!, graph.files.get(b)!));
}

export type ColumnItem =
  | { type: "file"; fileId: string }
  | { type: "folder"; folder: string; fileIds: string[] };

/** A column as it is drawn: its files, or folder groups when it has more than `limit`. */
export function groupColumn(graph: IncludeGraph, fileIds: readonly string[], limit = FOLDER_GROUP_LIMIT): ColumnItem[] {
  if (fileIds.length <= limit) return fileIds.map((fileId) => ({ type: "file", fileId }));
  const byFolder = new Map<string, string[]>();
  const ordered = [...fileIds].sort((a, b) => compareFiles(graph.files.get(a)!, graph.files.get(b)!));
  for (const fileId of ordered) push(byFolder, graph.files.get(fileId)!.folder, fileId);
  return [...byFolder].map(([folder, members]) => ({ type: "folder", folder, fileIds: members }));
}

// ---- closure and paths (the structure view) ----

export type Subgraph = { nodes: Set<string>; links: IncludeLink[] };

function reachable(graph: IncludeGraph, start: string, side: 1 | -1, follows: (link: IncludeLink) => boolean = () => true): Set<string> {
  const seen = new Set<string>();
  if (!graph.files.has(start)) return seen;
  seen.add(start);
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const fileId = queue[head]!;
    for (const link of side > 0 ? includesOf(graph, fileId) : includersOf(graph, fileId)) {
      const other = side > 0 ? link.target : link.source;
      if (seen.has(other) || !follows(link)) continue;
      seen.add(other);
      queue.push(other);
    }
  }
  return seen;
}

function linksWithin(graph: IncludeGraph, nodes: ReadonlySet<string>, reduced: boolean): IncludeLink[] {
  const links: IncludeLink[] = [];
  for (const fileId of nodes) {
    for (const link of includesOf(graph, fileId)) {
      if (nodes.has(link.target) && !(reduced && link.redundant)) links.push(link);
    }
  }
  return links;
}

/** Every file the root reaches on one side, and the links between them (`reduced`: without redundant links). */
export function closure(graph: IncludeGraph, root: string, side: "down" | "up", reduced: boolean): Subgraph {
  const nodes = reachable(graph, root, side === "down" ? 1 : -1);
  return { nodes, links: linksWithin(graph, nodes, reduced) };
}

/** The files and links on any include path from `from` to `to` (why `to` is brought in). Includes that are not compiled count only when no other path is there. */
export function pathsBetween(graph: IncludeGraph, from: string, to: string, reduced: boolean): Subgraph {
  const along = (follows: (link: IncludeLink) => boolean): Subgraph => {
    const below = reachable(graph, from, 1, follows);
    const above = reachable(graph, to, -1, follows);
    const nodes = new Set([...below].filter((fileId) => above.has(fileId)));
    return { nodes, links: linksWithin(graph, nodes, reduced).filter(follows) };
  };
  const compiled = along((link) => link.inactive === null);
  return compiled.nodes.size > 0 ? compiled : along(() => true);
}

// ---- preprocessing-order tree (the Include hierarchy view) ----

export type TreeEntry = {
  fileId: string;
  /** The include line in the parent. */
  line: number;
  /** False: an earlier include brought the file in, so its guard makes this one empty. */
  first: boolean;
  /** Where the file is first brought in. */
  firstAt: { parent: string; line: number };
};

export type IncludeTree = {
  root: string;
  /** The include lines of the root, then of each first inclusion, in source order. */
  children: Map<string, TreeEntry[]>;
};

/**
 * The links (`source\u0000target`) whose include line actually expands the target in
 * the tree: one of its lines is the first to bring the target in. With include guards
 * every other include line of a file already brought in is empty.
 */
export function expandingLinks(tree: IncludeTree): Set<string> {
  const keys = new Set<string>();
  for (const [parent, entries] of tree.children) {
    for (const entry of entries) if (entry.first) keys.add(linkKey(parent, entry.fileId));
  }
  return keys;
}

/** Key of the link from `source` to `target` (expandingLinks, layout edges). */
export function linkKey(source: string, target: string): string {
  return `${source}\u0000${target}`;
}

/**
 * Expand the root as the preprocessor does, assuming every file has an include guard.
 * `rootLines`: the root's include lines to follow (a pass of a `.shader`); all by default.
 */
export function includeTree(graph: IncludeGraph, root: string, rootLines?: ReadonlySet<number>): IncludeTree {
  const children = new Map<string, TreeEntry[]>();
  const firstAt = new Map<string, { parent: string; line: number }>();
  if (!graph.files.has(root)) return { root, children };
  firstAt.set(root, { parent: root, line: 0 });

  const includeLines = (fileId: string): Array<[line: number, target: string]> => {
    const entries: Array<[number, string]> = [];
    for (const link of includesOf(graph, fileId)) {
      if (link.inactive !== null) continue;
      for (const line of link.lines) {
        if (fileId === root && rootLines && !rootLines.has(line)) continue;
        entries.push([line, link.target]);
      }
    }
    return entries.sort((a, b) => a[0] - b[0] || compareText(a[1], b[1]));
  };

  // Depth first in line order, iteratively: a file's own includes are expanded before the
  // next line of its parent, as the preprocessor reads them.
  const work: Array<{ fileId: string; entries: Array<[number, string]>; next: number }> = [
    { fileId: root, entries: includeLines(root), next: 0 },
  ];
  children.set(root, []);
  while (work.length > 0) {
    const frame = work[work.length - 1]!;
    if (frame.next >= frame.entries.length) {
      work.pop();
      continue;
    }
    const [line, target] = frame.entries[frame.next]!;
    frame.next += 1;
    const earlier = firstAt.get(target);
    const at = earlier ?? { parent: frame.fileId, line };
    children.get(frame.fileId)!.push({ fileId: target, line, first: !earlier, firstAt: at });
    if (earlier) continue;
    firstAt.set(target, at);
    children.set(target, []);
    work.push({ fileId: target, entries: includeLines(target), next: 0 });
  }
  return { root, children };
}
