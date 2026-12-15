import fs from "node:fs";
import { defineConfig } from "astro/config";
import { satteri } from "@astrojs/markdown-satteri";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import {
  DEFAULT_SEO_LOCALE,
  SUPPORTED_SEO_LOCALES,
  getSeoRoutePolicy,
  isSitemapEligiblePath,
} from "./src/lib/seo-route-policy.mjs";
import { getLocaleInfo } from "./src/lib/locale-codes.mjs";
import { buildSymbolPages } from "./src/lib/symbol-pages.mjs";
import markdownTableWrap from "./src/plugins/markdown-table-wrap.mjs";

const siteUrl = (process.env.SITE_URL || "https://uslearn.clerindev.com").replace(/\/+$/, "");
const viteCacheDir = process.env.VITE_CACHE_DIR || ".cache/vite-site-seo";

// Symbol pages marked noindex (buildSymbolPages decides) stay out of the
// sitemap. Read when the sitemap is written, after the index exists.
let noindexSymbolPaths = null;
function isNoindexSymbolPath(pathname) {
  noindexSymbolPaths ??= new Set(buildSymbolPages(undefined, { expansions: false })
    .filter((symbol) => !symbol.indexable)
    .map((symbol) => symbol.routePath));
  return noindexSymbolPaths.has(pathname);
}

function includeInSitemap(page) {
  const { pathname } = new URL(page);
  return isSitemapEligiblePath(pathname) && !isNoindexSymbolPath(pathname);
}

function withSitemapLocalePrefix(routePath, locale) {
  const { prefix } = getLocaleInfo(locale);
  if (!prefix) {
    return routePath;
  }
  return routePath === "/" ? `/${prefix}/` : `/${prefix}${routePath}`;
}

function resolveSitemapAlternateLinks(pageUrl) {
  const url = new URL(pageUrl);
  const policy = getSeoRoutePolicy(url.pathname);
  if (!policy.baseRoutePath || policy.singleLocale) {
    return [];
  }

  const links = SUPPORTED_SEO_LOCALES.flatMap((locale) => {
    const routePath = withSitemapLocalePrefix(policy.baseRoutePath, locale);
    const alternatePolicy = getSeoRoutePolicy(routePath);
    if (!alternatePolicy.indexable || !alternatePolicy.sitemapEligible) {
      return [];
    }
    const url = new URL(routePath, siteUrl).toString();
    return getLocaleInfo(locale).hreflang.map((lang) => ({ lang, url }));
  });

  if (links.length <= 1) {
    return [];
  }

  links.push({
    hreflang: "x-default",
    url: new URL(withSitemapLocalePrefix(policy.baseRoutePath, DEFAULT_SEO_LOCALE), siteUrl).toString(),
  });
  return links;
}

// Shader source pages change only when the Unity packages are synced, so their
// lastmod is the sync date.
const PACKAGE_SYNCED_AT = (() => {
  try {
    const source = JSON.parse(fs.readFileSync(new URL("../../Packages/UNITY_PACKAGE_SOURCE.json", import.meta.url), "utf8"));
    return typeof source.syncedAt === "string" ? source.syncedAt : undefined;
  } catch {
    return undefined;
  }
})();
// Route kinds with their own sitemap file (sitemap-<name>-0.xml); the rest
// stays in sitemap-0.xml.
const SITEMAP_CHUNK_KINDS = { symbols: "ide-symbol", sources: "ide-file", folders: "ide-folder" };
const PACKAGE_SOURCE_KINDS = new Set(Object.values(SITEMAP_CHUNK_KINDS));
const sitemapRouteKind = (url) => getSeoRoutePolicy(new URL(url).pathname).kind;

function serializeSitemapItem(item) {
  const links = resolveSitemapAlternateLinks(item.url);
  if (links.length > 0) {
    item.links = links;
  }
  if (PACKAGE_SYNCED_AT && PACKAGE_SOURCE_KINDS.has(sitemapRouteKind(item.url))) {
    item.lastmod = PACKAGE_SYNCED_AT;
  }
  return item;
}

const sitemapChunks = Object.fromEntries(Object.entries(SITEMAP_CHUNK_KINDS)
  .map(([name, kind]) => [name, (item) => (sitemapRouteKind(item.url) === kind ? item : undefined)]));

export default defineConfig({
  site: siteUrl,
  output: "static",
  // The build goes to dist/ at the repository root, where Cloudflare Pages
  // looks for it, next to the Pages Functions in functions/.
  outDir: "../../dist",
  integrations: [sitemap({
    filter: includeInSitemap,
    serialize: serializeSitemapItem,
    chunks: sitemapChunks,
  })],
  markdown: {
    // Sätteri (Astro 7's default processor) with one hast plugin; the help
    // docs need GFM tables, images and heading ids, which it does itself.
    processor: satteri({ hastPlugins: [markdownTableWrap] }),
  },
  vite: {
    plugins: [tailwindcss()],
    cacheDir: viteCacheDir,
    optimizeDeps: {
      // Windows 환경에서 optimizeDeps prebundle discovery 단계가 종종
      // EPERM(rename)로 실패해서, Vite 5.1 지원 설정으로 discovery를 막습니다.
      noDiscovery: true,
    },
  },
});
