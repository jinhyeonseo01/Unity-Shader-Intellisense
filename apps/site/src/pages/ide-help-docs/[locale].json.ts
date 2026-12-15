import type { APIRoute, GetStaticPaths } from "astro";
import { getViewerHelpCatalog, VIEWER_HELP_LOCALES } from "../../scripts/shader-ide/docs/help-docs";
import type { ViewerHelpLocale } from "../../scripts/shader-ide/docs/help-doc-types";

// Full help catalog (bodies included) per locale. Pages other than Documents
// embed only the index and fetch this the first time a doc is opened (R8).
export const getStaticPaths: GetStaticPaths = () => VIEWER_HELP_LOCALES.map((locale) => ({ params: { locale } }));

export const GET: APIRoute = async ({ params }) => {
  const catalog = await getViewerHelpCatalog(params.locale as ViewerHelpLocale, { content: true });
  return new Response(JSON.stringify(catalog), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
