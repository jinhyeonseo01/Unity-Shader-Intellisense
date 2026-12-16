<div align="center">

<a href="https://uslearn.clerindev.com/">
  <img src="apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE: read Unity's shader source in the browser, the way the compiler sees it" width="820" />
</a>

<h1>Unity Shader IntelliSense</h1>

<p><b>Read and write Unity shaders the way the compiler sees them.</b><br />
Go to definition across URP and Core, see which <code>#if</code> blocks your keywords compile, and trace every <code>#include</code>:<br />
in the browser with the <b>Unity Shader Web IDE</b>, and in your own project with the <b>VS Code extension</b>.</p>

<p>
  <a href="https://uslearn.clerindev.com/"><b>Open the Web IDE</b></a> ·
  <a href="#vs-code-extension"><b>Install for VS Code</b></a> ·
  <a href="https://uslearn.clerindev.com/ide/docs/">User Guide</a> ·
  <a href="https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml">Report a bug</a>
</p>

<!-- 🚧 At the extension's release: replace the "in development" badge with the VS Code Marketplace version and installs badges and the Open VSX downloads badge. -->
<p>
  <a href="https://uslearn.clerindev.com/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="VS Code extension: in development" src="https://img.shields.io/badge/VS%20Code%20extension-in%20development-lightgrey" />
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

URP's shader code is spread over hundreds of headers. A single `Lit.shader` pass pulls in dozens of files, macros wrap most of the API, and `#pragma multi_compile` keywords decide which `#if` blocks exist at all. In a plain text editor you grep for definitions, guess which branch compiles, and find your mistakes only when Unity compiles.

Unity Shader IntelliSense analyzes shaders the way Unity compiles them: one shader pass at a time, with the keywords and the platform defines of a real rendering setup. That one engine drives two tools.

| | 🌐 Unity Shader Web IDE | 🧩 Shader IntelliSense for Unity |
|---|---|---|
| **Use it to** | Read and learn Unity's shader source | Write shaders in your own Unity project |
| **Where** | In the browser, nothing to install | VS Code (Marketplace, Open VSX) and other LSP editors |
| **Unity version** | The latest: Unity 6000.7, URP and Core 17.7.0 | The one your project uses |
| **Keywords** | You pick them: material presets, rendering environment | Read from your project, with previews on top |
| **Get it** | [uslearn.clerindev.com](https://uslearn.clerindev.com/) | [Install](#install) 🚧 *not released yet* |

## Highlights

- 🎯 **Compiles like Unity**: each shader pass is its own unit, with the platform, stage and target defines measured in Unity. A dimmed block is a block that does not compile.
- 🔑 **Knows your keywords**: turn on a material preset, a URP setting or a single keyword, and the code that compiles changes with it.
- 🧭 **Go to definition anywhere**: through macros and `#include`s, from your pass down into Core.
- 🕸️ **Every include, traced**: a graph that answers "why does this header come in?".
- 🩺 **Catches mistakes as you type**: HLSL errors Unity's compiler would report, and C# habits such as `Vector3` fixed to `float3`.
- ✅ **Checked against Unity**: the preprocessing is compared with the output of Unity's own preprocessor.

## Getting started

**In the browser**, nothing to install:

1. Open [uslearn.clerindev.com](https://uslearn.clerindev.com/) and pick a shader in **Files**.
2. Hover a function to read it; press `F12` to jump to its definition.
3. Open **Analyzer** and turn keywords on: the `#if` blocks change with them.

**In VS Code**:

1. Install **Shader IntelliSense for Unity** 🚧 *Marketplace and Open VSX links at release*.
2. Open your Unity project's folder, the one with `Assets/` and `Packages/`.
3. Open a `.shader` or `.hlsl` file. The status bar shows your Unity version and the pass being analyzed.

## Web IDE

Unity's shader source is easier to learn when you can click through it. [The web IDE](https://uslearn.clerindev.com/) indexes every symbol of the URP, Core and Built-in sources ahead of time, and analyzes the rest in your browser.

### Navigate like in a desktop IDE

Hover a function, struct, macro or variable for its signature, the comment above it, and the file and line where it is defined. `F12` (or `Ctrl`+click) jumps to the definition, even into another package; `Alt+←` comes back. The outline lists every function, struct and macro of the file.

<img src="apps/site/public/images/ide-help/editor-hover.webp" alt="Hovering a function shows its signature and where it is defined" width="720" />

### See the code your keywords compile

A shader compiles differently for every keyword combination. Pick a material preset or turn keywords on one by one, and the `#if` blocks that do not compile fade out. An `.hlsl` header is analyzed inside the shader pass that includes it (`LitForwardPass.hlsl` → `Lit.shader`, ForwardLit pass), so its keywords are right too.

The **rendering environment** works like the URP Asset inspector: choose a platform (D3D11, Vulkan, Metal…), a rendering path (Forward, Forward+, Deferred) and settings such as shadow cascades, SSAO or decals, and the IDE turns on the keywords and defines Unity would.

<img src="apps/site/public/images/ide-help/inactive-code.webp" alt="#if blocks that do not compile with the current keywords are dimmed" width="720" />

### Trace every include

**Graph** puts one file in the middle: what it includes on the right, what includes it on the left, one column per step. Switch to the **whole structure** view to lay out everything a shader reaches, pick a single pass, or right-click a file and choose **Show paths to this file**.

<img src="apps/site/public/images/ide-help/graph.webp" alt="Include graph centered on Lit.shader" width="720" />

### Search about 12,000 symbols

**Index** searches every function, macro, variable, struct, constant buffer and field of the URP, Core and Built-in packages, filtered by kind, package and file type. Each result opens the exact line, and key symbols have their own page with a description.

<img src="apps/site/public/images/ide-help/index.webp" alt="Symbol search results" width="720" />

### Write your own shaders in Workspaces

**Workspaces** gives you a virtual `Assets/` folder in the browser. Include the URP headers and you get the same hover, go to definition and keyword analysis, plus completion and parameter hints while you type. The editor underlines code Unity's compiler would reject, and fixes C# habits such as `Vector3` or `Mathf.Lerp` to their HLSL form. Keep several workspaces, start from a URP Unlit template, copy package shaders in, and import or export everything as a ZIP. Files stay in your browser (IndexedDB); nothing is uploaded.

<img src="apps/site/public/images/ide-help/workspaces.webp" alt="Editing a shader in Workspaces" width="720" />

### And also

- 🔗 **Share a place in the code**: *Copy link* gives an address with the file and line; *Copy embed* gives an `<iframe>` showing just the lines you selected.
- 🌍 **10 languages**: English, 한국어, 日本語, 简体中文, 繁體中文, Русский, Français, Español, Português (Brasil), Deutsch.
- 📱 **Works on phones**: the layout adapts to narrow screens.
- ⚡ **No sign-in, no install**: the analyzer runs in a Web Worker, so the editor stays responsive.

<details>
<summary><b>Shader sources in the web IDE</b></summary>

<br />

The site shows one Unity version at a time, taken unmodified from the editor's built-in packages. When a new Unity version ships, the sources and the index are replaced rather than kept side by side.

| Package | Version | Path in the IDE |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes (legacy `.cginc`) | Unity 6000.7.0f1 | `<BUILTIN>/…` |

</details>

<details>
<summary><b>Keyboard shortcuts</b></summary>

<br />

| Key | Action |
|---|---|
| `F12`, `Ctrl(Cmd)`+click, `Ctrl(Cmd)+Enter` | Go to definition |
| `Alt+←` / `Alt+→` | Back / forward |
| `/`, `Ctrl(Cmd)+P` | Search files |
| `Ctrl(Cmd)+Space` | Completion |
| `F1`, `Ctrl(Cmd)+Shift+P` | Command list |

All shortcuts, and how each screen works, are in the [User Guide](https://uslearn.clerindev.com/ide/docs/).

</details>

<details>
<summary><b>Limitations of the web IDE</b></summary>

<br />

- Shader Graph (`.shadergraph`) files are not shown or analyzed, and ShaderLab blocks (`Properties`, render states) are highlighted but not type-checked.
- Completion, parameter hints and problems work in Workspaces; package files are read-only.
- With several keywords on at once, references *outside* the current file are an approximation. What the editor highlights in the current file is exact.

</details>

## VS Code extension

> [!NOTE]
> The extension is not released yet. This section describes its first release as planned in [`apps/vscode/docs/`](apps/vscode/docs/README.md) (Korean). 🚧 marks what is filled in when it ships: links, IDs, versions and screenshots.

Your shader is only right for the Unity version, the packages and the settings of your project. **Shader IntelliSense for Unity** reads all three from the project you open, and helps while you write: completion that adds the include for you, diagnostics for every variant, and the links between ShaderLab, HLSL and your materials.

🚧 *Screenshot: a shader with a hover, dimmed code and the context in the status bar.*

### Install

1. Install **Shader IntelliSense for Unity** from the VS Code Marketplace 🚧 *link*, or from Open VSX 🚧 *link* for VSCodium, Cursor and other VS Code builds. From a terminal: `code --install-extension clerin.shader-intellisense-for-unity` 🚧 *the ID is the working name*.
2. Open your Unity project's folder.
3. Open any `.shader`, `.hlsl`, `.cginc` or `.compute` file.

The extension finds the project's Unity version and the editor installed for it, and reads `Packages/packages-lock.json` to find the package files the project uses. Nothing is copied or bundled: it reads the files already on your machine. If it does not find the editor, set `unityShader.editorPath`. A folder that is not a Unity project, such as a folder of `.hlsl` files, opens in standalone mode: you pick a Unity version, and keywords come from presets as in the web IDE.

Requirements: VS Code 🚧 *minimum version*, and a supported Unity version (see *Supported Unity versions* below).

### Your project, your variants

The status bar shows the project (Unity and URP versions) and the context: host shader › pass · platform · quality level. Code that does not compile in that context is dimmed, and its hover says which keywords turn it on. Inside a dimmed block, completion and hover keep working with a setup in which it compiles.

- **Keywords view**: starts from your project's settings; check a keyword to preview it without touching the project.
- **Every variant on save**: errors that appear only in another variant are reported with their condition, "only with `_NORMALMAP`".
- **Variant Report**: how many variants each pass compiles, and which keyword groups make them.

### Complete as you type

Members (`light.`), types, semantics, `#pragma`, include paths, ShaderLab blocks and snippets.

- **Before the include**: functions from all of URP and Core are offered before you include them; picking one adds the header you would normally include (`Lighting.hlsl`, not the file that happens to declare it) in the right place.
- **Switched off by a keyword**: a symbol that is included but compiled out is marked "only with `_ADDITIONAL_LIGHTS`" instead.

🚧 *Animation: completing `GetMainLight` adds `#include "…/Lighting.hlsl"`.*

### Diagnostics and quick fixes

- **HLSL**: unknown types, constructors with the wrong number of components, calls no overload takes, swizzles the type does not have, vectors silently cut.
- **Unity habits**: `Vector3` → `float3`, `Mathf.Lerp` → `lerp`, `Time.time` → `_Time.y`, each with a quick fix.
- **ShaderLab and HLSL together**: a property without its `UnityPerMaterial` variable, `[Toggle(_KW)]` without its `shader_feature`, passes that break SRP Batcher compatibility.
- **Unity's own errors**: with the [Unity bridge](#unity-bridge-optional), Unity's compile errors appear in the same Problems list.

### Navigate, read and see

- **Navigation**: go to definition across packages, find references, rename, call hierarchy, outline, `Ctrl+T` for any symbol, and **Find Symbol** that also searches descriptions.
- **Richer hovers**: the signature, the comment, a description of key symbols, and the macro's expansion in the current setup. Inlay hints show the real type behind `real3` and the condition each `#endif` closes.
- **ShaderLab and materials**: hover a property for the HLSL variable it feeds, jump from `UsePass` and `Fallback` to the shader they name, see the materials that use a shader.
- **Unity Shader sidebar**: Context, Keywords, Rendering Environment, Include Hierarchy and Shader Library (the project's packages, read-only).
- **Editor tabs**: Include Graph (the web IDE's graph), Symbol Details, Variant Report, and Preprocessed Output, a read-only document of what the compiler gets.

🚧 *Screenshots: the sidebar and the Include Graph tab.*

### Unity bridge (optional)

Some things only the Unity editor knows: the global keywords set at runtime, the keywords of the material you selected, and the real compile errors. A small editor package sends them to the extension. In Unity, open **Package Manager → + → Add package from git URL** and enter:

```
https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge#vscode-vX.Y.Z
```

🚧 *`vscode-vX.Y.Z` becomes the released tag; an OpenUPM listing may follow.*

### Other editors

The language server is a program of its own and is also published on npm, so Neovim, Zed, Helix and other LSP editors can use it. 🚧 *Package name and configuration examples at release.*

<details>
<summary><b>Supported Unity versions</b></summary>

<br />

| Support | Unity | What you get |
|---|---|---|
| Tier 1 | The latest Unity 6 release and the latest LTS 🚧 *versions at release* | Everything: defines measured in that Unity version, the full rendering environment model |
| Tier 2 | Other Unity 6 versions, 2022.3 LTS | Definition, hover, completion and dimming; defines from the nearest measured version; settings the model does not know are left out |
| Not supported | Older versions | Runs, without accuracy guarantees |

With the Unity bridge, the extension takes the defines straight from your editor, whatever the tier.

</details>

<details>
<summary><b>Settings</b> 🚧 <i>draft names</i></summary>

<br />

| Setting | Default | What it does |
|---|---|---|
| `unityShader.editorPath` | found automatically | The Unity editor installation |
| `unityShader.platform` | `auto` | The graphics API and build target shaders are read for; `auto` is the one the Unity editor draws with |
| `unityShader.inactiveCode.opacity` | `0.5` | How much inactive code is dimmed |
| `unityShader.inactiveCode.background` | `false` | Mark inactive code with a background color instead of dimming it |
| `unityShader.diagnostics.variants` | `onSave` | Checking every variant: `off`, `onSave` or `background` |
| `unityShader.diagnostics.unresolved` | `warning` | Severity of names with no declaration |
| `unityShader.completion.autoInclude` | `true` | Offer symbols that are not included yet, and add the include |
| `unityShader.preview.scope` | `shader` | Keyword previews per shader file, or for the whole project |
| `unityShader.index.enabled` | `true` | The project index (packages and `Assets/`) |

</details>

<details>
<summary><b>Commands</b> 🚧 <i>draft names</i></summary>

<br />

| Command | What it does |
|---|---|
| Unity Shader: Find Symbol | Search every symbol, with descriptions |
| Unity Shader: Show Include Graph | Open the include graph for the current file |
| Unity Shader: Open Preprocessed Output | Show what the compiler gets for the current context |
| Unity Shader: Show Variant Report | Variants and keyword groups of the current shader |
| Unity Shader: Select Pass | Choose the host shader and pass a header is analyzed in |

</details>

<details>
<summary><b>Limitations of the extension</b></summary>

<br />

- Shader Graph: only the generated shader is analyzed, when you open it with **View Generated Shader** (Unity writes it to `Temp/`).
- HDRP files get definition, hover and completion, but no rendering environment model.
- There is no HLSL formatter.

</details>

## How it works

```mermaid
flowchart LR
  P["Unity packages<br/>(Packages/)"] --> G["Index generator<br/>(tools/)"]
  G --> W["🌐 Web IDE"]
  E["Analysis engine<br/>(libs/engine)"] --> G
  E --> K["Analysis worker<br/>(browser)"] --> W
  E --> S["Language server<br/>(libs/language-server)"]
  U["Your Unity project<br/>Assets/ + package cache"] --> S
  S --> V["🧩 VS Code"]
  S --> O["Neovim · Zed · Helix"]
  B["Unity bridge<br/>(optional)"] -.-> S
```

The engine is plain TypeScript with no browser or Node APIs: lexer → preprocessor (macro expansion, Unity pass rules, injected defines) → HLSL and ShaderLab parsers → binder and types → language services. The web IDE answers most questions from an index built ahead of time and runs the engine in a Web Worker for the rest; the extension runs the same engine in its language server, on your project's files.

## FAQ

<details>
<summary><b>Is this Unity's shader compiler?</b></summary>

<br />

No. It is a model of Unity's preprocessor and compiler front end: it reads code, and does not compile or render shaders. The preprocessing is checked against Unity's own output, and in the extension the Unity bridge adds Unity's real compile errors.

</details>

<details>
<summary><b>Does my code leave my machine?</b></summary>

<br />

No. Workspaces in the web IDE are saved in your browser (IndexedDB) and are not uploaded. The extension reads your project locally and sends nothing anywhere: there is no telemetry.

</details>

<details>
<summary><b>Which render pipelines and Unity versions?</b></summary>

<br />

URP and the Built-in render pipeline's includes. The web IDE shows the latest Unity release only. The extension follows your project's Unity version (see *Supported Unity versions* under [VS Code extension](#vs-code-extension)) and opens HDRP files for definition, hover and completion, without a rendering environment model.

</details>

<details>
<summary><b>A block is dimmed, but it compiles in my project.</b></summary>

<br />

In the web IDE, check the keywords and the rendering environment in **Analyzer**: they may differ from your project. If they match, or if the extension gets it wrong with your project's settings, please [open an issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml) with the file, the line and the keywords.

</details>

## Contributing

Bug reports, ideas, translations and code are welcome, in English or Korean.

- **Start with an issue**: a [bug report](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml) or a [feature request](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml), saying whether it is about the web IDE or the extension. Features wait for the `accepted` label before a pull request; typos and translations can go straight to a pull request.
- **Pull requests go to `main`**, the default branch. `production` is the published site and only changes on deploys.
- **AI tools are fine**: say so in the pull request, keep the change as small as the issue needs, and follow the conventions in [AGENTS.md](AGENTS.md).
- Questions and ideas: [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions). Security problems: [SECURITY.md](SECURITY.md).

Details are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Requirements: Node.js 22.18+ (or 24.12+) and pnpm 11. The repository is a pnpm workspace; run commands from its root.

```bash
pnpm install
pnpm dev        # the web IDE at http://localhost:4321/ (builds the shader index first if needed)
pnpm build      # static site in dist/
pnpm typecheck  # the engine on its own, then everything
pnpm test:core  # analyzer tests
pnpm verify     # all checks, about 3 minutes
```

🚧 *Commands to build, debug (`F5`) and package the extension.*

| Path | What it is |
|---|---|
| `libs/engine/` | The analysis engine (`@clerin/shader-engine`) |
| `libs/language-server/` | The language server: LSP adapter, scheduler and project context. Also published on npm |
| `libs/include-graph/` | The include graph, shared by the web IDE and the extension |
| `apps/site/` | The web IDE (`@clerin/shader-site`), Astro + Monaco Editor |
| `apps/vscode/` | The VS Code extension: client, webviews, TextMate grammar, test projects, and its development plan in `docs/` (Korean) |
| `unity-bridge/` | The Unity editor bridge (C#, a UPM package) |
| `tools/` | The shader index generator, the checks and the Unity oracle tools |
| `Packages/` | Unity shader sources for the web IDE |
| `release/index-v6/` | The shader index the site's deploy uses, made with `pnpm release:index` |

Releases: the web IDE is deployed from the `production` branch and tagged `vX.Y.Z`. The extension is released from `vscode-vX.Y.Z` tags on `main`, the same VSIX to the VS Code Marketplace and Open VSX.

The developer documentation is in Korean: start at [docs/README.md](docs/README.md) and [docs/architecture/OVERVIEW.md](docs/architecture/OVERVIEW.md).

## License and credits

- The code and documentation of this project are © 2026 Clerin, licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for what is not covered.
- Shader sources in [`Packages/`](Packages/) are © Unity Technologies, under the licenses in each package ([Unity Companion License](https://unity.com/legal/licenses/unity-companion-license) for URP and Core). They are included so the site can show and analyze them, and are not covered by the Apache License. The generated index (`release/index-v6/`, `apps/site/public/generated/`) is built from them and keeps their terms. The extension does not include them: it reads the copies in your own project.
- The web IDE is built with [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/) and [dagre](https://github.com/dagrejs/dagre), and hosted on Cloudflare Pages.
- Unity and Universal Render Pipeline are trademarks of Unity Technologies, and IntelliSense is a trademark of Microsoft. This project is not affiliated with or endorsed by either company.

<div align="center">

Made by Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01)) · If it helps you, a ⭐ helps others find it.

</div>
