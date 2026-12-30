// The kernels of a compute shader. Unity compiles the file once for each, with
// the macros that its `#pragma kernel` line gives and no other kernel's.

import { fileTokens } from "../lexer/lexer";
import { pragmaText } from "../preprocess/preprocessor";
import type { SourceFile } from "../text/source-file";

/** `line`: of the pragma. */
export type Kernel = { name: string; line: number; macros: Readonly<Record<string, string>> };

/**
 * What `#pragma kernel K A B=2` says, given its text after `#pragma`; null for
 * another pragma. Unity takes a name or a number after `=`, which is 1 without
 * one, and lets a comma or a semicolon stand between the macros (measured,
 * tests/programs.unity.json).
 */
export function kernelPragma(text: string): Omit<Kernel, "line"> | null {
  const [, name, rest] = /^kernel\s+([A-Za-z_]\w*)(.*)$/s.exec(text) ?? [];
  if (name === undefined) return null;
  return { name, macros: Object.fromEntries([...rest.matchAll(/(?<![^\s,;])([A-Za-z_]\w*)(?:\s*=\s*(\w*))?/g)].map(([, macro, value]) => [macro, value || "1"])) };
}

/** The first pragma of each name, which is the one that counts. */
export function uniqueKernels(kernels: readonly Kernel[]): Kernel[] {
  return kernels.filter(({ name }, i) => kernels.findIndex((other) => other.name === name) === i);
}

/** Whether Unity compiles the same code for both. */
export const sameMacros = (a: Pick<Kernel, "macros">, b: Pick<Kernel, "macros">): boolean => macrosKey(a) === macrosKey(b);
const macrosKey = ({ macros }: Pick<Kernel, "macros">) => Object.entries(macros).map(([name, value]) => `${name}=${value}`).sort().join(" ");

const kernelsCache = new WeakMap<SourceFile, readonly Kernel[]>();

/** The kernels that the file itself names, in any branch. Those of its includes cannot be told from its text. */
export function kernelsOf(file: SourceFile): readonly Kernel[] {
  let kernels = kernelsCache.get(file);
  if (!kernels) kernelsCache.set(file, kernels = file.text.includes("kernel") ? scanKernels(file) : []);
  return kernels;
}

function scanKernels(file: SourceFile): Kernel[] {
  const tokens = fileTokens(file);
  const found: Kernel[] = [];
  tokens.forEach(({ kind, start }, i) => {
    if (kind !== "hash" || tokens[i + 1]?.text !== "pragma" || tokens[i + 2]?.text !== "kernel") return;
    let end = i + 2;
    while (end < tokens.length && !tokens[end].atLineStart && tokens[end].kind !== "eof") end += 1;
    const kernel = kernelPragma(pragmaText(tokens.slice(i + 2, end)));
    if (kernel) found.push({ ...kernel, line: file.lineOf(start) });
  });
  return uniqueKernels(found);
}

/** The place in `kernelsOf` of the first kernel of each set of macros: together they compile every line that any kernel does. */
export function distinctKernels(file: SourceFile): number[] {
  const kernels = kernelsOf(file);
  return kernels.flatMap((kernel, i) => (kernels.findIndex((other) => sameMacros(kernel, other)) === i ? [i] : []));
}
