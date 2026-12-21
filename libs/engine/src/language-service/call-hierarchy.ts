import type { Location } from "../preprocess/preprocessor";
import type { UnitServices } from "../services/services";
import { directLocation, functionDeclarations, functionKey } from "./source-structure";

export type CallNode = { name: string; selection: Location; body: Location };
export type CallEdge = { node: CallNode; sites: Location[] };

export function callHierarchy(services: UnitServices, target: Location, direction: "prepare" | "incoming" | "outgoing") {
  const boundName = services.boundNameAt(target.fileId, target.start);
  const { bound } = services.unit;
  if (!boundName || boundName.symbol.kind !== "function") return null;
  const key = functionKey(boundName.symbol);
  const symbolsByToken = new Map([...bound.symbols.values()].filter((symbol) => symbol.kind === "function")
    .map((symbol) => [symbol.declToken, symbol]));
  const nodes = new Map<string, CallNode>();
  const bodies: Array<{ key: string; first: number; last: number }> = [];
  for (const fn of functionDeclarations(services)) {
    const symbol = symbolsByToken.get(fn.nameToken);
    const selection = directLocation(services, fn.nameToken);
    if (!symbol || !selection) continue;
    const id = functionKey(symbol);
    const first = directLocation(services, fn.first);
    const last = directLocation(services, fn.last);
    const body = first?.fileId === selection.fileId && last?.fileId === selection.fileId
      && first.start <= selection.start && selection.end <= last.end
      ? { fileId: selection.fileId, start: first.start, end: last.end } : selection;
    if (!nodes.has(id) || fn.body) nodes.set(id, { name: fn.name, selection, body });
    if (fn.body) bodies.push({ key: id, first: fn.body.first, last: fn.body.last });
  }
  const node = nodes.get(key);
  if (!node) return null;
  const edges = new Map<string, CallEdge>();
  if (direction === "prepare") return { node, edges: [] as CallEdge[] };
  bodies.sort((a, b) => a.first - b.first);
  const failed = new Set(bound.issues.flatMap((issue) => issue.kind === "noOverload" ? [issue.token] : []));
  const calls = [...bound.calls].sort((a, b) => a.token - b.token);
  let bodyIndex = 0;
  for (const call of calls) {
    if (!call.symbolId || call.ambiguous || failed.has(call.token)) continue;
    while (bodyIndex < bodies.length && bodies[bodyIndex].last < call.token) bodyIndex += 1;
    const caller = bodies[bodyIndex];
    const callee = bound.symbols.get(call.symbolId);
    if (!caller || call.token < caller.first || !callee) continue;
    const calleeKey = functionKey(callee);
    if (direction === "incoming" ? calleeKey !== key : caller.key !== key) continue;
    const other = direction === "incoming" ? caller.key : calleeKey;
    const adjacent = nodes.get(other);
    const site = directLocation(services, call.token);
    if (!adjacent || !site || site.fileId !== nodes.get(caller.key)?.selection.fileId) continue;
    const edge = edges.get(other) ?? { node: adjacent, sites: [] };
    edge.sites.push(site);
    edges.set(other, edge);
  }
  return { node, edges: [...edges.values()] };
}
