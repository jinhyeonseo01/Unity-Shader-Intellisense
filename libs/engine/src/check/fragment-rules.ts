// What only the fragment stage has: `discard`, `clip` and the differences
// between neighboring fragments, which derivatives and most samples need.

import type { Expr, Span } from "../hlsl/ast";
import { message } from "../text/message";
import type { Call } from "./calls";
import { isNumber } from "./data-flow";
import { tokenSpan } from "./finding";
import type { Frame, LiveCode, LiveReport } from "./live-code";
import { hasFragments } from "./stage-rules";

const DERIVATIVES = /^(?:dd[xy](?:_coarse|_fine)?|fwidth)$/;
/** What takes differences between neighboring fragments, and what to call instead of it. */
const GRADIENTS: Record<string, string | undefined> = {
  ddx: "", ddx_coarse: "", ddx_fine: "", ddy: "", ddy_coarse: "", ddy_fine: "", fwidth: "",
  tex2D: "tex2Dlod", tex2Dbias: "tex2Dlod", tex2Dproj: "tex2Dlod", texCUBE: "texCUBElod",
  Sample: "SampleLevel", SampleBias: "SampleLevel", SampleCmp: "SampleCmpLevelZero", CalculateLevelOfDetail: "",
};

const isNegative = (expr: Expr): boolean => (expr.constant ?? 0) < 0 || (expr.kind === "Unary" && expr.op === "-" && isNumber(expr.operand));

type FragmentRules = {
  discard: (token: number, frame: Frame) => void;
  /** `whereUsed`: reports it if the value of the call is used. */
  call: (call: Call, frame: Frame, whereUsed: (report: () => void) => void) => void;
};

export function fragmentRules(live: LiveCode, at: LiveReport): FragmentRules {
  const fragmentOnly = (place: Span, name: string, { entry }: Frame) => {
    const instead = GRADIENTS[name];
    at(entry, "HLSL_STAGE", place, message(instead ? "hlsl.fragmentOnlySample" : "hlsl.fragmentOnly", { name, entry: entry.symbol.name, instead: instead ?? "" }), entry.symbol);
  };

  // FXC computes what a kernel's derivatives of the same value for all threads are.
  const perThread = (expr: Expr, frame: Frame): boolean => {
    switch (expr.kind) {
      case "Ident": {
        const symbol = live.symbolOf(expr);
        if (!symbol || live.isWritten(symbol, frame.fn)) return false;
        if (symbol.kind === "parameter") return !frame.callers.length && /^SV_DispatchThreadID$/i.test(symbol.semantic ?? "");
        return symbol.container !== null && symbol.init !== undefined && perThread(symbol.init, frame);
      }
      case "Member": return perThread(expr.object, frame);
      case "Cast": return perThread(expr.operand, frame);
      case "Constructor": return expr.args.some((arg) => perThread(arg, frame));
      case "Index": return expr.object.valueType?.k === "object" && perThread(expr.index, frame);
      case "Binary": {
        const sides = [[expr.left, expr.right], ...(expr.op === "/" ? [] : [[expr.right, expr.left]])];
        return sides.some(([value, other]) => perThread(value, frame) && !perThread(other, frame)
          && (/^[+-]$/.test(expr.op) || (/^[*/]$/.test(expr.op) && (isNumber(other) || live.varies(other, frame)))));
      }
      default: return false;
    }
  };

  /** Whether the stage does not have the differences that the call takes. */
  const lacksGradients = (name: string, { callee, args }: Call, frame: Frame): boolean => Object.hasOwn(GRADIENTS, name)
    && (callee.kind === "Ident" || (callee.kind === "Member" && callee.object.valueType?.k === "object")) && !frame.entry.derivatives
    && (frame.entry.stage !== "kernel" || !DERIVATIVES.test(name) || args.some((arg) => perThread(arg, frame)));

  return {
    discard: (token, frame) => {
      if (!hasFragments(frame.entry.stage)) fragmentOnly(tokenSpan(token), "discard", frame);
    },
    call: (call, frame, whereUsed) => {
      const { callee, args } = call;
      if (hasFragments(frame.entry.stage) || (callee.kind !== "Ident" && callee.kind !== "Member")) return;
      const { name, token } = callee;
      if (name === "clip" && args.length === 1 && (isNegative(args[0]) || live.varies(args[0], frame))) fragmentOnly(call, name, frame);
      else if (lacksGradients(name, call, frame)) whereUsed(() => fragmentOnly(tokenSpan(token), name, frame));
    },
  };
}
