// `pnpm release:index`: run on main before merging it into production to deploy.
// Updates release/index-v6 (tools/_lib/index-release.mjs); commit the result.
// Running it again without input changes leaves the folder unchanged.

import { releaseIndex } from "./_lib/index-release.mjs";

try {
  const fingerprint = releaseIndex();
  process.stdout.write(`[release-index] release/index-v6 holds the index of ${fingerprint.slice(0, 12)}; commit it before merging into production\n`);
} catch (error) {
  process.stderr.write(`[release-index] ${error.message}\n`);
  process.exit(1);
}
