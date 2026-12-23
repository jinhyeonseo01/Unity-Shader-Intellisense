import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_INCLUDERS_DEPTH,
  DEFAULT_INCLUDES_DEPTH,
  FOLDER_GROUP_LIMIT,
  buildIncludeGraph,
  closure,
  columnFiles,
  expandingLinks,
  groupColumn,
  includeTree,
  includesOf,
  includersOf,
  linkKey,
  neighborhood,
  pathsBetween,
  shaderPasses,
  type IncludeGraph,
  type ShaderStructureRow,
} from "../../../libs/include-graph/src/include-graph-model";
import type { ReferenceGraphManifest } from "../../../libs/include-graph/src/types";
import { ROW_HEIGHT, layoutNeighborhood, type GraphLayout } from "../../../libs/include-graph/src/neighbor-layout";
import { STRUCTURE_COLLAPSE_LIMIT, layoutStructure } from "../../../libs/include-graph/src/structure-layout";
import { packageLineWith } from "../../_lib/package-lines";

// The include graph model against the current Index v6 (apps/site/public/generated/v6,
// current.json; `pnpm verify` brings it up to date first): measured counts, a `.shader`'s passes, the
// preprocessing-order tree, and synthetic graphs for cycles and pass heads. The
// counts are measured for the current packages; include lines are found by their
// text (packageLineWith).

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  assert(a === e, `${message}: expected ${e}, got ${a}`);
}

const indexRoot = path.join(process.cwd(), "apps", "site", "public", "generated", "v6");
const dataDir = path.join(indexRoot, (JSON.parse(fs.readFileSync(path.join(indexRoot, "current.json"), "utf8")) as { root: string }).root);
type V6Manifest = {
  files: Array<{ fileId: string; key: string; language: string }>;
  includeGraph: Array<[number, number, string, string, number, number]>;
};
const v6 = JSON.parse(fs.readFileSync(path.join(dataDir, "manifest.json"), "utf8")) as V6Manifest;

// The viewer's manifest shape (index-v6-bridge `indexIncludeGraph`, bootstrap `loadManifest`).
function viewerManifest(): ReferenceGraphManifest {
  return {
    files: v6.files.map((file) => ({
      fileId: file.fileId,
      fileKey: file.key,
      displayPath: file.fileId,
      language: file.language === "shaderlab" ? "shaderlab" : "hlsl",
    })),
    includeGraph: v6.includeGraph.map(([from, line, target, literal, col]) => ({
      sourceFileId: v6.files[from]!.fileId,
      target,
      range: { start: { line, col }, end: { line, col: col + literal.length } },
    })),
  };
}

function structureRows(fileId: string): ShaderStructureRow[] {
  const key = v6.files.find((file) => file.fileId === fileId)!.key;
  const unit = JSON.parse(fs.readFileSync(path.join(dataDir, "units", `${key}.json`), "utf8")) as {
    structure?: Array<[string, string, string, number, number, number, string | null]>;
  };
  return (unit.structure ?? [])
    .filter((row) => row[1] === "pass" || row[1] === "subshader")
    .map((row) => ({ kind: row[1] as "pass" | "subshader", name: row[2], lightMode: row[6] ?? null, line: row[3] }));
}

const URP = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/";
const LIT = "Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader";
const LIGHTING = `${URP}Lighting.hlsl`;
const short = (fileId: string): string => fileId.slice(fileId.lastIndexOf("/") + 1);

// Counts taken straight from the manifest's include edges, without the model, so the
// checks below follow the packages instead of fixed numbers.
const fileIds = new Set(v6.files.map((file) => file.fileId));
const rawLines = new Map<string, Array<[string, number]>>();
for (const [from, line, target] of v6.includeGraph) {
  if (!fileIds.has(target)) continue;
  const source = v6.files[from]!.fileId;
  rawLines.set(source, [...(rawLines.get(source) ?? []), [target, line]]);
}
const rawTargets = (fileId: string): Set<string> => new Set((rawLines.get(fileId) ?? []).map(([target]) => target));
const rawReach = (start: string): Set<string> => {
  const seen = new Set([start]);
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    for (const target of rawTargets(queue[head]!)) if (!seen.has(target)) seen.add(target), queue.push(target);
  }
  return seen;
};
// u → v is redundant when another include w of u reaches v (the packages have no cycles).
const rawRedundant = (u: string, v: string): boolean => [...rawTargets(u)].some((w) => w !== v && rawReach(w).has(v));
const rawClosure = (root: string) => {
  const nodes = rawReach(root);
  const links = [...nodes].flatMap((u) => [...rawTargets(u)].filter((v) => nodes.has(v)).map((v) => [u, v] as const));
  return { nodes: nodes.size, links: links.length, reduced: links.filter(([u, v]) => !rawRedundant(u, v)).length };
};
const rawIncludes = (fileId: string): Array<[string, number]> =>
  (rawLines.get(fileId) ?? []).map(([target, line]): [string, number] => [short(target), line]).sort((a, b) => a[1] - b[1]);

const started = performance.now();
const graph = buildIncludeGraph(viewerManifest());
const buildMs = performance.now() - started;

// ---- whole graph ----
{
  let links = 0;
  let redundant = 0;
  for (const list of graph.includes.values()) {
    links += list.length;
    redundant += list.filter((link) => link.redundant).length;
  }
  assertEqual(graph.files.size, v6.files.length, "files");
  assertEqual(links, [...fileIds].reduce((n, fileId) => n + rawTargets(fileId).size, 0), "unique include links");
  assert(redundant > 0 && redundant < links, `redundant links: ${redundant}`);
  for (const list of graph.includes.values()) {
    for (let i = 1; i < list.length; i += 1) {
      assert(list[i - 1]!.lines[0]! <= list[i]!.lines[0]!, `includes of ${list[i]!.source} are in line order`);
    }
  }
  const core = "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl";
  assertEqual(includersOf(graph, core).length, [...fileIds].filter((fileId) => rawTargets(fileId).has(core)).length, "Core.hlsl includers");
}

// ---- Lit.shader closure ----
{
  const all = closure(graph, LIT, "down", false);
  const reduced = closure(graph, LIT, "down", true);
  const raw = rawClosure(LIT);
  assertEqual(all.nodes.size, raw.nodes, "Lit.shader closure files");
  assertEqual(all.links.length, raw.links, "Lit.shader closure links");
  assertEqual(reduced.links.length, raw.reduced, "Lit.shader closure links without redundant ones");
  assertEqual(closure(graph, LIGHTING, "down", false).nodes.size, rawReach(LIGHTING).size, "Lighting.hlsl closure");
}

// ---- Lighting.hlsl: direct includes, redundant links, includer folders ----
{
  assertEqual(includesOf(graph, LIGHTING).map((link) => [short(link.target), link.lines[0]]), rawIncludes(LIGHTING), "Lighting.hlsl includes in line order");
  assertEqual(
    includesOf(graph, LIGHTING).filter((link) => !link.redundant).map((link) => short(link.target)),
    rawIncludes(LIGHTING).map(([name]) => name).filter((name) => !rawRedundant(LIGHTING, `${[...rawTargets(LIGHTING)].find((t) => short(t) === name)}`)),
    "Lighting.hlsl includes no other include brings in",
  );
  const includers = includersOf(graph, LIGHTING).map((link) => link.source);
  assertEqual(includers.length, [...fileIds].filter((fileId) => rawTargets(fileId).has(LIGHTING)).length, "Lighting.hlsl includers");
  assert(includers.length > FOLDER_GROUP_LIMIT, "Lighting.hlsl has more includers than the folder limit");
  const groups = groupColumn(graph, includers);
  assert(groups.every((item) => item.type === "folder"), "includers > limit: folder groups");
  assertEqual(groups.length, new Set(includers.map((fileId) => graph.files.get(fileId)!.folder)).size, "Lighting.hlsl includer folders");
  assertEqual(groups.reduce((n, item) => n + (item.type === "folder" ? item.fileIds.length : 0), 0), includers.length, "grouped includers");
  assertEqual(groupColumn(graph, includers.slice(0, FOLDER_GROUP_LIMIT)).length, FOLDER_GROUP_LIMIT, "limit: still files");
}

// ---- neighbourhood at the default depth ----
{
  const depth = { down: 2, up: 2 };
  const lit = neighborhood(graph, LIT, depth);
  assertEqual(lit.columns.size - 1, 45, "Lit.shader: files within 2 columns");
  assertEqual(columnFiles(graph, lit, 1).length, rawTargets(LIT).size, "Lit.shader column 1: its includes");
  assertEqual(columnFiles(graph, lit, 2).length, 30, "Lit.shader column 2");
  assert(lit.links.every((link) => lit.columns.has(link.source) && lit.columns.has(link.target)), "links between visible files");

  const lighting = neighborhood(graph, LIGHTING, depth);
  const down = [...lighting.columns.values()].filter((c) => c > 0).length;
  const up = [...lighting.columns.values()].filter((c) => c < 0).length;
  assertEqual([down, up], [41, 52], "Lighting.hlsl: includes / includers within 2 columns");
  assertEqual(columnFiles(graph, lighting, 1).map(short), rawIncludes(LIGHTING).map(([name]) => name), "Lighting.hlsl column 1 in line order");

  const one = neighborhood(graph, LIGHTING, { down: 1, up: 0 });
  const realtime = `${URP}RealtimeLights.hlsl`;
  assertEqual(one.hiddenDown.get(realtime), [...rawTargets(realtime)].filter((fileId) => !one.columns.has(fileId)).length, "RealtimeLights.hlsl: +N for its includes not yet visible");
  const opened = neighborhood(graph, LIGHTING, { down: 1, up: 0, expandedDown: new Set([realtime]) });
  assertEqual(columnFiles(graph, opened, 2).map(short), [
    "Clustering.hlsl", "DeclareExposureTexture.hlsl", "Input.hlsl", "Light.hlsl", "Lightmaps.hlsl", "RealtimeLights.deprecated.hlsl", "Shadows.hlsl", "VolumetricFog.hlsl", "LightCookie.hlsl",
  ], "opened RealtimeLights.hlsl (folder, then name)");
  assertEqual(opened.columns.get(`${URP}AmbientOcclusion.hlsl`), 1, "an opened file keeps a visible file's column");
  assertEqual(opened.hiddenDown.get(`${URP}RealtimeLights.hlsl`), undefined, "opened: no badge");
}

// ---- Lit.shader passes ----
{
  const litLines = includesOf(graph, LIT).flatMap((link) => link.lines);
  const passes = shaderPasses(structureRows(LIT), litLines);
  assertEqual(passes.map((pass) => pass.name), [
    "ForwardLit", "ShadowCaster", "GBuffer", "DepthOnly", "DepthNormals", "Meta", "Universal2D", "MotionVectors", "XRMotionVectors",
  ], "Lit.shader passes");
  assertEqual(passes.reduce((n, pass) => n + pass.lines.length, 0), litLines.length, "every include line in one pass");
  const forward = passes[0]!;
  // ForwardLit is the first pass: each of its includes is the file's first include line.
  const forwardIncludes = ["FoveatedRenderingKeywords.hlsl", "RenderingLayers.hlsl", "Fog.hlsl", "ProbeVolumeVariants.hlsl", "DOTS.hlsl", "LitInput.hlsl", "LitForwardPass.hlsl"];
  assertEqual(forward.lines, forwardIncludes.map((name) => packageLineWith(LIT, `/${name}"`)), "ForwardLit include lines");
  const view = neighborhood(graph, LIT, { down: 1, up: 0, focusLines: new Set(forward.lines) });
  assertEqual(columnFiles(graph, view, 1).map(short), forwardIncludes, "Lit.shader ForwardLit column 1");

  // Each pass is its own preprocessing: LitInput.hlsl is a first inclusion in every pass.
  for (const pass of passes) {
    const tree = includeTree(graph, LIT, new Set(pass.lines));
    const litInput = tree.children.get(LIT)!.find((entry) => short(entry.fileId) === "LitInput.hlsl");
    assert(litInput?.first, `${pass.name}: LitInput.hlsl first included in the pass`);
  }
}

// ---- preprocessing-order tree ----
{
  const tree = includeTree(graph, LIGHTING);
  const empty = new Set(["GlobalIllumination.hlsl", "RealtimeLights.hlsl", "AmbientOcclusion.hlsl", "Macros.hlsl"]);
  assertEqual(tree.children.get(LIGHTING)!.map((entry) => [short(entry.fileId), entry.line, entry.first]),
    rawIncludes(LIGHTING).map(([name, line]) => [name, line, !empty.has(name)]), "Lighting.hlsl tree: guards make four include lines empty");
  const gi = tree.children.get(LIGHTING)!.find((entry) => short(entry.fileId) === "GlobalIllumination.hlsl")!;
  assert(gi.firstAt.parent !== LIGHTING, "GlobalIllumination.hlsl first comes in below Debugging3D.hlsl");
  const firsts = [...tree.children.values()].flat().filter((entry) => entry.first).length;
  assertEqual(firsts, rawReach(LIGHTING).size - 1, "every file of the closure is first included once");

  // The links whose include line expands the file: what the graph marks as not empty.
  const expanding = expandingLinks(tree);
  assert(!expanding.has(linkKey(LIGHTING, `${URP}RealtimeLights.hlsl`)), "Lighting.hlsl → RealtimeLights.hlsl is an empty line");
  assert(expanding.has(linkKey(LIGHTING, `${URP}BRDF.hlsl`)), "Lighting.hlsl → BRDF.hlsl expands");
  const cg = "<BUILTIN>/UnityCG.cginc";
  const cgExpanding = expandingLinks(includeTree(graph, cg));
  assert(cgExpanding.has(linkKey(cg, "<BUILTIN>/UnityShaderVariables.cginc")), "UnityCG.cginc expands UnityShaderVariables.cginc although the link is redundant");
  assert(!cgExpanding.has(linkKey("<BUILTIN>/UnityShaderUtilities.cginc", "<BUILTIN>/UnityShaderVariables.cginc")), "UnityShaderUtilities.cginc meets UnityShaderVariables.cginc already in");
  assert(includesOf(graph, cg).find((link) => link.target === "<BUILTIN>/UnityShaderVariables.cginc")!.redundant, "UnityCG.cginc → UnityShaderVariables.cginc is redundant");
}

// ---- paths: why Random.hlsl is in Lit.shader ----
{
  // The chain the preprocessor takes: from Random.hlsl up the files that first brought each in.
  const target = "Packages/com.unity.render-pipelines.core/ShaderLibrary/Random.hlsl";
  const firstAt = new Map<string, string>();
  for (const entries of includeTree(graph, LIT).children.values()) {
    for (const entry of entries) if (entry.first) firstAt.set(entry.fileId, entry.firstAt.parent);
  }
  const chain = [target];
  while (chain[0] !== LIT && firstAt.has(chain[0]!)) chain.unshift(firstAt.get(chain[0]!)!);
  assert(chain[0] === LIT && chain.length > 2, `Random.hlsl comes into Lit.shader through other files (${chain.length})`);
  for (const reduced of [false, true]) {
    const paths = pathsBetween(graph, LIT, target, reduced);
    for (const fileId of chain) assert(paths.nodes.has(fileId), `path to Random.hlsl passes ${short(fileId)}`);
    if (reduced) continue;
    for (let i = 1; i < chain.length; i += 1) {
      assert(paths.links.some((link) => link.source === chain[i - 1] && link.target === chain[i]), `path link ${short(chain[i - 1]!)} → ${short(chain[i]!)}`);
    }
  }
  assertEqual(pathsBetween(graph, LIGHTING, LIT, false).nodes.size, 0, "no path against the include direction");
}

// ---- determinism ----
{
  const again = buildIncludeGraph(viewerManifest());
  const snapshot = (g: IncludeGraph): string => JSON.stringify({
    view: [...neighborhood(g, LIGHTING, { down: 3, up: 3 }).columns],
    tree: [...includeTree(g, LIT).children],
    redundant: [...g.includes.values()].flat().filter((link) => link.redundant).map((link) => `${link.source}>${link.target}`),
  });
  assertEqual(snapshot(again), snapshot(graph), "same input, same output");
}

// ---- synthetic: the includes of one pass, with lines that are not compiled and a path without a file ----
{
  const file = (fileId: string, missing?: string) => ({ fileId, fileKey: fileId, displayPath: fileId, language: "hlsl" as const, ...(missing ? { missing } : {}) });
  const edge = (sourceFileId: string, target: string, line: number, inactive?: string) =>
    ({ sourceFileId, target, range: { start: { line, col: 1 }, end: { line, col: 1 } }, ...(inactive ? { inactive } : {}) });
  const g = buildIncludeGraph({
    files: [file("Assets/s.shader"), file("Assets/a.hlsl"), file("Assets/b.hlsl"), file("Assets/c.hlsl"), file("?gone.hlsl", "no file")],
    includeGraph: [
      edge("Assets/s.shader", "Assets/c.hlsl", 1, "#ifdef OFF"), edge("Assets/s.shader", "Assets/a.hlsl", 2), edge("Assets/s.shader", "?gone.hlsl", 3),
      edge("Assets/a.hlsl", "Assets/b.hlsl", 1), edge("Assets/a.hlsl", "Assets/b.hlsl", 5, "#ifdef OFF"), edge("Assets/b.hlsl", "Assets/c.hlsl", 1),
    ],
  });
  const link = (from: string, to: string) => includesOf(g, `Assets/${from}`).find(({ target }) => target === to)!;
  assertEqual(link("s.shader", "Assets/c.hlsl").inactive, "#ifdef OFF", "a link whose lines are all off is off");
  assert(!link("a.hlsl", "Assets/b.hlsl").inactive, "one line that is compiled makes the link one");
  assert(g.files.get("?gone.hlsl")!.missing === "no file", "a path without a file is a node that says so");
  assertEqual(includeTree(g, "Assets/s.shader").children.get("Assets/s.shader")!.map(({ fileId }) => fileId), ["Assets/a.hlsl", "?gone.hlsl"], "the read order leaves out what is not compiled");
  assertEqual([...pathsBetween(g, "Assets/s.shader", "Assets/c.hlsl", false).nodes].sort(), ["Assets/a.hlsl", "Assets/b.hlsl", "Assets/c.hlsl", "Assets/s.shader"], "the way that is compiled");
}

// ---- synthetic: cycles, multiple lines, heads of shader and SubShader ----
{
  const file = (fileId: string) => ({ fileId, fileKey: fileId, displayPath: fileId, language: "hlsl" as const });
  const edge = (sourceFileId: string, target: string, line: number) => ({ sourceFileId, target, range: { start: { line, col: 1 }, end: { line, col: 2 } } });
  const g = buildIncludeGraph({
    files: ["u", "a", "b", "c", "x"].map((id) => file(`Packages/com.unity.render-pipelines.universal/${id}.hlsl`)),
    includeGraph: [
      edge("Packages/com.unity.render-pipelines.universal/u.hlsl", "Packages/com.unity.render-pipelines.universal/a.hlsl", 1),
      edge("Packages/com.unity.render-pipelines.universal/u.hlsl", "Packages/com.unity.render-pipelines.universal/b.hlsl", 2),
      edge("Packages/com.unity.render-pipelines.universal/u.hlsl", "Packages/com.unity.render-pipelines.universal/c.hlsl", 3),
      edge("Packages/com.unity.render-pipelines.universal/u.hlsl", "Packages/com.unity.render-pipelines.universal/c.hlsl", 9),
      edge("Packages/com.unity.render-pipelines.universal/a.hlsl", "Packages/com.unity.render-pipelines.universal/b.hlsl", 1),
      edge("Packages/com.unity.render-pipelines.universal/b.hlsl", "Packages/com.unity.render-pipelines.universal/a.hlsl", 1),
      edge("Packages/com.unity.render-pipelines.universal/a.hlsl", "Packages/com.unity.render-pipelines.universal/c.hlsl", 2),
      edge("Packages/com.unity.render-pipelines.universal/u.hlsl", "Packages/com.unity.render-pipelines.universal/missing.hlsl", 4),
    ],
  });
  const redundant = (s: string, t: string) => includesOf(g, `Packages/com.unity.render-pipelines.universal/${s}.hlsl`).find((link) => link.target === `Packages/com.unity.render-pipelines.universal/${t}.hlsl`)!.redundant;
  assert(!redundant("u", "a") && !redundant("u", "b"), "a and b include each other: neither link of u is redundant");
  assert(redundant("u", "c"), "u → c is redundant through a");
  assertEqual(includesOf(g, "Packages/com.unity.render-pipelines.universal/u.hlsl").find((link) => link.target === "Packages/com.unity.render-pipelines.universal/c.hlsl")!.lines, [3, 9], "two lines, one link");
  assertEqual(includesOf(g, "Packages/com.unity.render-pipelines.universal/u.hlsl").length, 3, "a target that is not a file is dropped");
  const view = neighborhood(g, "Packages/com.unity.render-pipelines.universal/a.hlsl", { down: 6, up: 6 });
  assertEqual(view.columns.get("Packages/com.unity.render-pipelines.universal/b.hlsl"), 1, "a file on both sides keeps the includes side");

  const passes = shaderPasses([
    { kind: "subshader", name: "SubShader 0", lightMode: null, line: 10 },
    { kind: "pass", name: "A", lightMode: "UniversalForward", line: 20 },
    { kind: "pass", name: "Pass 1", lightMode: null, line: 30 },
    { kind: "subshader", name: "SubShader 1", lightMode: null, line: 40 },
    { kind: "pass", name: "C", lightMode: "C", line: 50 },
  ], [5, 12, 22, 33, 45, 55]);
  assertEqual(passes, [
    { name: "A", label: "SubShader 0 · A (UniversalForward)", subshader: 0, lines: [5, 12, 22] },
    { name: "Pass 1", label: "SubShader 0 · Pass 1", subshader: 0, lines: [5, 12, 33] },
    { name: "C", label: "SubShader 1 · C", subshader: 1, lines: [5, 45, 55] },
  ], "shader and SubShader heads come first in each pass; labels add LightMode and SubShader");
}

// ---- layouts (G2 neighbourhood, G5 structure): no two rows overlap ----
let structureMs = 0;
{
  const measure = (text: string): number => text.length * 7;
  const overlaps = (layout: GraphLayout): string[] => {
    const found: string[] = [];
    const rows = layout.rows;
    for (let i = 0; i < rows.length; i += 1) {
      for (let j = i + 1; j < rows.length; j += 1) {
        const a = rows[i]!;
        const b = rows[j]!;
        if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + ROW_HEIGHT && b.y < a.y + ROW_HEIGHT) found.push(`${a.key} × ${b.key}`);
      }
    }
    return found;
  };
  for (const name of [LIT, LIGHTING, "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl", "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"]) {
    const view = neighborhood(graph, name, { down: DEFAULT_INCLUDES_DEPTH, up: DEFAULT_INCLUDERS_DEPTH });
    const layout = layoutNeighborhood(graph, view, { groupFolders: true, showRedundant: true, openGroups: new Set(), fullGroups: new Set(), measure });
    assertEqual(overlaps(layout), [], `${name}: neighbourhood rows do not overlap`);
    // With folders grouped the first view stays small: at most 70 cells (three include
    // columns open Core.hlsl with 62).
    if (!name.includes("Common")) assert(layout.rows.length <= 70, `${name}: at most 70 cells at first (${layout.rows.length})`);
  }

  const options = { side: "down" as const, direction: "LR" as const, groupFolders: false, openFolders: new Set<string>(), measure };
  // The first layout pays for warming up; the 16 ms budget is about the next ones.
  const lit = layoutStructure(graph, LIT, options);
  const started = performance.now();
  for (let i = 0; i < 5; i += 1) layoutStructure(graph, LIT, options);
  structureMs = (performance.now() - started) / 5;
  const raw = rawClosure(LIT);
  assertEqual([lit.subgraph.nodes.size, lit.subgraph.links.length], [raw.nodes, raw.links], "Lit structure: the closure's files and links");
  assertEqual(lit.edges.filter((edge) => !edge.redundant).length, raw.reduced, "Lit structure: the reduction is laid out, the rest drawn over it");
  assertEqual(overlaps(lit), [], "Lit structure rows do not overlap");
  // Redundant links take no part in the layout (it has no option for them): they are
  // drawn afterwards. Every edge leaves its source's right border and enters its
  // target's left border at mid-height, whatever bend points dagre made.
  assert(lit.edges.some((edge) => edge.redundant), "Lit structure has redundant links to draw over the layout");
  const mid = ROW_HEIGHT / 2;
  for (const edge of lit.edges) {
    const from = lit.rowByKey.get(edge.from)!;
    const to = lit.rowByKey.get(edge.to)!;
    assert(edge.path.startsWith(`M${from.x + from.width},${from.y + mid} `), `${edge.key}: leaves the right border`);
    assert(edge.path.endsWith(` ${to.x},${to.y + mid}`), `${edge.key}: enters the left border`);
  }
  const tb = layoutStructure(graph, LIT, { ...options, direction: "TB", groupFolders: true });
  assertEqual(overlaps(tb), [], "Lit structure, top to bottom with folder boxes: rows do not overlap");
  assert(tb.boxes.length > 0, "folder boxes are drawn");
  const lr = layoutStructure(graph, LIT, { ...options, groupFolders: true });
  assertEqual(overlaps(lr), [], "Lit structure, left to right with folder boxes: rows do not overlap");
  const lefts = new Map<number, Set<number>>();
  for (const row of lr.rows) lefts.set(row.column, (lefts.get(row.column) ?? new Set()).add(row.x));
  assertEqual([...lefts.values()].filter((set) => set.size > 1).length, 0, "left to right: the rows of a layer share one left edge");
  for (const box of lr.boxes) {
    const folder = box.label;
    for (const row of lr.rows) {
      if (row.kind !== "file" || !row.fileId.startsWith(`${folder}/`) || row.fileId.slice(folder.length + 1).includes("/")) continue;
      assert(row.x >= box.x && row.x + row.width <= box.x + box.width, `${row.fileId} stays inside its folder box`);
    }
  }
  const forward = layoutStructure(graph, LIT, { ...options, focusLines: new Set(shaderPasses(structureRows(LIT), includesOf(graph, LIT).flatMap((link) => link.lines))[0]!.lines) });
  assert(forward.subgraph.nodes.size < raw.nodes && forward.subgraph.nodes.size > 10, `one Pass draws fewer files (${forward.subgraph.nodes.size})`);
  const common = layoutStructure(graph, "Packages/com.unity.render-pipelines.core/ShaderLibrary/Common.hlsl", { ...options, side: "up", groupFolders: true });
  assert(common.subgraph.nodes.size > STRUCTURE_COLLAPSE_LIMIT && common.collapsed, `Common.hlsl includers start with closed folders (${common.subgraph.nodes.size} files)`);
  assert(common.rows.length < 80, `closed folders keep the rows few (${common.rows.length})`);
}

console.log(`[check-include-graph-model] ok (build ${buildMs.toFixed(1)} ms for ${graph.files.size} files; Lit structure layout ${structureMs.toFixed(1)} ms)`);
