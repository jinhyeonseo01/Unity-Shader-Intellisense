// What the scripts find beside the browser's own: the page's script (`Page`,
// src/page.ts) and what the build puts in.
declare const vscode: { postMessage: (message: unknown) => void };
declare const kept: { view?: unknown };
declare const keep: () => void;
/** The bundled layout worker (scripts/build.mjs). */
declare const STRUCTURE_WORKER: string;
declare module "*.css" {
  const text: string;
  export default text;
}
