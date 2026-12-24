<!--
Thanks for the pull request. Before you start:
- The base branch is `main`, the default. Never target `production` (the published site) or `dev`.
- Typos, translations and small doc fixes need no issue; anything else links one.
  Features need the `accepted` label on their issue first.
See CONTRIBUTING.md and AGENTS.md.
-->

Closes #

## What and why

<!-- What this changes, in a few sentences, and why this way. -->

## How I checked it

<!-- Commands you ran and what you looked at in the extension or on the page (file, keywords, VS Code or browser). -->

- [ ] `pnpm typecheck`
- [ ] `pnpm test:core` (analyzer or index generator changed)
- [ ] `pnpm test:site` (IDE state code changed)
- [ ] `pnpm check:i18n` (UI text of the site changed)
- [ ] `pnpm build` (pages, styles or the site changed)
- [ ] `pnpm verify:vscode` (the extension or the language server changed)
- [ ] `pnpm check:unity-bridge` (the Unity package changed)

## AI assistance

- [ ] No AI tools were used.
- [ ] AI tools helped: <!-- which tool, and for what -->

## Checklist

- [ ] This pull request does one thing: the issue above, and nothing unrelated.
- [ ] It follows the conventions in AGENTS.md (style of the surrounding code, no compatibility layers, UI text in all locales).
- [ ] It does not touch `Packages/`, `apps/site/public/generated/`, `release/`, `dist/` or `apps/vscode/dist/`.
- [ ] Docs in `docs/architecture/` or the help pages are updated if behavior changed.
- [ ] I have read every line of this diff and can explain it.
