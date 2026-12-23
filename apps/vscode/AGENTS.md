# AGENTS.md (apps/vscode)

The VS Code extension. The repository's [AGENTS.md](../../AGENTS.md) applies; these rules are added for this folder.

- `src/` is the client: it starts the language server (`libs/language-server`) and adds what LSP has no message for. Language features belong in the server, not here.
- The VSIX holds only what `package.json` `files` lists, plus `package.json`, `README.md`, `CHANGELOG.md` and `LICENSE`. Everything the extension runs or VS Code loads from it (the bundles, the TextMate grammars) is written to `dist/` by `scripts/build.mjs`; nothing is loaded from `node_modules` at run time. `scripts/package.mjs` fails when the file list changes, so a new runtime file is added to `files` and to its list together.
- `README.md` here is the Marketplace page; the repository's `README.md` and its translations in `docs/readme/` say the same, so change them together. Their images (`images/`, English) come from `pnpm shots:vscode`, never from a hand-made screenshot.
- `engines.vscode` is the oldest VS Code the extension supports, and `@types/vscode` is pinned to that version so no newer API compiles. The e2e tests run in that version, and `scripts/check-grammars.mjs` tokenizes with the `vscode-textmate` and `vscode-oniguruma` versions it bundles (in its `node_modules.asar`). Raise them all together.
- Text that VS Code shows from the manifest (setting descriptions, command titles) goes in `package.nls.json` (English) and in `package.nls.<locale>.json` for the site's nine other languages. Text the client shows at run time is English in `l10n.t("...")` and is translated in `l10n/bundle.l10n.<locale>.json`; `scripts/package.mjs` fails when a bundle misses a string or keeps one the client no longer shows.
- The e2e tests (`tests/e2e/`) install the packed VSIX and run in VS Code with a copy of a project from `fixtures/` open, so a test may change its files. `fixtures/` holds small Unity projects with shaders written for the tests; Unity's own sources stay in the repository's `Packages/`.

Commands (from the repository root): `pnpm verify:vscode` builds, checks the grammars, packs and runs the e2e tests; `pnpm verify:vscode dashboard symbols` only builds, packs and runs those e2e test files. The first run downloads VS Code into `apps/vscode/.vscode-test/`.
