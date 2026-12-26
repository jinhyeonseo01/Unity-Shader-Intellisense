// The Shader Graphs of a project and the HLSL files their Custom Function
// nodes call, directly or in a subgraph they use.
import { message, type Message } from "@clerin/shader-engine/text/message";
import type { FileLocation } from "@clerin/shader-engine/language-service/locations";
import type { UnitDeclaration } from "@clerin/shader-engine/index/unit-index";
import { isShaderGraph, isSubGraph, readShaderGraph, type GraphArgument, type GraphFunction, type ShaderGraph } from "../project/shader-graph";
import { metaGuid } from "../project/unity-yaml";
import type { ProjectIndex } from "./project-index";

type GraphFile = Pick<ShaderGraph, "subgraphs" | "functions">;
/** `guids`: the subgraphs and the headers by GUID. A graph that cannot be read is not in `files`. */
export type GraphLinks = { files: ReadonlyMap<string, GraphFile>; guids: ReadonlyMap<string, string> };

/** Whether the index holds the time and size of the file instead of its text, which can be megabytes. */
export const isGraphFile = (fileId: string) => isShaderGraph(fileId) || isSubGraph(fileId);
/** The .meta files whose GUIDs graphs name. */
const isLinkedMeta = (fileId: string) => /\.(?:hlsl|cginc|shadersubgraph)\.meta$/i.test(fileId);

/** `assets`: the observed ones; `previous`: the links they had when these were read last. */
export async function indexGraphs(assets: ReadonlyMap<string, string | null>, read: (fileId: string) => Promise<string | null>,
  previous: { links: GraphLinks; assets: ReadonlyMap<string, string | null> } | null, current: () => boolean,
): Promise<GraphLinks | null> {
  const files = new Map<string, GraphFile>();
  const guids = new Map<string, string>();
  for (const [id, observed] of assets) {
    if (!current()) return null;
    // Unity imports nothing below such a folder.
    if (observed === null || id.includes("~/")) continue;
    if (isLinkedMeta(id)) {
      const guid = metaGuid(observed);
      if (guid) guids.set(guid, id.slice(0, -".meta".length));
    } else if (isGraphFile(id)) {
      const known = previous?.assets.get(id) === observed;
      const graph = known ? previous!.links.files.get(id) : readShaderGraph(await read(id) ?? "");
      if (graph) files.set(id, { subgraphs: graph.subgraphs, functions: graph.functions });
    }
  }
  return { files, guids };
}

/** The graphs whose shader reads one of the files, in the order of their paths. */
export function graphsUsing({ files, guids }: GraphLinks, headers: ReadonlySet<string>): string[] {
  const users = new Map<string, string[]>();
  const reached = new Set<string>();
  for (const [id, { subgraphs, functions }] of files) {
    for (const guid of subgraphs) {
      const used = guids.get(guid);
      if (used) users.set(used, [...users.get(used) ?? [], id]);
    }
    if (functions.some(({ source }) => headers.has(guids.get(source) ?? ""))) reached.add(id);
  }
  for (const id of reached) for (const user of users.get(id) ?? []) reached.add(user);
  return [...reached].filter(isShaderGraph).sort();
}

export type GraphFunctionProblem = { at: FileLocation; code: string; message: Message };

type Parameter = GraphArgument & { out: boolean };
const NUMBER = /^(?:float|half|real|fixed|double|min16float|min10float|int|uint|min16int|min16uint|bool)([1-4]?)(?:x([1-4]))?$/;
const dimensions = (type: string) => {
  const found = NUMBER.exec(type);
  return found && { rows: Number(found[1] || 1), columns: Number(found[2] || 1), matrix: found[2] !== undefined };
};
const OBJECT = /^(?:Unity)?(?:Texture(?:2D|2DArray|3D|Cube)|SamplerState)$|^Gradient$/;

/** The parameters of a function's title, as `symbolTitle` writes it. */
function parameters(title: string): Parameter[] {
  const list = title.slice(title.indexOf("(") + 1, title.lastIndexOf(")"));
  const parts = list.trim() ? list.split(/,(?![^<[(]*[>\])])/) : [];
  return parts.map((part) => {
    const words = part.split("=")[0].replace(/<[^>]*>/g, "").trim().split(/\s+/);
    const name = words.at(-1) ?? "";
    return { name, type: name.includes("[") ? null : words.at(-2) ?? null, out: words.includes("out") || words.includes("inout") };
  });
}

/** Whether HLSL converts a value of one type to the other. An unknown type is taken as one that fits. */
function converts(from: string | null, to: string | null): boolean {
  if (from === null || to === null) return true;
  const [a, b] = [dimensions(from), dimensions(to)];
  if (a && b) return a.rows * a.columns === 1 || b.rows * b.columns === 1 || (a.matrix === b.matrix && a.rows >= b.rows && a.columns >= b.columns);
  // A name of the project's own can stand for anything.
  if (a ? !OBJECT.test(to) : !OBJECT.test(from) || !(b || OBJECT.test(to))) return true;
  return from === to;
}

function mismatch(graph: string, called: string, { inputs, outputs }: GraphFunction, takes: Parameter[]): Message | null {
  const passed = [...inputs, ...outputs];
  if (passed.length !== takes.length) return message("graph.argumentCount", { graph, name: called, count: passed.length, expected: takes.length });
  for (const [i, { name, type }] of passed.entries()) {
    const parameter = takes[i];
    const output = i >= inputs.length;
    if (output !== parameter.out) return message(output ? "graph.notOutput" : "graph.notInput", { graph, slot: name, name: called, parameter: parameter.name });
    if (!(output ? converts(parameter.type, type) : converts(type, parameter.type))) {
      return message("graph.argumentType", { graph, slot: name, type: type!, name: called, parameter: parameter.name, expected: parameter.type! });
    }
  }
  return null;
}

/** The Custom Function nodes that call a function this file does not have, or not with their inputs and outputs. */
export function graphFunctionProblems(index: ProjectIndex, fileId: string): GraphFunctionProblem[] {
  const { graphs, units, observations: { inventory } } = index;
  const calls = [...graphs.files].flatMap(([graph, { functions }]) =>
    functions.filter(({ source }) => graphs.guids.get(source) === fileId).map((call) => ({ graph: graph.slice(graph.lastIndexOf("/") + 1), call })));
  const text = inventory.get(fileId);
  if (!calls.length || typeof text !== "string") return [];
  // Different passes can read different declarations of it.
  const declared = new Map<string, UnitDeclaration[]>();
  for (const unit of units) {
    if (unit.fileId !== fileId && !unit.files.has(fileId)) continue;
    for (const rows of unit.files.values()) for (const row of rows) {
      if (row.kind !== "function") continue;
      const known = declared.get(row.name);
      if (!known) declared.set(row.name, [row]);
      else if (!known.includes(row)) known.push(row);
    }
  }
  const problems = new Map<string, GraphFunctionProblem>();
  const report = (at: FileLocation, code: string, said: Message) => problems.set(JSON.stringify([at.line, at.col, said]), { at, code, message: said });
  for (const { graph, call } of calls) {
    // Without a precision of its own the node calls one of the two, which its inputs decide.
    const names = (call.precision ? [call.precision] : ["float", "half"]).map((precision) => `${call.name}_${precision}`);
    const found = names.flatMap((name) => declared.get(name) ?? []);
    if (!found.length) {
      // It can be there in code that is off, or made by a macro.
      if (names.some((name) => new RegExp(`\\b${name}\\b`).test(text)) || text.includes("##")) continue;
      const near = [call.name, `${call.name}_float`, `${call.name}_half`].flatMap((name) => declared.get(name) ?? []).find((row) => row.fileId === fileId);
      report(near ?? { fileId, line: 1, col: 1, length: 0 }, "GRAPH_FUNCTION_MISSING", message("graph.functionMissing", { graph, name: names.join("' / '") }));
      continue;
    }
    for (const name of names) {
      const rows = declared.get(name) ?? [];
      const reasons = rows.map((row) => mismatch(graph, name, call, parameters(row.title)));
      if (!rows.length || reasons.includes(null)) continue;
      const at = rows.findIndex((row) => row.fileId === fileId);
      if (at >= 0) report(rows[at], "GRAPH_FUNCTION_ARGUMENTS", reasons[at]!);
    }
  }
  return [...problems.values()];
}
