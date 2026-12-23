// Where the project is outside of VS Code: its repository, its page in the
// Marketplace, and the web version, which has Unity's shader sources and the same
// views of them.
import { env } from "vscode";
import type { DashboardPage } from "./dashboard-html";

export const REPOSITORY_URL = "https://github.com/jinhyeonseo01/Unity-Shader-Intellisense";
export const MARKETPLACE_URL = "https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity";
const SITE_URL = "https://uslearn.clerindev.com";
// English has no folder of its own.
const SITE_LANGUAGES = ["de", "es", "fr", "ja", "ko", "pt-br", "ru", "zh-cn", "zh-tw"];
const SITE_PATHS: Record<DashboardPage, string> = { home: "/ide/", shaders: "/ide/", settings: "/ide/", graph: "/ide/graph/", symbols: "/ide/index/" };

/**
 * Whether the web version has the file. A name from the user's project is never
 * put into an address.
 */
export const onWeb = (file: string) => /^(<BUILTIN>|Packages\/com\.unity\.render-pipelines\.(core|universal|universal-config))\//.test(file);

/** The page of the web version with what the dashboard's page shows. `line`: counted from 1. */
export function webUrl(page: DashboardPage, file: string | null, line?: number, language = env.language): string {
  const url = new URL(`${SITE_LANGUAGES.includes(language) ? `/${language}` : ""}${SITE_PATHS[page]}`, SITE_URL);
  if (file !== null && page !== "symbols" && onWeb(file)) {
    url.searchParams.set("file", file);
    if (line && page !== "graph") url.searchParams.set("line", String(line));
  }
  return url.href;
}
