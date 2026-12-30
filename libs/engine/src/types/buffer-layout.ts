// How values lie in a constant buffer, whose registers hold 16 bytes each.

import type { Type } from "./type";

export const REGISTER_BYTES = 16;

/** Bytes that a value takes; null where the rules are not modeled. */
export function bytesInBuffer(type: Type): number | null {
  if (type.k === "array") {
    const element = bytesInBuffer(type.elem);
    return element === null || type.size === null ? null : (type.size - 1) * Math.ceil(element / REGISTER_BYTES) * REGISTER_BYTES + element;
  }
  if (type.k !== "scalar" && type.k !== "vector" && type.k !== "matrix") return null;
  if (/64|double/.test(type.base)) return null;
  if (type.k === "matrix") return (type.cols - 1) * REGISTER_BYTES + type.rows * 4;
  return type.k === "vector" ? type.n * 4 : 4;
}
