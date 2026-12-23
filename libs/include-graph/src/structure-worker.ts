// How a page that Vite builds loads the layout worker: Vite reads this URL and bundles the
// file behind it, so it has to be written out next to `new Worker`.
export const createStructureWorker = (): Worker => new Worker(new URL("./structure-layout.worker.ts", import.meta.url), { type: "module" });
