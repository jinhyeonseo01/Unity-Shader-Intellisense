// The one step of `prebuild` that provides Index v6.
// Locally: builds it only when its inputs changed (the inputs and their
// fingerprint, .cache/index-v6-stamp.json, are defined in
// tools/_lib/index-build.mjs). In the Cloudflare Pages build (CF_PAGES):
// restores the released copy and never generates (tools/_lib/index-release.mjs;
// docs/guides/DEPLOYMENT.md).
//
//   node tools/ensure-index.mjs [--force]

import { ensureIndex } from "./_lib/index-build.mjs";
import { restoreReleasedIndex } from "./_lib/index-release.mjs";

try {
  if (process.env.CF_PAGES) {
    process.stdout.write(`[ensure-index] restored the released index (${restoreReleasedIndex().slice(0, 12)})\n`);
  } else {
    ensureIndex({ force: process.argv.includes("--force") });
  }
} catch (error) {
  process.stderr.write(`[ensure-index] ${error.message}\n`);
  process.exit(1);
}
