import type { APIRoute } from "astro";

export const GET: APIRoute = ({ site }) => {
  const base = site ? site.toString().replace(/\/+$/, "") : "";
  const sitemapIndex = `${base}/sitemap-index.xml`;

  const content = [
    "User-agent: *",
    "Allow: /",
    `Sitemap: ${sitemapIndex}`,
  ].join("\n");

  return new Response(`${content}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
