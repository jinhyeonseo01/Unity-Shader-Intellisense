<div align="center">

<a href="https://uslearn.clerindev.com/">
  <img src="apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE: read Unity's shader source in the browser, the way the compiler sees it" width="820" />
</a>

<h1>Unity Shader Web IDE</h1>

<p><b>Read Unity's URP and Core shader source in the browser, the way the compiler sees it.</b><br />
Go to definition across packages, see which <code>#if</code> blocks your keywords compile, and trace every <code>#include</code>. Nothing to install.</p>

<p>
  <a href="https://uslearn.clerindev.com/"><b>Open the IDE</b></a> ·
  <a href="https://uslearn.clerindev.com/ide/index/">Symbol Index</a> ·
  <a href="https://uslearn.clerindev.com/ide/graph/">Include Graph</a> ·
  <a href="https://uslearn.clerindev.com/ide/workspaces/">Workspaces</a> ·
  <a href="https://uslearn.clerindev.com/ide/docs/">User Guide</a>
</p>

<p>
  <a href="https://uslearn.clerindev.com/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="Unity 6000.7" src="https://img.shields.io/badge/Unity-6000.7.0f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.7.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.7.0-2f6fb0" />
  <img alt="10 languages" src="https://img.shields.io/badge/UI-10%20languages-6f42c1" />
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue" /></a>
</p>

<p>
  <b>English</b> ·
  <a href="docs/readme/README.ko.md">한국어</a> ·
  <a href="docs/readme/README.ja.md">日本語</a> ·
  <a href="docs/readme/README.zh-CN.md">简体中文</a>
</p>

</div>

---

## Why

URP's shader code is spread over hundreds of headers. A single `Lit.shader` pass pulls in dozens of files, macros wrap most of the API, and `#pragma multi_compile` keywords decide which `#if` blocks exist at all. Reading it on GitHub or in a text editor means grepping for definitions and guessing which branch compiles.

Unity Shader Web IDE indexes every symbol of the URP, Core and Built-in shader sources ahead of time and runs the preprocessor the way Unity does: per shader pass, with the keywords and platform defines you choose. You can follow `LitPassFragment` down to `Core.hlsl` with `F12`, and see the code that actually compiles for a given rendering setup.

## Features

### Navigate like in a desktop IDE

Hover a function, struct, macro or variable for its signature, the comment above it, and the file and line where it is defined. `F12` (or `Ctrl`+click) jumps to the definition, even into another package; `Alt+←` comes back. The outline lists every function, struct and macro of the file.

<img src="apps/site/public/images/ide-help/editor-hover.webp" alt="Hovering a function shows its signature and where it is defined" width="720" />

### See the code your keywords compile

A shader compiles differently for every keyword combination. Pick a material preset or turn keywords on one by one, and the `#if` blocks that do not compile fade out. An `.hlsl` header is analyzed inside the shader pass that includes it (`LitForwardPass.hlsl` → `Lit.shader`, ForwardLit pass), so its keywords are right too.

The **rendering environment** works like the URP Asset inspector: choose a platform (D3D11, Vulkan, Metal…), a rendering path (Forward, Forward+, Deferred) and settings such as shadow cascades, SSAO or decals, and the IDE turns on the keywords and defines Unity would.

<img src="apps/site/public/images/ide-help/inactive-code.webp" alt="#if blocks that do not compile with the current keywords are dimmed" width="720" />

### Trace every include

**Graph** puts one file in the middle: what it includes on the right, what includes it on the left, one column per step. Switch to the **whole structure** view to lay out everything a shader reaches, pick a single pass, or right-click a file and choose **Show paths to this file** to answer "why does this header come in?".

<img src="apps/site/public/images/ide-help/graph.webp" alt="Include graph centered on Lit.shader" width="720" />

### Search about 12,000 symbols

**Index** searches every function, macro, variable, struct, constant buffer and field of the URP, Core and Built-in packages, filtered by kind, package and file type. Each result opens the exact line, and key symbols have their own page with a description.

<img src="apps/site/public/images/ide-help/index.webp" alt="Symbol search results" width="720" />

### Write your own shaders in Workspaces

**Workspaces** gives you a virtual `Assets/` folder in the browser. Include the URP headers and you get the same hover, go to definition and keyword analysis, plus completion and parameter hints while you type. Keep several workspaces, start from a URP Unlit template, copy package shaders in, and import or export everything as a ZIP. Files are saved in your browser (IndexedDB); nothing is uploaded.

<img src="apps/site/public/images/ide-help/workspaces.webp" alt="Editing a shader in Workspaces" width="720" />

### And also

- **Share a place in the code**: *Copy link* gives an address with the file and line; *Copy embed* gives an `<iframe>` showing just the lines you selected.
- **10 languages**: English, 한국어, 日本語, 简体中文, 繁體中文, Русский, Français, Español, Português (Brasil), Deutsch.
- **Works on phones**: the layout adapts to narrow screens.
- **No sign-in, no install**: everything runs in the browser. The analyzer runs in a Web Worker, so the editor stays responsive.

## Shader sources

The site shows one Unity version at a time, taken unmodified from the editor's built-in packages.

| Package | Version | Path in the IDE |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes (legacy `.cginc`) | Unity 6000.7.0f1 | `<BUILTIN>/…` |

When a new Unity version ships, the sources and the index are replaced rather than kept side by side.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `F12`, `Ctrl(Cmd)`+click, `Ctrl(Cmd)+Enter` | Go to definition |
| `Alt+←` / `Alt+→` | Back / forward |
| `/`, `Ctrl(Cmd)+P` | Search files |
| `Ctrl(Cmd)+Space` | Completion |
| `F1`, `Ctrl(Cmd)+Shift+P` | Command list |

All shortcuts, and how each screen works, are in the [User Guide](https://uslearn.clerindev.com/ide/docs/).

## Limitations

- The analysis is a model of Unity's preprocessor and compiler front end, not the real compiler. It reads code; it does not compile or render shaders.
- Shader Graph (`.shadergraph`) files are not shown or analyzed, and ShaderLab blocks (`Properties`, render states) are highlighted but not type-checked.
- Completion and parameter hints work in Workspaces; package files are read-only.
- With several keywords on at once, references *outside* the current file are an approximation. What the editor highlights in the current file is exact.

Found a wrong definition or a block dimmed by mistake? Please [open an issue](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues) with the file, line and keywords.

## Contributing

Bug reports, ideas, translations and code are welcome, in English or Korean.

- **Start with an issue**: a [bug report](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=bug_report.yml) or a [feature request](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=feature_request.yml). Features wait for the `accepted` label before a pull request; typos and translations can go straight to a pull request.
- **Pull requests go to `main`**, the default branch. `production` is the published site and only changes on deploys.
- **AI tools are fine**: say so in the pull request, keep the change as small as the issue needs, and follow the conventions in [AGENTS.md](AGENTS.md).
- Questions and ideas: [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/discussions). Security problems: [SECURITY.md](SECURITY.md).

Details are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Requirements: Node.js 22.18+ (or 24.12+) and pnpm 11.

```bash
pnpm install
pnpm dev        # http://localhost:4321/ (builds the shader index first if needed)
pnpm build      # static site in dist/
pnpm verify     # all checks, about 3 minutes
```

| Path | What it is |
|---|---|
| `libs/engine/` | The analyzer in plain TypeScript: lexer → preprocessor (macro expansion, Unity pass rules, injected defines) → parser → binder and types → services (definition, hover, semantic tokens). Shared by the index generator (Node) and the analysis worker (browser) |
| `tools/build-index.mjs` | Builds the shader index from `Packages/` |
| `apps/site/src/scripts/shader-ide/` | The IDE (Astro + Monaco Editor) |
| `apps/site/src/scripts/reference-graph/` | The include graph |
| `apps/vscode/docs/` | Plan for a VS Code extension built on the same engine (Korean; not released yet) |
| `Packages/` | Unity shader sources (see [Shader sources](#shader-sources)) |

The developer documentation is written in Korean: start at [docs/README.md](docs/README.md) and [docs/architecture/OVERVIEW.md](docs/architecture/OVERVIEW.md).

## Credits and license

- The code and documentation of this project are © 2026 Clerin, licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for what is not covered.
- Shader sources in [`Packages/`](Packages/) are © Unity Technologies, under the licenses in each package ([Unity Companion License](https://unity.com/legal/licenses/unity-companion-license) for URP and Core). They are included so the site can show and analyze them, and are not covered by the Apache License. The generated index (`release/index-v6/`, `apps/site/public/generated/`) is built from them and keeps their terms.
- Built with [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/) and [dagre](https://github.com/dagrejs/dagre). Hosted on Cloudflare Pages.
- Unity and Universal Render Pipeline are trademarks of Unity Technologies. This project is not affiliated with or endorsed by Unity Technologies.

Made by Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01)).
