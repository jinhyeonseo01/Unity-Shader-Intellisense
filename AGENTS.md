# AGENTS.md

Instructions for AI coding assistants (and the people using them) working on this repository. Human contributors: read [CONTRIBUTING.md](CONTRIBUTING.md) first; this file holds the technical rules both of you follow.

## What this project is

Unity Shader IntelliSense is a set of Unity shader tools on one analysis engine. The Unity Shader Web IDE (https://uslearn.clerindev.com) shows Unity's URP, Core and Built-in shader sources in a browser IDE: go to definition, hover, keyword-dependent dimming of `#if` blocks, an include graph, a symbol index and editable in-browser workspaces. It is a static Astro site with a Monaco editor; the analysis runs in a Web Worker and, ahead of time, in a Node index generator. Both use the same analyzer. The VS Code extension, Shader IntelliSense for Unity, runs that analyzer in a language server. The client is in `apps/vscode/`, the server in `libs/language-server/`; why they work the way they do is in `docs/architecture/VSCODE_DECISIONS.md`. It supports Unity 6000.7 and later, the versions from when it was started; add no code or data for older Unity versions. It is released on GitHub, the VS Code Marketplace and Open VSX (`docs/guides/DEPLOYMENT.md` §8). The README introduces the extension first and the web version second.

## Repository layout

| Path | What it is |
|---|---|
| `libs/engine/` | The analysis engine (`@clerin/shader-engine`), plain TypeScript with no DOM and no Node APIs, in `src/`: lexer → preprocessor (macro expansion, Unity pass rules, injected defines) → parser → binder and types → services (definition, hover, semantic tokens, file view) |
| `libs/engine/tests/`, `libs/engine/data/` | Analyzer tests (`node --test`); reviewed symbol descriptions, the files of the start page |
| `apps/site/` | The site (`@clerin/shader-site`): Astro config, `public/`, site state tests in `tests/` |
| `apps/site/src/scripts/shader-ide/` | The IDE: `bootstrap/` controllers, `ui/` DOM, `state/` state and storage, `worker/` analysis worker, `language/` Monarch grammar, `docs/` in-app help (`content/<locale>/*.md`) |
| `libs/include-graph/` | The include graph (`@clerin/shader-include-graph`): model, layouts and view, which the site and the VS Code extension draw with |
| `apps/site/src/scripts/reference-graph/` | The site's include graph page |
| `apps/site/src/i18n/<locale>/` | UI text (`ui.ts`) and build-time text (`site.ts`) for 10 locales; English (`en`) is the source |
| `apps/site/src/pages/`, `components/`, `layouts/` | Astro pages: the IDE pages and the static entry pages per shader file and symbol |
| `tools/` | Index generator (`build-index.mjs`), checks (`tools/checks/`), Unity oracle tools, readers of `Packages/` on disk (`tools/_lib/`) |
| `docs/architecture/` | How the code works now (Korean). Start at `OVERVIEW.md`. `VSCODE_DECISIONS.md` has the decisions behind the VS Code extension |
| `libs/language-server/` | The language server (`@clerin/shader-language-server`): LSP over the engine, a Node process that the VS Code extension or another editor starts |
| `apps/vscode/` | The VS Code extension: the client in `src/`, e2e tests in `tests/e2e/`, small Unity projects for them in `fixtures/`. Its own rules: `apps/vscode/AGENTS.md` |
| `apps/cli/` | The command `shaderis` (`@clerin/shader-cli`): the analyzer for AI tools, as commands, a hook and an MCP server, and the Claude Code plugin that holds them. How it works is in `docs/architecture/AI_TOOLS.md` |
| `unity-bridge/` | The Unity package (C#, editor only) that opens shaders in VS Code and tells the extension what only the running editor knows; its checks run Unity from `tools/unity-bridge/` |
| `Packages/` | Unity's shader sources, **third-party, never edit** |
| `apps/site/public/generated/`, `release/index-v6/`, `dist/`, `apps/vscode/dist/`, `apps/cli/dist/` | **Generated, never edit by hand** |

## Commands

```bash
pnpm install
pnpm dev                    # http://localhost:4321/
pnpm typecheck              # type check: the engine alone (no DOM), the language server, the command, the extension, then the rest
pnpm test:core              # analyzer tests
pnpm test:site              # site state tests
pnpm test:server            # language server tests
pnpm test:cli               # the command for AI tools
pnpm build:cli              # its plugin, into apps/cli/dist/plugin
pnpm check:i18n             # translations complete
pnpm build                  # static build
pnpm verify:vscode          # VS Code extension: server tests, bundle, grammar check, VSIX, e2e tests in VS Code
pnpm verify:vscode dashboard  # only build, pack and the named e2e test files (tests/e2e/dashboard.test.ts)
pnpm check:unity-bridge     # the Unity package, in a temporary project (needs --unity <path to Unity.exe>)
pnpm verify                 # everything, about 6 minutes
```

Node.js 22.18+ or 24.12+, pnpm 11. Run commands from the repository root, a pnpm workspace (`apps/*`, `libs/*`). The first `pnpm dev` or `pnpm build` generates the shader index from `Packages/`, which takes a few minutes.

The site imports the engine by package name (`@clerin/shader-engine/<module>`), and only the modules listed in `exports` of `libs/engine/package.json`. The engine imports nothing from the site. The include graph imports only the engine. The VS Code extension imports only the language server's `protocol` module and the include graph; the server is bundled into its own file that the extension starts. The command `shaderis` imports only the language server's `offline` module.

## Rules for a change

1. **One issue, one change.** Touch only what the issue needs. No drive-by refactoring, reformatting, renaming or reordering of code the issue does not require.
2. **Keep the diff small.** If a fix needs a large change, stop and describe the plan in the issue instead of writing it.
3. **No new dependencies** unless the issue says they were agreed on.
4. **Do not edit** `Packages/`, `apps/site/public/generated/`, `release/`, `dist/`, or lockfile entries unrelated to the change.
5. **Follow the code around you**: its naming, file layout, module boundaries and error handling. Put a rule in the one place that already owns it instead of copying it.
6. **No compatibility layers.** When something is renamed or replaced, update every user and delete the old name. No aliases, re-exports, redirects, fallbacks for old stored data or migration shims.
   The one exception is the workspaces users keep in the browser (their files, folders and workspace names), which users cannot make again. A change to how they are stored adds a step to `apps/site/src/scripts/shader-ide/state/workspace-format.ts`, which raises the format version, and a check in `tools/checks/fixtures/check-workspace-persistence.fixture.ts` that opens data of the previous format. A store runs the steps once, when it opens older data, and saves the result in the current format; the rest of the code reads only the current format. Data a step cannot read is backed up, never dropped. Released steps are not changed or removed. Share links, open tabs, recent history and settings are not covered.
7. **Comments** are in English, in plain sentences, and say *why* the code is the way it is. Do not cite issues, plans or chat; do not leave commented-out code or TODOs without an issue.
8. **UI text** goes through `apps/site/src/i18n/`: add the key to `en/ui.ts` (or `site.ts`) and to every other locale. A real translation is preferred; the check fails on missing keys.
9. **Behavior changes** update the matching page in `docs/architecture/` (Korean) and, if users see it, the help pages in `apps/site/src/scripts/shader-ide/docs/content/`.
10. **Analyzer changes** come with a test in `libs/engine/tests/` that fails without the change.

## Before you finish

- `pnpm typecheck` passes.
- `pnpm test:core` passes when `libs/engine/` or the index generator changed; `pnpm test:site` when the site's state code changed.
- `pnpm check:i18n` passes when UI text changed.
- `pnpm verify:vscode` passes when `apps/vscode/` or `libs/language-server/` changed.
- `pnpm test:cli` passes when `apps/cli/` or `libs/language-server/` changed.
- `pnpm check:unity-bridge` passes when `unity-bridge/` changed.
- `pnpm build` passes when pages, styles or the site changed; `pnpm verify` is the full set.
- The diff contains only the change the issue asked for.

## Branches

`main` is the integration branch and the default. External contributors branch from `main` and open pull requests against `main`. For maintainer work, use `dev` and branch longer tasks such as `vscode/formatter` from `dev`. Merge those branches back into `dev` before integrating verified changes into `main`. Only the maintainer updates `production` because a push deploys the site.
