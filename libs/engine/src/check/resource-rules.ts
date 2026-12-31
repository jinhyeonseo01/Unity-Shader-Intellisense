// What a program does with its resources where it runs: atomic operations,
// texel offsets, samples of whole numbers and counters.

import type { BoundSymbol } from "../bind/binder";
import type { Expr } from "../hlsl/ast";
import { message } from "../text/message";
import { componentCount } from "../types/conversion";
import { isFormatted, objectTraits } from "../types/objects";
import { baseOf, dims, isFloatBase, isNumeric, typeToString } from "../types/type";
import { fittingSignature, type Call } from "./calls";
import type { Entry } from "./entries";
import { tokenSpan, type Unit } from "./finding";
import type { Frame, LiveCode, LiveReport } from "./live-code";

const ATOMIC = /^Interlocked(?:Add|And|Max|Min|Or|Xor|Exchange|CompareExchange|CompareStore|CompareExchangeFloatBitwise|CompareStoreFloatBitwise)$/;
// One of the compilers exchanges a float.
const COMPUTES = /^Interlocked(?:Add|And|Max|Min|Or|Xor)$/;
const FILTERS = /^Sample(?:Level|Bias|Grad|Cmp|CmpLevelZero)?$/;
const OFFSET = { least: -8, most: 7 };
const COUNTERS = new Set(["IncrementCounter", "DecrementCounter"]);

// What cs_5_0 has for one group.
const GROUP_BYTES = 32768;
const NUMBER_BYTES = 4;

type ResourceRules = {
  name: (expr: Extract<Expr, { kind: "Ident" }>, frame: Frame) => void;
  call: (call: Call, frame: Frame) => void;
  /** Whether the call samples whole numbers, which is wrong where the sample is used. */
  samplesWhole: (call: Call) => boolean;
};

export function resourceRules(unit: Unit, live: LiveCode, at: LiveReport): ResourceRules {
  const counted = new Map<Entry, Map<string, string>>();
  const groupShared = new Map<Entry, Map<string, number>>();

  /** The variable that the target is in, and the element of a resource, where it is one. */
  const rootOf = (target: Expr): { element: Expr | null; symbol: BoundSymbol | undefined } => {
    let expr = target;
    while (expr.kind === "Member" || expr.kind === "Index") {
      if (expr.kind === "Index" && expr.object.valueType?.k === "object") return { element: expr, symbol: undefined };
      expr = expr.object;
    }
    return { element: null, symbol: live.symbolOf(expr) };
  };

  const atomic = (name: string, target: Expr, { entry }: Frame) => {
    const { element, symbol } = rootOf(target);
    const type = target.valueType;
    const container = element?.kind === "Index" ? element.object.valueType : undefined;
    const traits = container?.k === "object" ? objectTraits(container.name) : undefined;
    if (symbol ? (symbol.kind === "variable" || symbol.kind === "parameter") && !symbol.modifiers?.includes("groupshared") : false) {
      at(entry, "HLSL_ATOMIC", target, message("hlsl.atomicTarget", { name }));
    } else if (container && traits && element !== target && traits.access !== "read" && isFormatted(traits)) {
      at(entry, "HLSL_ATOMIC", target, message("hlsl.atomicPart", { name, type: typeToString(container) }));
    } else if (type && isNumeric(type) && (type.k !== "scalar" || (COMPUTES.test(name) && /^(?:bool|half|float)$/.test(type.base)))) {
      at(entry, "HLSL_ATOMIC", target, message("hlsl.atomicType", { name, type: typeToString(type) }));
    }
  };

  /** Each component of the value, where all are known. */
  const componentsOf = (expr: Expr): number[] | null => {
    const count = expr.valueType && dims(expr.valueType)?.cols;
    if (expr.constant !== undefined) return [expr.constant];
    if (expr.kind === "Constructor") {
      const parts = expr.args.map(componentsOf);
      return parts.every((part) => part !== null) ? parts.flat() : null;
    }
    const symbol = expr.kind === "Ident" ? live.symbolOf(expr) : undefined;
    return count && symbol?.modifiers?.includes("static") && symbol.modifiers.includes("const") && symbol.init ? componentsOf(symbol.init) : null;
  };

  const offset = (call: Call, frame: Frame) => {
    const taken = fittingSignature(unit, call);
    const value = call.args[taken?.params.findIndex((param) => /\boffset$/.test(param)) ?? -1];
    if (!value) return;
    if (live.varies(value, frame)) at(frame.entry, "HLSL_OFFSET", value, message("hlsl.offsetConstant"));
    else if (componentsOf(value)?.some((part) => part < OFFSET.least || part > OFFSET.most)) at(frame.entry, "HLSL_OFFSET", value, message("hlsl.offsetRange", OFFSET));
  };

  const counter = (call: Call, { entry }: Frame) => {
    const { callee } = call;
    const buffer = callee.kind === "Member" && callee.object.kind === "Ident" ? live.symbolOf(callee.object) : undefined;
    if (callee.kind !== "Member" || !buffer) return;
    const used = counted.get(entry) ?? new Map<string, string>();
    counted.set(entry, used);
    const other = used.get(buffer.id);
    if (other && other !== callee.name) at(entry, "HLSL_COUNTER", tokenSpan(callee.token), message("hlsl.counterBoth", { name: buffer.name }), buffer);
    used.set(buffer.id, other ?? callee.name);
  };

  return {
    name: (expr, { entry }) => {
      const symbol = live.symbolOf(expr);
      if (entry.stage !== "kernel" || !symbol?.modifiers?.includes("groupshared")) return;
      const used = groupShared.get(entry) ?? new Map<string, number>();
      groupShared.set(entry, used);
      if (used.has(symbol.id)) return;
      const sum = () => [...used.values()].reduce((all, bytes) => all + bytes, 0);
      const before = sum();
      used.set(symbol.id, (componentCount(symbol.type, unit.bound.structs) ?? 0) * NUMBER_BYTES);
      if (before <= GROUP_BYTES && sum() > GROUP_BYTES) {
        at(entry, "HLSL_GROUP_SHARED", expr, message("hlsl.groupSharedSize", { entry: entry.symbol.name, most: GROUP_BYTES / 1024 }), symbol);
      }
    },
    call: (call, frame) => {
      const { callee, args } = call;
      if (callee.kind === "Ident" && ATOMIC.test(callee.name) && args[0]) atomic(callee.name, args[0], frame);
      if (callee.kind !== "Member" || callee.object.valueType?.k !== "object") return;
      if (COUNTERS.has(callee.name)) counter(call, frame);
      // A Gather takes any offset.
      else if (FILTERS.test(callee.name) || callee.name === "Load") offset(call, frame);
    },
    samplesWhole: ({ callee }) => {
      const texture = callee.kind === "Member" && FILTERS.test(callee.name) ? callee.object.valueType : undefined;
      const base = texture?.k === "object" && texture.args.length > 0 ? baseOf(texture.args[0]) : null;
      return base !== null && !isFloatBase(base);
    },
  };
}
