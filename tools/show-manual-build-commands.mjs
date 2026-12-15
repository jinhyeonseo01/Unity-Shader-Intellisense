// `pnpm astro` prints the project's build commands instead of running the Astro CLI.
const sections = [
  ["Build", [
    "pnpm build            # builds the index only when Packages/ or the analyzer changed, then the site",
  ]],
  ["Verify", [
    "pnpm verify           # index, engine and site tests, determinism, file views, runtime, build, site checks",
  ]],
  ["Deploy (work on dev, merge into main when it builds; Cloudflare Pages deploys production)", [
    "pnpm release:index    # on main; then commit release/index-v6",
    "git checkout production && git merge --no-ff main && git push origin production",
  ]],
  ["Astro CLI directly (the site is apps/site)", [
    "pnpm -C apps/site exec astro <command>",
  ]],
];

for (const [title, commands] of sections) {
  console.log(`\n${title}:`);
  for (const command of commands) console.log(`  ${command}`);
}
console.log("");
