// Monaco from its ESM build, bundled by Vite and loaded on
// demand. Until 0.52.2 the site loaded the AMD build from jsDelivr; Monaco
// deprecated that build in 0.53 and its worker entry is gone.
//
// The full `monaco-editor` entry, as the AMD `editor.main` was: the
// tree-shakeable `features/register.all` (0.56+) leaves out editor features
// the viewer needs, among them document semantic tokens, which carry the
// analyzer's highlighting and the dimming of inactive code.
// `tools/checks/check-monaco-features.mjs` reads the entry below and checks
// that it still loads those features.
//
// The viewer only uses its own languages (hlsl, shaderlab), so the one worker
// it needs is the editor worker. The language-service workers the full entry
// brings along (TypeScript, CSS, HTML, JSON) are built but never requested;
// a request for one means a model of that language was created, so it is
// logged rather than silently served by the editor worker.
import EditorWorker from "monaco-editor/editor/editor.worker?worker";

export type MonacoApi = typeof import("monaco-editor");

const EDITOR_WORKER_LABEL = "editorWorkerService";

let monacoPromise: Promise<MonacoApi> | null = null;

export function loadMonaco(): Promise<MonacoApi> {
  monacoPromise ??= (async () => {
    globalThis.MonacoEnvironment = {
      getWorker: (_workerId, label) => {
        if (label !== EDITOR_WORKER_LABEL) {
          console.warn(`[monaco-loader] unexpected Monaco worker "${label}"; serving the editor worker`);
        }
        return new EditorWorker();
      },
    };
    return import("monaco-editor");
  })();
  return monacoPromise;
}
