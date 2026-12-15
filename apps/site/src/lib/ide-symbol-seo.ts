// Page model and text for the `/symbol/<name>/` entry pages.
// Data comes from `buildSymbolPages()` (src/lib/symbol-pages.mjs).
import { SITE_NAME } from "./site-config";
import { countOf } from "./source-list-format.mjs";
import { SEO_DESCRIPTION_BUDGET, appendWhileFits, shortenSeoText, withSiteName } from "./seo";

export type IdeSymbolDefinition = {
  kind: string;
  fileId: string;
  package: string;
  line: number; // 1-based
  col: number; // 1-based
  detail: string;
  fileRoutePath: string;
  code: string; // definition source (body up to 60 lines), empty when unknown
  doc: string; // doc comment directly above the definition, empty when none
  fields: Array<{ type: string; name: string; semantic: string }>; // struct fields, empty otherwise
  expansion: string; // macro use expanded with its parameter names, empty when it adds nothing to the body
};

export type IdeSymbolSeo = {
  name: string;
  routePath: string;
  description: string; // reviewed description (libs/engine/data/symbol-descriptions.json), empty when none
  kinds: string[];
  packages: string[];
  packageVersion: string;
  useCount: number;
  usedInFiles: number;
  indexable: boolean; // indexed by search engines and listed in the sitemap (see buildSymbolPages)
  usedIn: Array<{ fileId: string; fileRoutePath: string; count: number }>; // most uses first
  definitions: IdeSymbolDefinition[];
};

/** File page of the definition, opened at the definition line (`?line=&col=` deep link). */
export function getSymbolDefinitionHref(definition: IdeSymbolDefinition): string {
  return `${definition.fileRoutePath}?line=${definition.line}&col=${definition.col}`;
}

const fileNameOf = (fileId: string) => fileId.split("/").at(-1) || fileId;

function packageLabel(symbol: IdeSymbolSeo): string {
  return `${symbol.packages.join("/")}${symbol.packageVersion ? ` ${symbol.packageVersion}` : ""}`;
}

/** `GetMainLight — URP 17.6 HLSL function | Unity Shader Web IDE`; the site name only when it fits. */
export function getSymbolSeoTitle(symbol: IdeSymbolSeo): string {
  return withSiteName(`${symbol.name} — ${packageLabel(symbol)} HLSL ${symbol.kinds.join("/")}`, SITE_NAME);
}

/**
 * Name with the reviewed description (or the kind), then the representative
 * signature, the definition file and package (always), overload and use
 * counts while they fit.
 */
export function getSymbolSeoDescription(symbol: IdeSymbolSeo): string {
  const first = symbol.definitions[0];
  const count = symbol.definitions.length;
  const defined = `Defined in ${fileNameOf(first.fileId)}:${first.line} (Unity ${packageLabel(symbol)}).`;
  const leadBudget = SEO_DESCRIPTION_BUDGET - defined.length - 1;
  const lead = shortenSeoText(`${symbol.name}: ${symbol.description || `HLSL ${symbol.kinds.join("/")}.`}`, leadBudget);
  return appendWhileFits(`${appendWhileFits(lead, [`${first.detail}.`], leadBudget)} ${defined}`, [
    count > 1 ? `${count} ${symbol.kinds.length === 1 && symbol.kinds[0] === "function" ? "overloads" : "definitions"}.` : "",
    symbol.useCount > 0 ? `Used ${countOf(symbol.useCount, "time")} in ${countOf(symbol.usedInFiles, "file")}.` : "",
    `Open it in the ${SITE_NAME}.`,
  ]);
}
