// How the answers read. They go into the context of an AI, so each says its
// thing once and leaves out what the reader has.
import type { Gap } from "@clerin/shader-language-server/offline";
import type { ShortPlace } from "./answer";

/** What an answer is kept to. */
export const TEXT_LIMIT = 2000;

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const at = ({ file, line }: ShortPlace) => `${file}:${line}`;
export const indent = (text: string, by = "  ") => text.split("\n").map((line) => (line ? by + line : line)).join("\n");

export const gapLines = (gaps: readonly Gap[]) => gaps.map(({ what, why }) => `Not checked: ${what} (${why})`);

/** As many of the blocks as the limit takes, and at least one. */
export function fitting(blocks: readonly string[], limit = TEXT_LIMIT): { shown: string[]; omitted: number } {
  let length = 0;
  let count = 0;
  while (count < blocks.length && (count === 0 || length + blocks[count].length < limit)) length += blocks[count++].length + 1;
  return { shown: blocks.slice(0, count), omitted: blocks.length - count };
}

export const lines = (...parts: (string | null | undefined | false | readonly string[])[]): string =>
  parts.flatMap((part) => (Array.isArray(part) ? part : part ? [part as string] : [])).join("\n");
