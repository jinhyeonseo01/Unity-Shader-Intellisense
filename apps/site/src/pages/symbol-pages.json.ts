import type { APIRoute } from "astro";
import { buildSymbolPages } from "../lib/symbol-pages.mjs";

// Names that have a symbol page. Built from
// the same `buildSymbolPages` as the pages, so the Index links only to pages
// that exist. Search ignores case and one page covers every spelling, so the
// Index matches names case-insensitively.
export const GET: APIRoute = () =>
  new Response(JSON.stringify({ names: buildSymbolPages().map((page) => page.name) }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
