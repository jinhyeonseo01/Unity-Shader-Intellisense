# Contributing to Unity Shader IntelliSense

Thanks for helping. Bug reports, ideas, translations and code are all welcome. This page explains how to get a change in; the technical rules for the code itself are in [AGENTS.md](AGENTS.md).

Issues and pull requests can be written in English or Korean (한국어도 괜찮습니다).

## 1. Start with an issue

| You want to… | Do this |
|---|---|
| Report a bug | Open a bug report for the [VS Code extension](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml), which is also the form for the Unity package, or for the [web version](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report_web.yml). Include the file, line and keywords; in the web version, *Copy link* in the editor toolbar gives an address with all of them. You may send a fix right after. |
| Suggest a feature or a bigger change | Open a [feature request](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml) and **wait until it gets the `accepted` label** before writing code. A pull request for a change nobody agreed on may be closed. |
| Fix a typo, a translation or a few lines of docs | Send a pull request directly; no issue needed. |
| Ask a question or share an idea | Use [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions). |
| Report a security problem | **Do not open a public issue.** See [SECURITY.md](SECURITY.md). |

## 2. Branches

| Branch | What it is |
|---|---|
| `main` | The integration branch and the default. It always builds. **Branch from `main` and open your pull request against `main`.** |
| `production` | The published site. A push to `production` deploys https://uslearn.clerindev.com. Only the maintainer updates it. The extension is not released from here but from `vscode-v*` tags on `main`. |
| `dev` | The maintainer's work in progress. It may hold unfinished work: do not branch from it. |

A pull request against `production` or `dev` gets its base changed to `main`.

## 3. Set up

Requirements: Node.js 22.18+ (or 24.12+) and pnpm 11.

```bash
git clone https://github.com/<you>/Unity-Shader-Intellisense.git
cd Unity-Shader-Intellisense
pnpm install
pnpm dev            # the web version at http://localhost:4321/
pnpm verify:vscode  # build, test and pack the VS Code extension
```

The first `pnpm dev` builds the shader index from `Packages/`. It takes a few minutes and several GB of memory; later runs reuse it until its inputs change. The extension does not need the index. On Windows, run `git config core.longpaths true` before cloning into a deep folder.

The first `pnpm verify:vscode` downloads the VS Code that the tests run in. It leaves the packed extension in `apps/vscode/out/`: install that file with **Extensions: Install from VSIX...** to try your change. The rules for this part are in [apps/vscode/AGENTS.md](apps/vscode/AGENTS.md).

## 4. Make the change small

- One pull request fixes one issue.
- Change only what the issue needs: no unrelated refactoring, formatting, renaming or reordering.
- No new dependencies unless they were agreed on in the issue.
- Do not edit `Packages/` (Unity's sources), `apps/site/public/generated/`, `release/`, `dist/` or `apps/vscode/dist/` (generated).
- Follow the conventions in [AGENTS.md](AGENTS.md): naming and layout of the code around you, no compatibility layers, English comments that explain *why*, UI text in all 10 locales.

A large pull request may be closed with a request to split it.

## 5. Check before you push

```bash
pnpm typecheck              # always
pnpm test:core              # analyzer or index generator changed
pnpm test:site              # IDE state code changed
pnpm check:i18n             # UI text of the site changed
pnpm build                  # pages, styles or the site changed
pnpm verify:vscode          # the extension or the language server changed
pnpm check:unity-bridge     # the Unity package changed (needs --unity <path to Unity.exe>)
```

`pnpm verify` runs everything (about 3 minutes).

## 6. Using AI

AI tools are welcome, under the same rules as everyone else:

- **Say so.** The pull request template asks whether AI helped and which tool. This does not count against you; it tells the reviewer where to look.
- **You are the author.** Read and understand every line you submit, run the checks yourself, and be ready to answer questions about it. Unreviewed AI output may be closed without a detailed review.
- **Keep it local.** AI makes large rewrites easy; this project only takes the smallest change that solves the issue, in the style of the surrounding code. [AGENTS.md](AGENTS.md) is written for your assistant: most tools read it on their own.
- **Issues too.** Only report a bug an AI found after you reproduced it yourself in the extension or on the site.

## 7. Translations

The site and the extension have 10 languages. English is the source.

- **Site**: the other locales are in `apps/site/src/i18n/<locale>/` (`ui.ts` for the IDE, `site.ts` for build-time text) and the help pages in `apps/site/src/scripts/shader-ide/docs/content/<locale>/`. `pnpm check:i18n` lists missing keys.
- **Extension**: `apps/vscode/package.nls.<locale>.json` has the names of commands and the descriptions of settings, `apps/vscode/l10n/bundle.l10n.<locale>.json` the rest. `pnpm verify:vscode` fails when a text is missing.

Keep the terms used in the rest of that locale.

## 8. Review and merge

The maintainer reviews pull requests against `main` and squash-merges them. Your change reaches the extension with its next release, and the site with the next deploy, when `main` is merged into `production`. The maintainer refreshes the released shader index (`release/index-v6/`) at deploy time, so you never need to commit it.

## License

By contributing, you agree that your contribution is licensed under the [Apache License 2.0](LICENSE), like the rest of the project's own code (Section 5 of the license). Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
