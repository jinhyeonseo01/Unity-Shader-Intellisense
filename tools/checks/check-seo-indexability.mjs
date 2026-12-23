import fs from "node:fs";
import path from "node:path";
import {
  IDE_FILE_INDEX_ROUTE_PATH,
  DEFAULT_SEO_LOCALE,
  IDE_PAGE_ROUTES,
  INDEXABLE_HOME_LOCALES,
  SUPPORTED_SEO_LOCALES,
  getRemovedLegacyRoutePaths,
  getRequiredSitemapRoutePaths,
  getSeoRoutePolicy,
  normalizeExactRoutePath,
  normalizeRoutePath,
} from "../../apps/site/src/lib/seo-route-policy.mjs";
import { IDE_SYMBOL_INDEX_ROUTE_PATH, folderTrailOf, hasIdeFileRoute, toIdeFileRoutePath } from "../../apps/site/src/lib/ide-file-routes.mjs";
import { buildSymbolPages } from "../../apps/site/src/lib/symbol-pages.mjs";
import { readIndexV6 } from "../../apps/site/src/lib/index-v6.mjs";
import { LOCALES, getLocaleInfo } from "../../apps/site/src/lib/locale-codes.mjs";

const repoRoot = process.cwd();
const distRoot = path.join(repoRoot, "dist");
const publicSurfaceFiles = [
  path.join(repoRoot, "README.md"),
];
const publicSurfaceRoots = [
  path.join(repoRoot, "docs", "specs"),
  path.join(repoRoot, "docs", "guides"),
];
const LEGACY_ROUTE_PATTERN = /(^|[\s`(,:])\/(?:en\/)?viewer(?:-v2)?\/?(?=[\s`),.:]|$)/m;
const TRANSLATION_PLACEHOLDER_PATTERN = /@@TOK_[A-Za-z0-9_]+@@/;
const EXPECTED_HTML_LANG_BY_LOCALE = Object.fromEntries(LOCALES.map((locale) => [locale.code, locale.htmlLang]));
const EXPECTED_OG_LOCALE_BY_LOCALE = Object.fromEntries(LOCALES.map((locale) => [locale.code, locale.ogLocale]));
const IDE_CODE_COMPATIBILITY_ROUTES = new Map(
  SUPPORTED_SEO_LOCALES.map((locale) => [
    normalizeExactRoutePath(withLocalePrefix("/ide/", locale)),
    IDE_PAGE_ROUTES[locale].code,
  ]),
);

function pathExists(targetPath) {
  return fs.existsSync(targetPath);
}

function collectFiles(rootDir, predicate) {
  if (!pathExists(rootDir)) return [];
  const out = [];
  const stack = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
    for (const entry of entries) {
      const absolutePath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolutePath);
        continue;
      }
      if (entry.isFile() && predicate(absolutePath)) {
        out.push(absolutePath);
      }
    }
  }
  return out.sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));
}

// One file per chunk (sitemap-symbols-0.xml, ..., sitemap-pages-0.xml for the rest; apps/site/astro.config.mjs).
const SITEMAP_FILE_RE = /^sitemap-(?:([a-z]+)-)?\d+\.xml$/i;
// Route kinds with their own sitemap chunk; their lastmod is the package sync date.
const SITEMAP_CHUNK_OF_KIND = { "ide-symbol": "symbols", "ide-file": "sources", "ide-folder": "folders" };
const SITEMAP_DEFAULT_CHUNK = "pages"; // every other route

function collectSitemapEntries() {
  if (!pathExists(distRoot)) {
    throw new Error("dist directory is missing. Run `pnpm build` first.");
  }

  const sitemapFiles = fs
    .readdirSync(distRoot, { withFileTypes: true })
    .filter((entry) => entry.isFile() && SITEMAP_FILE_RE.test(entry.name))
    .map((entry) => path.join(distRoot, entry.name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));

  if (sitemapFiles.length === 0) {
    throw new Error("No `dist/sitemap-*.xml` files found. Run `pnpm build` first.");
  }

  const entries = [];
  const seen = new Set();
  for (const sitemapPath of sitemapFiles) {
    const source = fs.readFileSync(sitemapPath, "utf8");
    const matches = source.matchAll(/<url>([\s\S]*?)<\/url>/g);
    for (const match of matches) {
      const block = match[1] || "";
      const url = block.match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim() || "";
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const links = [];
      for (const linkMatch of block.matchAll(/<xhtml:link\b[^>]*>/gi)) {
        const attributes = readTagAttributes(linkMatch[0]);
        const rel = (attributes.get("rel") || "").toLowerCase().split(/\s+/);
        const href = attributes.get("href") || "";
        const hreflang = attributes.get("hreflang") || attributes.get("lang") || "";
        if (!rel.includes("alternate") || !href || !hreflang) continue;
        links.push({ hreflang, href });
      }
      const chunk = SITEMAP_FILE_RE.exec(path.basename(sitemapPath))?.[1] ?? null;
      const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.trim() || "";
      entries.push({ url, links, chunk, lastmod });
    }
  }
  return entries;
}

// Every Index v6 file with an entry page (apps/site/src/lib/ide-source-index.mjs).
function collectExpectedIdeFileRoutePaths() {
  const generatedRoot = path.join(repoRoot, "apps", "site", "public", "generated");
  if (!pathExists(generatedRoot)) return [];
  return (readIndexV6(generatedRoot)?.manifest.files ?? [])
    .filter((entry) => typeof entry.fileId === "string" && hasIdeFileRoute(entry.fileId))
    .map((entry) => toIdeFileRoutePath(entry.fileId))
    .filter((routePath) => routePath.length > 0)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }));
}

// Folder list pages: every folder holding an entry-page file,
// mapped to the route paths of its direct subfolders and files.
function collectExpectedIdeFolderChildren() {
  const generatedRoot = path.join(repoRoot, "apps", "site", "public", "generated");
  const children = new Map();
  if (!pathExists(generatedRoot)) return children;
  for (const entry of readIndexV6(generatedRoot)?.manifest.files ?? []) {
    if (typeof entry.fileId !== "string" || !hasIdeFileRoute(entry.fileId)) continue;
    const trail = folderTrailOf(entry.fileId);
    trail.forEach((folder, index) => {
      if (!children.has(folder.routePath)) children.set(folder.routePath, new Set());
      children.get(folder.routePath).add(index + 1 < trail.length ? trail[index + 1].routePath : toIdeFileRoutePath(entry.fileId));
    });
  }
  return new Map([...children].map(([routePath, set]) => [routePath, [...set]]));
}

// Old URLs already in search results move with a 301 (Cloudflare Pages _redirects).
function checkLegacyRedirects(errors) {
  const redirectsPath = path.join(distRoot, "_redirects");
  if (!pathExists(redirectsPath)) {
    errors.push("missing dist/_redirects (old code pages in search results need their 301)");
    return;
  }
  const rules = new Set(fs.readFileSync(redirectsPath, "utf8").split(/\r?\n/).map((line) => line.trim().split(/\s+/).join(" ")));
  // Only URLs already in search results keep a 301: the old book site's code
  // pages, and the English pages that moved from /en/ to the root.
  const expected = [
    "/generated/:version/code/URP/* /urp/:splat 301",
    "/generated/:version/code/CORE/* /core/:splat 301",
    "/en / 301",
    "/en/* /:splat 301",
  ];
  for (const rule of expected) {
    if (!rules.has(rule)) errors.push(`missing 301 rule in dist/_redirects: ${rule}`);
  }
}

function resolveBuiltHtmlPath(pathname) {
  const normalizedPath = normalizeExactRoutePath(pathname);
  const trimmedPath = normalizedPath.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!trimmedPath) {
    return path.join(distRoot, "index.html");
  }

  const directoryIndexPath = path.join(distRoot, ...trimmedPath.split("/"), "index.html");
  if (pathExists(directoryIndexPath)) {
    return directoryIndexPath;
  }

  return path.join(distRoot, `${trimmedPath}.html`);
}

function readRobotsMeta(htmlSource) {
  const match = htmlSource.match(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']+)["'][^>]*>/i);
  return match?.[1]?.trim() || "";
}

function readCanonicalHref(htmlSource) {
  const match = htmlSource.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i);
  return match?.[1]?.trim() || "";
}

function readTagAttributes(tagSource) {
  const source = String(tagSource || "")
    .replace(/^<\s*\/?\s*[a-zA-Z0-9_:-]+/, "")
    .replace(/\/?\s*>$/, "");
  const attributes = new Map();
  for (const match of source.matchAll(/\s+([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    attributes.set(match[1].toLowerCase(), String(match[2] ?? match[3] ?? match[4] ?? "").trim());
  }
  return attributes;
}

function readHtmlLang(htmlSource) {
  const match = htmlSource.match(/<html\b[^>]*>/i);
  if (!match) return "";
  return readTagAttributes(match[0]).get("lang") || "";
}

function readMetaPropertyContent(htmlSource, propertyName) {
  for (const match of String(htmlSource || "").matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = readTagAttributes(match[0]);
    if ((attributes.get("property") || "").toLowerCase() !== propertyName.toLowerCase()) continue;
    return attributes.get("content") || "";
  }
  return "";
}

function readAlternateLinks(htmlSource) {
  const links = [];
  for (const match of String(htmlSource || "").matchAll(/<link\b[^>]*>/gi)) {
    const attributes = readTagAttributes(match[0]);
    const rel = (attributes.get("rel") || "").toLowerCase().split(/\s+/);
    if (!rel.includes("alternate")) continue;
    const hreflang = attributes.get("hreflang") || "";
    const href = attributes.get("href") || "";
    if (!hreflang || !href) continue;
    links.push({ hreflang, href });
  }
  return links;
}

function readTitleText(htmlSource) {
  const match = htmlSource.match(/<title>([\s\S]*?)<\/title>/i);
  return stripHtmlToText(match?.[1] || "");
}

function readMetaDescription(htmlSource) {
  const match = htmlSource.match(/<meta[^>]+name=["']description["'][^>]+content=(["'])((?:(?!\1)[\s\S])+)\1[^>]*>/i);
  return stripHtmlToText(match?.[2] || "");
}

function hasMetaNameContent(htmlSource, metaName) {
  const pattern = new RegExp(
    `<meta[^>]+name=["']${escapeRegExp(metaName)}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    "i",
  );
  return Boolean(htmlSource.match(pattern)?.[1]?.trim());
}

function hasMetaPropertyContent(htmlSource, propertyName) {
  const pattern = new RegExp(
    `<meta[^>]+property=["']${escapeRegExp(propertyName)}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    "i",
  );
  return Boolean(htmlSource.match(pattern)?.[1]?.trim());
}

function readFirstTagText(htmlSource, tagName) {
  const match = htmlSource.match(new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i"));
  return stripHtmlToText(match?.[1] || "");
}

function countTagOccurrences(htmlSource, tagName) {
  const matches = htmlSource.match(new RegExp(`<${tagName}\\b`, "gi"));
  return matches ? matches.length : 0;
}

function hasJsonLdType(htmlSource, typeName) {
  const pattern = new RegExp(`"@type"\\s*:\\s*"${typeName}"`, "i");
  return pattern.test(htmlSource);
}

function extractDocsSidebarShell(htmlSource) {
  const match = htmlSource.match(
    /<div[^>]*data-docs-sidebar-column[^>]*>[\s\S]*?<\/aside>/i,
  );
  return match?.[0] || "";
}

// A strip under the IDE, from its <details> marker to the closing tag (strips do not nest <details>).
function extractStripFragment(htmlSource, marker) {
  const match = htmlSource.match(new RegExp(`<details\\b[^>]*${escapeRegExp(marker)}[^>]*>[\\s\\S]*?<\\/details>`, "i"));
  return match?.[0] || "";
}

function decodeBasicHtmlEntities(value) {
  return String(value || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}

function decodeFileIdAttribute(value) {
  const decodedHtml = decodeBasicHtmlEntities(value);
  try {
    return decodeURIComponent(decodedHtml);
  } catch {
    return decodedHtml;
  }
}

function getIdeFileName(fileId) {
  const normalized = String(fileId || "").replace(/\\/g, "/");
  return normalized.split("/").filter(Boolean).pop() || "";
}

function readIdeFileSourceCodeText(htmlSource) {
  const match = htmlSource.match(/<pre\b[^>]*data-ide-file-source-code[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/i);
  if (!match) return "";
  return decodeBasicHtmlEntities(match[1]).replace(/\r\n/g, "\n");
}

function readFirstTagAttributesWithMarker(htmlSource, tagName, marker) {
  const pattern = new RegExp(`<${tagName}\\b[^>]*${escapeRegExp(marker)}[^>]*>`, "i");
  const match = htmlSource.match(pattern);
  return match ? readTagAttributes(match[0]) : new Map();
}

function readIdeFileSourcePanelAttributes(htmlSource) {
  for (const tagName of ["details", "section"]) {
    const attributes = readFirstTagAttributesWithMarker(htmlSource, tagName, "data-ide-file-source-index");
    if (attributes.size > 0) {
      return { tagName, attributes };
    }
  }
  return { tagName: "", attributes: new Map() };
}

function stripHtmlToText(htmlSource) {
  return String(htmlSource || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z0-9#]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsHangul(text) {
  return /[\u3131-\u318e\uac00-\ud7a3]/i.test(text);
}

function checkLocalizedTitleAndHeading(pathname, htmlSource, locale, errors) {
  if (locale === "ko") {
    return;
  }

  const pageTitle = readTitleText(htmlSource);
  if (!pageTitle) {
    errors.push(`missing page title text on localized docs/home route: ${pathname}`);
  } else if (containsHangul(pageTitle)) {
    errors.push(`localized docs/home page title still contains Hangul: ${pathname}`);
  }

  const primaryHeading = readFirstTagText(htmlSource, "h1");
  if (!primaryHeading) {
    errors.push(`missing primary heading text on localized docs/home route: ${pathname}`);
  } else if (containsHangul(primaryHeading)) {
    errors.push(`localized docs/home primary heading still contains Hangul: ${pathname}`);
  }
}

function parseAbsoluteRouteUrl(href, currentUrl, context, errors) {
  try {
    return new URL(href, currentUrl);
  } catch {
    errors.push(`invalid ${context} URL: ${currentUrl.pathname} (${href})`);
    return null;
  }
}

function compareAlternateRoutePath({
  pathname,
  currentUrl,
  href,
  expectedPath,
  label,
  errors,
}) {
  const alternateUrl = parseAbsoluteRouteUrl(href, currentUrl, label, errors);
  if (!alternateUrl) return;
  if (alternateUrl.origin !== currentUrl.origin) {
    errors.push(`${label} origin mismatch: ${pathname} -> ${href}`);
    return;
  }
  const actualPath = normalizeRoutePath(alternateUrl.pathname);
  const normalizedExpectedPath = normalizeRoutePath(expectedPath);
  if (actualPath !== normalizedExpectedPath) {
    errors.push(`${label} path mismatch: ${pathname} -> ${href} (expected ${normalizedExpectedPath})`);
  }
}

function getExpectedAlternateRoutePaths(policy) {
  if (!policy.baseRoutePath || policy.singleLocale) {
    return new Map();
  }

  const expected = new Map();
  for (const locale of SUPPORTED_SEO_LOCALES) {
    const routePath = withLocalePrefix(policy.baseRoutePath, locale);
    const alternatePolicy = getSeoRoutePolicy(routePath);
    if (!alternatePolicy.indexable) continue;
    for (const tag of getLocaleInfo(locale).hreflang) expected.set(tag, routePath);
  }
  return expected;
}

function checkSitemapLanguageAlternates(pathname, sitemapEntry, policy, currentUrl, errors) {
  const links = sitemapEntry?.links || [];
  if (policy.singleLocale) {
    if (links.length > 0) {
      errors.push(`shader file sitemap route should not advertise unavailable locale alternates: ${pathname}`);
    }
    return;
  }

  const expectedAlternates = getExpectedAlternateRoutePaths(policy);
  if (expectedAlternates.size <= 1) {
    if (links.length > 0) {
      errors.push(`sitemap route has unexpected locale alternates: ${pathname}`);
    }
    return;
  }

  const alternateByLang = new Map(links.map((item) => [item.hreflang, item.href]));
  for (const [alternateLocale, routePath] of expectedAlternates.entries()) {
    const href = alternateByLang.get(alternateLocale);
    if (!href) {
      errors.push(`sitemap missing ${alternateLocale} hreflang: ${pathname}`);
      continue;
    }
    compareAlternateRoutePath({
      pathname,
      currentUrl,
      href,
      expectedPath: routePath,
      label: `sitemap ${alternateLocale} hreflang`,
      errors,
    });
  }

  const xDefaultHref = alternateByLang.get("x-default") || "";
  if (!xDefaultHref) {
    errors.push(`sitemap missing x-default hreflang: ${pathname}`);
  } else {
    compareAlternateRoutePath({
      pathname,
      currentUrl,
      href: xDefaultHref,
      expectedPath: withLocalePrefix(policy.baseRoutePath || "/", DEFAULT_SEO_LOCALE),
      label: "sitemap x-default hreflang",
      errors,
    });
  }

  for (const alternate of links) {
    if (alternate.hreflang === "x-default") continue;
    if (expectedAlternates.has(alternate.hreflang)) continue;
    errors.push(`sitemap unexpected hreflang alternate: ${pathname} (${alternate.hreflang})`);
  }
}

function checkLanguageSeo(pathname, htmlSource, policy, currentUrl, canonicalUrl, errors) {
  const locale = policy.contentLocale || policy.locale || DEFAULT_SEO_LOCALE;
  const expectedHtmlLang = EXPECTED_HTML_LANG_BY_LOCALE[locale];
  const expectedOgLocale = EXPECTED_OG_LOCALE_BY_LOCALE[locale];
  const htmlLang = readHtmlLang(htmlSource);
  const ogLocale = readMetaPropertyContent(htmlSource, "og:locale");

  if (!htmlLang) {
    errors.push(`missing html lang: ${pathname}`);
  } else if (expectedHtmlLang && htmlLang !== expectedHtmlLang) {
    errors.push(`html lang mismatch: ${pathname} -> ${htmlLang} (expected ${expectedHtmlLang})`);
  }

  if (!ogLocale) {
    errors.push(`missing og:locale meta: ${pathname}`);
  } else if (expectedOgLocale && ogLocale !== expectedOgLocale) {
    errors.push(`og:locale mismatch: ${pathname} -> ${ogLocale} (expected ${expectedOgLocale})`);
  }

  const alternateLinks = readAlternateLinks(htmlSource);
  const alternateByLang = new Map(alternateLinks.map((item) => [item.hreflang, item.href]));
  const xDefaultHref = alternateByLang.get("x-default") || "";
  if (!xDefaultHref) {
    errors.push(`missing x-default hreflang: ${pathname}`);
  } else {
    const expectedXDefaultPath = policy.singleLocale
      ? canonicalUrl.pathname
      : withLocalePrefix(policy.baseRoutePath || "/", DEFAULT_SEO_LOCALE);
    compareAlternateRoutePath({
      pathname,
      currentUrl,
      href: xDefaultHref,
      expectedPath: expectedXDefaultPath,
      label: "x-default hreflang",
      errors,
    });
  }

  if (policy.singleLocale) {
    for (const alternate of alternateLinks) {
      if (alternate.hreflang === "x-default") continue;
      errors.push(`shader file route should not advertise unavailable locale alternate: ${pathname} (${alternate.hreflang})`);
    }
    return;
  }

  const expectedAlternates = getExpectedAlternateRoutePaths(policy);
  for (const [alternateLocale, routePath] of expectedAlternates.entries()) {
    const href = alternateByLang.get(alternateLocale);
    if (!href) {
      errors.push(`missing ${alternateLocale} hreflang: ${pathname}`);
      continue;
    }
    compareAlternateRoutePath({
      pathname,
      currentUrl,
      href,
      expectedPath: routePath,
      label: `${alternateLocale} hreflang`,
      errors,
    });
  }

  for (const alternate of alternateLinks) {
    if (alternate.hreflang === "x-default") continue;
    if (expectedAlternates.has(alternate.hreflang)) continue;
    errors.push(`unexpected hreflang alternate: ${pathname} (${alternate.hreflang})`);
  }
}

function checkNoTranslationPlaceholders(pathname, htmlSource, errors) {
  const match = htmlSource.match(TRANSLATION_PLACEHOLDER_PATTERN);
  if (!match) return;
  errors.push(`translation placeholder leaked into built HTML: ${pathname} (${match[0]})`);
}

const IDE_STRIP_MARKERS = ["data-ide-page-intro", "data-ide-file-source-index", "data-ide-symbol-panel"];

// Top-level JSON-LD nodes of a page (each script may hold one node or an array).
function readJsonLdNodes(htmlSource) {
  const nodes = [];
  for (const match of htmlSource.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1]);
      nodes.push(...(Array.isArray(parsed) ? parsed : [parsed]));
    } catch {
      nodes.push({ "@type": "__invalid__" });
    }
  }
  return nodes;
}

// Every IDE route: the page's only h1 sits in the visible strip under the IDE,
// so crawlers and people read the same heading (no hidden text). Structured
// data: the IDE home of a locale declares the one WebApplication; every other
// IDE page is a WebPage part of it, with a breadcrumb that names each URL once,
// and entry pages carry their source as mainEntity.
function checkIdeRoute(pathname, htmlSource, role, errors) {
  if (!htmlSource.includes("data-shader-ide-root")) {
    errors.push(`missing IDE app root marker: ${pathname}`);
  }
  const nodes = readJsonLdNodes(htmlSource);
  if (nodes.some((node) => node["@type"] === "__invalid__")) {
    errors.push(`invalid JSON-LD on IDE route: ${pathname}`);
  }
  const apps = nodes.filter((node) => node["@type"] === "WebApplication");
  if (role === "app-home") {
    if (apps.length !== 1) {
      errors.push(`IDE home must declare exactly one WebApplication: ${pathname} (${apps.length})`);
    }
  } else {
    if (apps.length > 0) {
      errors.push(`only the IDE home declares the WebApplication: ${pathname}`);
    }
    const page = nodes.find((node) => node["@type"] === "WebPage");
    if (!page) {
      errors.push(`missing WebPage structured data on IDE route: ${pathname}`);
    } else {
      if (page.isPartOf?.["@type"] !== "WebApplication") {
        errors.push(`IDE WebPage must be part of the WebApplication: ${pathname}`);
      }
      if (role === "entry" && page.mainEntity?.["@type"] !== "SoftwareSourceCode") {
        errors.push(`entry page WebPage must have SoftwareSourceCode as mainEntity: ${pathname}`);
      }
    }
    const breadcrumb = nodes.find((node) => node["@type"] === "BreadcrumbList");
    const crumbUrls = (breadcrumb?.itemListElement ?? []).map((item) => item.item);
    if (crumbUrls.length < 2) {
      errors.push(`missing BreadcrumbList structured data on IDE route: ${pathname}`);
    } else if (new Set(crumbUrls).size !== crumbUrls.length) {
      errors.push(`BreadcrumbList repeats a URL: ${pathname} (${crumbUrls.join(", ")})`);
    }
  }
  const h1Count = countTagOccurrences(htmlSource, "h1");
  if (h1Count !== 1) {
    errors.push(`expected exactly one h1 on IDE route: ${pathname} (${h1Count})`);
  }

  const strip = IDE_STRIP_MARKERS.map((marker) => extractStripFragment(htmlSource, marker)).find(Boolean);
  if (!strip) {
    errors.push(`missing visible strip under the IDE: ${pathname}`);
    return;
  }
  const stripAttrs = readTagAttributes(strip.match(/<details\b[^>]*>/i)?.[0] || "");
  if ((stripAttrs.get("aria-hidden") || "").toLowerCase() === "true" || stripAttrs.has("hidden")) {
    errors.push(`strip under the IDE must not be hidden: ${pathname}`);
  }
  if (!/<h1\b/i.test(strip)) {
    errors.push(`IDE route h1 must be in the visible strip: ${pathname}`);
  }
}

// Workbench pages: the intro strip links to the source and symbol indexes and representative files.
function checkIdePageIntro(pathname, htmlSource, errors) {
  const intro = extractStripFragment(htmlSource, "data-ide-page-intro");
  if (!intro) {
    errors.push(`missing page intro strip: ${pathname}`);
    return;
  }
  const introText = stripHtmlToText(intro);
  for (const snippet of ["Lit.shader", "Common.hlsl", "UberPost.shader"]) {
    if (!introText.includes(snippet)) {
      errors.push(`page intro strip is missing representative file link ${snippet}: ${pathname}`);
    }
  }
  for (const routePath of [IDE_FILE_INDEX_ROUTE_PATH, IDE_SYMBOL_INDEX_ROUTE_PATH]) {
    if (!intro.includes(`href="${routePath}"`)) {
      errors.push(`page intro strip is missing link ${routePath}: ${pathname}`);
    }
  }
}

function checkIdeFileSeoShell(pathname, htmlSource, errors) {
  checkIdeRoute(pathname, htmlSource, "entry", errors);
  if (!htmlSource.includes("data-ide-file-source-index")) {
    errors.push(`missing crawlable IDE file source section: ${pathname}`);
  }
  if (!htmlSource.includes("data-ide-file-source-code")) {
    errors.push(`missing crawlable IDE file code block: ${pathname}`);
  }
  if (!/data-initial-auto-open=["']true["']/i.test(htmlSource)) {
    errors.push(`IDE file route must auto-open its file tab: ${pathname}`);
  }
  if (!hasJsonLdType(htmlSource, "SoftwareSourceCode")) {
    errors.push(`missing SoftwareSourceCode structured data on IDE file route: ${pathname}`);
  }

  const sourcePanel = readIdeFileSourcePanelAttributes(htmlSource);
  const sourcePanelAttrs = sourcePanel.attributes;
  const sourceSectionFileId = decodeFileIdAttribute(sourcePanelAttrs.get("data-ide-file-id") || "");
  if (!sourceSectionFileId) {
    errors.push(`missing IDE file source data-ide-file-id: ${pathname}`);
  }
  if ((sourcePanelAttrs.get("aria-hidden") || "").toLowerCase() === "true" || sourcePanelAttrs.has("hidden")) {
    errors.push(`crawlable IDE file source section must not be hidden: ${pathname}`);
  }
  if (sourcePanel.tagName === "details") {
    if (sourcePanelAttrs.has("open")) {
      errors.push(`crawlable IDE file source panel should be collapsed by default: ${pathname}`);
    }
    if ((sourcePanelAttrs.get("data-ide-file-source-default") || "") !== "collapsed") {
      errors.push(`crawlable IDE file source panel must declare collapsed default state: ${pathname}`);
    }
  }

  const seoTitle = readTitleText(htmlSource);
  const seoDescription = readMetaDescription(htmlSource);
  const sourceFileName = getIdeFileName(sourceSectionFileId);
  // Title: file name first, then package, version and folder; the site name when it fits.
  if (sourceFileName && !(seoTitle.startsWith(`${sourceFileName} — `) && / source( \| Unity Shader Web IDE)?$/.test(seoTitle))) {
    errors.push(`IDE file title must be "<file> — <package> <version> <folder> source[ | Unity Shader Web IDE]": ${pathname} -> ${seoTitle}`);
  }
  if (seoDescription.length > 160) {
    errors.push(`IDE file description is longer than 160 characters: ${pathname}`);
  }
  for (const snippet of [sourceFileName, "Unity", "shader source", "IntelliSense"]) {
    if (snippet && !seoDescription.includes(snippet)) {
      errors.push(`IDE file description is missing SEO phrase ${snippet}: ${pathname} -> ${seoDescription}`);
    }
  }

  const appRootAttrs = readFirstTagAttributesWithMarker(htmlSource, "div", "data-shader-ide-root");
  const initialFileId = decodeFileIdAttribute(appRootAttrs.get("data-file-id") || "");
  const preserveSourceRoutePath = appRootAttrs.get("data-preserve-source-route-path") || "";
  if (preserveSourceRoutePath !== pathname) {
    errors.push(`IDE file route must preserve its canonical source route path during startup: ${pathname}`);
  }
  if (!initialFileId) {
    errors.push(`missing IDE app initial data-file-id: ${pathname}`);
  } else if (sourceSectionFileId && initialFileId !== sourceSectionFileId) {
    errors.push(`IDE app initial file does not match indexed source: ${pathname} (${initialFileId} !== ${sourceSectionFileId})`);
  }

  const sourceText = readIdeFileSourceCodeText(htmlSource);
  if (!sourceText) {
    errors.push(`failed to extract crawlable IDE file source code: ${pathname}`);
  } else if (sourceText.trim().length < 40 || !/[#A-Za-z_][A-Za-z0-9_]*/.test(sourceText)) {
    errors.push(`IDE file route source text is too sparse to be indexable: ${pathname}`);
  }
}

function checkIdeSymbolSeoShell(pathname, htmlSource, errors) {
  checkIdeRoute(pathname, htmlSource, "entry", errors);
  const panel = readFirstTagAttributesWithMarker(htmlSource, "details", "data-ide-symbol-panel");
  if (panel.size === 0) {
    errors.push(`missing visible IDE symbol panel: ${pathname}`);
    return;
  }
  if ((panel.get("aria-hidden") || "").toLowerCase() === "true" || panel.has("hidden")) {
    errors.push(`IDE symbol panel must not be hidden: ${pathname}`);
  }
  const symbolName = decodeBasicHtmlEntities(panel.get("data-ide-symbol-name") || "");
  if (!symbolName) {
    errors.push(`missing IDE symbol panel data-ide-symbol-name: ${pathname}`);
  }
  // The page's only h1 is the symbol name, inside the visible panel.
  const heading = stripHtmlToText(readFirstTagText(htmlSource, "h1"));
  if (symbolName && heading !== symbolName) {
    errors.push(`IDE symbol page h1 must be the symbol name: ${pathname} (${heading} !== ${symbolName})`);
  }
  if (!htmlSource.includes(`href="${IDE_SYMBOL_INDEX_ROUTE_PATH}"`)) {
    errors.push(`IDE symbol page is missing the symbol index link: ${pathname}`);
  }
  if (!/data-ide-symbol-definition-link/.test(htmlSource)) {
    errors.push(`IDE symbol page has no definition links: ${pathname}`);
  }
  if (!hasJsonLdType(htmlSource, "SoftwareSourceCode")) {
    errors.push(`missing SoftwareSourceCode structured data on IDE symbol route: ${pathname}`);
  }

  const seoTitle = readTitleText(htmlSource);
  const seoDescription = readMetaDescription(htmlSource);
  if (symbolName && !seoTitle.startsWith(`${symbolName} — `)) {
    errors.push(`IDE symbol title must start with the symbol name: ${pathname} -> ${seoTitle}`);
  }
  // Description: name first, definition file and package always (the site name is in the title).
  if (symbolName && !seoDescription.startsWith(`${symbolName}: `)) {
    errors.push(`IDE symbol description must start with the symbol name: ${pathname} -> ${seoDescription}`);
  }
  if (seoDescription.length > 160) {
    errors.push(`IDE symbol description is longer than 160 characters: ${pathname}`);
  }
  for (const snippet of ["Unity", "Defined in"]) {
    if (snippet && !seoDescription.includes(snippet)) {
      errors.push(`IDE symbol description is missing SEO phrase ${snippet}: ${pathname} -> ${seoDescription}`);
    }
  }

  const appRootAttrs = readFirstTagAttributesWithMarker(htmlSource, "div", "data-shader-ide-root");
  if (!/data-initial-auto-open=["']true["']/i.test(htmlSource)) {
    errors.push(`IDE symbol route must auto-open its definition file: ${pathname}`);
  }
  if (!decodeFileIdAttribute(appRootAttrs.get("data-file-id") || "")) {
    errors.push(`missing IDE app initial data-file-id: ${pathname}`);
  }
  if (!/^[1-9]\d*$/.test(appRootAttrs.get("data-initial-line") || "")) {
    errors.push(`IDE symbol route must open at the definition line: ${pathname}`);
  }
  if ((appRootAttrs.get("data-preserve-source-route-path") || "") !== pathname) {
    errors.push(`IDE symbol route must preserve its canonical route path during startup: ${pathname}`);
  }
}

function collectHrefValues(htmlSource) {
  const hrefs = [];
  for (const match of String(htmlSource || "").matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)) {
    hrefs.push(match[1].trim());
  }
  return hrefs;
}

// Crawlable hub pages: /ide/files/ (every file page) and /symbols/ (every symbol page).
function checkHubPage(pathname, htmlSource, expectedRoutePaths, { label, marker, linkMarker }, errors) {
  if (!htmlSource.includes(marker)) {
    errors.push(`missing ${label} marker: ${pathname}`);
  }
  if (!hasJsonLdType(htmlSource, "CollectionPage")) {
    errors.push(`missing CollectionPage structured data on ${label} route: ${pathname}`);
  }
  if (!hasJsonLdType(htmlSource, "ItemList")) {
    errors.push(`missing ItemList structured data on ${label} route: ${pathname}`);
  }

  const linkSet = new Set(collectHrefValues(htmlSource)
    .map((href) => {
      try {
        return normalizeExactRoutePath(new URL(href, "https://example.com").pathname);
      } catch {
        return "";
      }
    })
    .filter(Boolean));
  const declaredLinkCount = (htmlSource.match(new RegExp(linkMarker, "g")) || []).length;
  if (declaredLinkCount !== expectedRoutePaths.length) {
    errors.push(`${label} link count mismatch: ${pathname} (${declaredLinkCount} !== ${expectedRoutePaths.length})`);
  }
  for (const routePath of expectedRoutePaths) {
    const exactPath = normalizeExactRoutePath(routePath);
    if (!linkSet.has(exactPath)) {
      errors.push(`${label} is missing link: ${exactPath}`);
    }
  }
}

function checkHomeLayoutSeoShell(pathname, htmlSource, locale, errors) {
  const h1Count = countTagOccurrences(htmlSource, "h1");
  if (h1Count !== 1) {
    errors.push(`expected exactly one h1 on docs/home route: ${pathname} (${h1Count})`);
  }

  checkLocalizedTitleAndHeading(pathname, htmlSource, locale, errors);
}

function checkHomeIdeEmphasis(pathname, htmlSource, errors) {
  if (!htmlSource.includes("data-home-entry-gateway")) {
    errors.push(`missing homepage IDE entry gateway: ${pathname}`);
  }
  if (!htmlSource.includes("data-home-primary-ide-link")) {
    errors.push(`missing homepage primary IDE CTA: ${pathname}`);
  }
}

function checkHomeSeoCopy(pathname, htmlSource, errors) {
  const titleText = readTitleText(htmlSource);
  const headingText = readFirstTagText(htmlSource, "h1");
  const descriptionText = readMetaDescription(htmlSource);

  if (!/Unity Shader Web IDE/.test(titleText)) {
    errors.push(`homepage title is not IDE-first enough: ${pathname} -> ${titleText}`);
  }
  if (!/Unity Shader Web IDE/.test(headingText)) {
    errors.push(`homepage h1 is not IDE-first enough: ${pathname} -> ${headingText}`);
  }
  if (!/URP\/Core/i.test(descriptionText) || !/intellisense/i.test(descriptionText)) {
    errors.push(`homepage description is missing IDE learning keywords: ${pathname} -> ${descriptionText}`);
  }
}

function checkHomeStructuredData(pathname, htmlSource, errors) {
  if (!hasJsonLdType(htmlSource, "WebSite")) {
    errors.push(`missing WebSite structured data: ${pathname}`);
  }
  if (!hasJsonLdType(htmlSource, "WebPage")) {
    errors.push(`missing WebPage structured data on home route: ${pathname}`);
  }
}

function collectLegacyRouteMentions() {
  const markdownFiles = publicSurfaceRoots.flatMap((rootDir) =>
    collectFiles(rootDir, (absolutePath) => absolutePath.toLowerCase().endsWith(".md")),
  );
  const candidates = [...publicSurfaceFiles, ...markdownFiles].filter(pathExists);
  const findings = [];

  for (const filePath of candidates) {
    const source = fs.readFileSync(filePath, "utf8");
    const lines = source.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!LEGACY_ROUTE_PATTERN.test(line)) continue;
      findings.push({
        filePath,
        lineNo: index + 1,
        line: line.trim(),
      });
    }
  }

  return findings;
}

function formatFilePath(filePath) {
  return path.relative(repoRoot, filePath).replace(/\\/g, "/");
}

function withLocalePrefix(routePath, locale) {
  const { prefix } = getLocaleInfo(locale);
  if (!prefix) {
    return routePath;
  }
  return routePath === "/" ? `/${prefix}/` : `/${prefix}${routePath}`;
}

function main() {
  const errors = [];
  const sitemapEntries = collectSitemapEntries();
  const sitemapUrls = sitemapEntries.map((entry) => entry.url);
  const sitemapEntryByUrl = new Map(sitemapEntries.map((entry) => [entry.url, entry]));
  // Shader source routes sit in their kind's sitemap chunk with a lastmod.
  for (const entry of sitemapEntries) {
    const kindChunk = SITEMAP_CHUNK_OF_KIND[getSeoRoutePolicy(new URL(entry.url).pathname).kind];
    const expectedChunk = kindChunk ?? SITEMAP_DEFAULT_CHUNK;
    if (entry.chunk !== expectedChunk) {
      errors.push(`sitemap entry in the wrong file: ${entry.url} is in ${entry.chunk ?? "sitemap-<n>.xml"}, expected sitemap-${expectedChunk}-<n>.xml`);
    }
    if (kindChunk && !/^\d{4}-\d{2}-\d{2}/.test(entry.lastmod)) {
      errors.push(`sitemap entry without lastmod: ${entry.url}`);
    }
  }

  const notFoundPath = path.join(distRoot, "404.html");
  if (!pathExists(notFoundPath)) {
    errors.push("custom 404 page is missing. Build must emit dist/404.html to avoid unknown URLs falling back to indexable home content.");
  } else {
    const notFoundHtml = fs.readFileSync(notFoundPath, "utf8");
    const robots = readRobotsMeta(notFoundHtml);
    if (!/^\s*noindex\b/i.test(robots)) {
      errors.push(`custom 404 page must render noindex (${robots || "missing robots"})`);
    }
    if (!readTitleText(notFoundHtml)) {
      errors.push("custom 404 page is missing a title");
    }
  }

  const exactSitemapPaths = new Set(
    sitemapUrls.map((sitemapUrl) => normalizeExactRoutePath(new URL(sitemapUrl).pathname)),
  );
  const expectedIdeFileRoutePaths = collectExpectedIdeFileRoutePaths();
  const expectedIdeFolderChildren = collectExpectedIdeFolderChildren();
  checkLegacyRedirects(errors);
  const symbolPages = buildSymbolPages(path.join(repoRoot, "apps", "site", "public", "generated"), { expansions: false });
  const expectedIdeSymbolRoutePaths = symbolPages.map((symbol) => symbol.routePath);
  const noindexIdeSymbolRoutePaths = symbolPages.filter((symbol) => !symbol.indexable).map((symbol) => symbol.routePath);
  // Every reviewed description must reach a page: a misspelled name, or a name
  // the index does not define, would otherwise drop it without a trace.
  const describedPageNames = new Set(symbolPages.filter((symbol) => symbol.description).map((symbol) => symbol.name.toLowerCase()));
  const descriptions = JSON.parse(fs.readFileSync(path.join(repoRoot, "libs", "engine", "data", "symbol-descriptions.json"), "utf8"));
  for (const name of Object.keys(descriptions)) {
    if (!describedPageNames.has(name.toLowerCase())) errors.push(`symbol description has no symbol page: ${name}`);
  }

  for (const requiredPath of getRequiredSitemapRoutePaths()) {
    const exactRequiredPath = normalizeExactRoutePath(requiredPath);
    if (!exactSitemapPaths.has(exactRequiredPath)) {
      errors.push(`required canonical route missing from sitemap: ${exactRequiredPath}`);
    }
  }

  for (const routePath of expectedIdeFileRoutePaths) {
    const exactPath = normalizeExactRoutePath(routePath);
    if (!exactSitemapPaths.has(exactPath)) {
      errors.push(`shader file route missing from sitemap: ${exactPath}`);
    }
  }

  for (const symbol of symbolPages) {
    const exactPath = normalizeExactRoutePath(symbol.routePath);
    // The page title names the packages; a file id without a label of its own gets "Unity".
    if (symbol.packages.some((label) => !label || label === "Unity")) {
      errors.push(`shader symbol page without a package name: ${exactPath}`);
    }
    if (symbol.indexable && !exactSitemapPaths.has(exactPath)) {
      errors.push(`shader symbol route missing from sitemap: ${exactPath}`);
    }
    if (!symbol.indexable && exactSitemapPaths.has(exactPath)) {
      errors.push(`noindex shader symbol route leaked into sitemap: ${exactPath}`);
    }
  }

  for (const routePath of expectedIdeFolderChildren.keys()) {
    const exactPath = normalizeExactRoutePath(routePath);
    if (!exactSitemapPaths.has(exactPath)) {
      errors.push(`shader folder route missing from sitemap: ${exactPath}`);
    }
  }

  for (const sitemapUrl of sitemapUrls) {
    const url = new URL(sitemapUrl);
    const policy = getSeoRoutePolicy(url.pathname);
    if (!policy.sitemapEligible) {
      errors.push(`sitemap includes non-eligible route: ${url.pathname} (${policy.reason})`);
      continue;
    }
    checkSitemapLanguageAlternates(
      url.pathname,
      sitemapEntryByUrl.get(sitemapUrl),
      policy,
      url,
      errors,
    );

    const htmlPath = resolveBuiltHtmlPath(url.pathname);
    if (!pathExists(htmlPath)) {
      errors.push(`missing built HTML for sitemap route: ${url.pathname} -> ${formatFilePath(htmlPath)}`);
      continue;
    }

    const htmlSource = fs.readFileSync(htmlPath, "utf8");
    checkNoTranslationPlaceholders(url.pathname, htmlSource, errors);

    const robots = readRobotsMeta(htmlSource);
    if (!robots) {
      errors.push(`missing robots meta: ${url.pathname}`);
    } else if (/^\s*noindex\b/i.test(robots)) {
      errors.push(`sitemap route renders noindex: ${url.pathname} (${robots})`);
    }

    const canonicalHref = readCanonicalHref(htmlSource);
    if (!canonicalHref) {
      errors.push(`missing canonical href: ${url.pathname}`);
      continue;
    }

    let canonicalUrl;
    try {
      canonicalUrl = new URL(canonicalHref);
    } catch {
      errors.push(`invalid canonical href: ${url.pathname} (${canonicalHref})`);
      continue;
    }

    if (canonicalUrl.origin !== url.origin) {
      errors.push(`canonical origin mismatch: ${url.pathname} -> ${canonicalHref}`);
      continue;
    }

    const canonicalPath = normalizeRoutePath(canonicalUrl.pathname);
    const expectedPath = normalizeRoutePath(url.pathname);
    if (canonicalPath !== expectedPath) {
      errors.push(`canonical path mismatch: ${url.pathname} -> ${canonicalHref}`);
    }

    checkLanguageSeo(url.pathname, htmlSource, policy, url, canonicalUrl, errors);

    if (!hasMetaPropertyContent(htmlSource, "og:image:type")) {
      errors.push(`missing og:image:type meta: ${url.pathname}`);
    }
    if (!hasMetaPropertyContent(htmlSource, "og:image:width")) {
      errors.push(`missing og:image:width meta: ${url.pathname}`);
    }
    if (!hasMetaPropertyContent(htmlSource, "og:image:height")) {
      errors.push(`missing og:image:height meta: ${url.pathname}`);
    }
    if (!hasMetaNameContent(htmlSource, "twitter:image:alt")) {
      errors.push(`missing twitter:image:alt meta: ${url.pathname}`);
    }

    if (policy.kind === "ide") {
      checkIdeRoute(url.pathname, htmlSource, policy.workbenchPage === "code" ? "app-home" : "page", errors);
      checkIdePageIntro(url.pathname, htmlSource, errors);
    }

    if (policy.kind === "ide-file") {
      checkIdeFileSeoShell(url.pathname, htmlSource, errors);
    }

    if (policy.kind === "ide-symbol") {
      checkIdeSymbolSeoShell(url.pathname, htmlSource, errors);
    }

    if (policy.kind === "ide-file-index") {
      checkHubPage(url.pathname, htmlSource, expectedIdeFileRoutePaths, {
        label: "IDE file index", marker: "data-ide-file-index", linkMarker: "data-ide-file-index-link",
      }, errors);
    }

    if (policy.kind === "ide-folder") {
      const expectedChildren = expectedIdeFolderChildren.get(normalizeExactRoutePath(url.pathname));
      if (!expectedChildren) {
        errors.push(`sitemap includes a folder route with no entry-page files: ${url.pathname}`);
      } else {
        const childFolders = expectedChildren.filter((routePath) => getSeoRoutePolicy(routePath).kind === "ide-folder");
        const childFiles = expectedChildren.filter((routePath) => getSeoRoutePolicy(routePath).kind === "ide-file");
        checkHubPage(url.pathname, htmlSource, childFolders, {
          label: "IDE folder index (folders)", marker: "data-ide-folder-index", linkMarker: "data-ide-folder-link",
        }, errors);
        checkHubPage(url.pathname, htmlSource, childFiles, {
          label: "IDE folder index (files)", marker: "data-ide-folder-index", linkMarker: "data-ide-file-index-link",
        }, errors);
      }
    }

    if (policy.kind === "ide-symbol-index") {
      checkHubPage(url.pathname, htmlSource, expectedIdeSymbolRoutePaths, {
        label: "IDE symbol index", marker: "data-ide-symbol-index", linkMarker: "data-ide-symbol-index-link",
      }, errors);
    }

    if (policy.kind === "home") {
      checkHomeLayoutSeoShell(url.pathname, htmlSource, policy.locale, errors);
    }

    if (policy.kind === "home") {
      checkHomeIdeEmphasis(url.pathname, htmlSource, errors);
      checkHomeSeoCopy(url.pathname, htmlSource, errors);
      checkHomeStructuredData(url.pathname, htmlSource, errors);
    }
  }

  const explicitNoindexPaths = [...new Set([
    ...IDE_CODE_COMPATIBILITY_ROUTES.keys(),
    ...SUPPORTED_SEO_LOCALES.filter((locale) => !INDEXABLE_HOME_LOCALES.has(locale)).map((locale) =>
      withLocalePrefix("/", locale),
    ),
  ])];

  for (const locale of SUPPORTED_SEO_LOCALES) {
    for (const routePath of Object.values(IDE_PAGE_ROUTES[locale])) {
      const htmlPath = resolveBuiltHtmlPath(routePath);
      if (!pathExists(htmlPath)) {
        errors.push(`missing built HTML for IDE route: ${normalizeExactRoutePath(routePath)} -> ${formatFilePath(htmlPath)}`);
        continue;
      }
    }
  }

  // Thin symbol pages: built and linked, but noindex and without structured data.
  for (const routePath of noindexIdeSymbolRoutePaths) {
    const htmlPath = resolveBuiltHtmlPath(routePath);
    if (!pathExists(htmlPath)) {
      errors.push(`missing built HTML for noindex symbol route: ${routePath}`);
      continue;
    }
    const htmlSource = fs.readFileSync(htmlPath, "utf8");
    if (!/^\s*noindex\b/i.test(readRobotsMeta(htmlSource))) {
      errors.push(`thin symbol route must render noindex: ${routePath}`);
    }
    if (readJsonLdNodes(htmlSource).length > 0) {
      errors.push(`noindex symbol route should not emit structured data: ${routePath}`);
    }
  }

  for (const noindexPath of explicitNoindexPaths) {
    const exactPath = normalizeExactRoutePath(noindexPath);
    if (exactSitemapPaths.has(exactPath)) {
      errors.push(`noindex support route leaked into sitemap: ${exactPath}`);
    }

    const htmlPath = resolveBuiltHtmlPath(noindexPath);
    if (!pathExists(htmlPath)) {
      errors.push(`missing built HTML for noindex route: ${exactPath} -> ${formatFilePath(htmlPath)}`);
      continue;
    }

    const htmlSource = fs.readFileSync(htmlPath, "utf8");
    const robots = readRobotsMeta(htmlSource);
    if (!/^\s*noindex\b/i.test(robots)) {
      errors.push(`support route must render noindex: ${exactPath} (${robots || "missing robots"})`);
    }
    const compatibilityCanonicalPath = IDE_CODE_COMPATIBILITY_ROUTES.get(exactPath);
    if (compatibilityCanonicalPath) {
      const canonicalHref = readCanonicalHref(htmlSource);
      if (!canonicalHref) {
        errors.push(`IDE compatibility route is missing canonical href: ${exactPath}`);
      } else {
        const supportUrl = new URL(`https://example.com${exactPath}`);
        const canonicalUrl = parseAbsoluteRouteUrl(canonicalHref, supportUrl, "canonical", errors);
        if (canonicalUrl) {
          const canonicalPath = normalizeRoutePath(canonicalUrl.pathname);
          const expectedPath = normalizeRoutePath(compatibilityCanonicalPath);
          if (canonicalPath !== expectedPath) {
            errors.push(`IDE compatibility canonical mismatch: ${exactPath} -> ${canonicalHref} (expected ${expectedPath})`);
          }
        }
      }
    }
    if (
      hasJsonLdType(htmlSource, "WebSite") ||
      hasJsonLdType(htmlSource, "WebPage") ||
      hasJsonLdType(htmlSource, "BreadcrumbList")
    ) {
      errors.push(`noindex support route should not emit indexable structured data: ${exactPath}`);
    }
  }

  for (const legacyPath of getRemovedLegacyRoutePaths()) {
    const htmlPath = resolveBuiltHtmlPath(legacyPath);
    if (pathExists(htmlPath)) {
      errors.push(`removed legacy route still built: ${formatFilePath(htmlPath)}`);
    }
  }

  const legacyMentions = collectLegacyRouteMentions();
  for (const finding of legacyMentions) {
    errors.push(
      `legacy route mention remains in public docs: ${formatFilePath(finding.filePath)}:${finding.lineNo} -> ${finding.line}`,
    );
  }

  if (errors.length > 0) {
    console.error("[check-seo-indexability] failed");
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }

  console.log(`[check-seo-indexability] ok (${sitemapUrls.length} sitemap URLs checked)`);
}

try {
  main();
} catch (error) {
  console.error("[check-seo-indexability] failed");
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
