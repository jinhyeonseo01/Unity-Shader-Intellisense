# Shader IntelliSense for Unity

<img src="apps/vscode/images/banner.webp" alt="Shader IntelliSense for Unity: ShaderLab, HLSL and Cg in Visual Studio Code" width="100%" />

**English** · [한국어](docs/readme/README.ko.md) · [日本語](docs/readme/README.ja.md) · [简体中文](docs/readme/README.zh-CN.md)

The convenience of [ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653), taken to the next generation. The shader preprocessing of [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html), pushed a step further. Both in one extension, free and open source.

**The real code of a shader only shows after preprocessing.** Shader IntelliSense for Unity resolves every `#include`, `#if` and macro the way Unity compiles them. Turn a keyword on, and the code it brings to life lights up. Hover a macro, and see what it really becomes. Open a whole pass preprocessed, beside its source and linked to it line by line.

It knows your project's Unity version, packages, URP assets and materials, so the difference of a single pass or a single keyword does not get past it. Its errors follow what Unity's own two compilers, FXC and DXC, accept.

<img src="https://github.com/user-attachments/assets/ca006807-5fb1-498b-bf7d-532f5ae7ce10" alt="A short tour in Visual Studio Code: the include graph, shader code with its inactive lines dimmed, and the shader panel" width="100%" />

[Web version](https://uslearn.clerindev.com/) · [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) · [Report a bug](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)

## Quick Start

### 1. Install the extension

**[Install via the Visual Studio Code Marketplace →](https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity)**

From a terminal: `code --install-extension clerin.shader-intellisense-for-unity`.

VSCodium, Cursor and other builds have it from [Open VSX](https://open-vsx.org/extension/clerin/shader-intellisense-for-unity): search for it in their Extensions view. To install a file instead, download the `.vsix` of the [latest release](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/releases/latest) and run **Extensions: Install from VSIX...** from the Command Palette (`Ctrl+Shift+P`).

### 2. Open your Unity project

In VS Code, choose **File > Open Folder** and pick the folder with `Assets/` and `Packages/`. There is nothing to set up: when the status bar says **Shader index ready**, open a shader and start.

### 3. Install the Unity package (optional)

It connects the running Unity editor: shaders open in VS Code with a double-click, and the selected material and the errors of Unity's compiler are shown in VS Code. Everything else works without it.

1. In Unity, open **Window > Package Manager** and choose **+ > Install package from git URL**.
2. Paste this URL and install:

   ```text
   https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge
   ```

## Requirements

- VS Code 1.106 or later
- Unity 6000.7 or later, also for the Unity package. Older projects open too, but are analyzed as Unity 6000.7

## Features

> [!TIP]
> The images below have the **Shader** panel on the right. Open the Secondary Side Bar (`Ctrl+Alt+B`) and choose its **Unity Shader** tab. Close it, and the panel is back on the left.

### Autocomplete

Intelligent suggestions for every function, macro and type of URP, Core and your own headers, even before you include them: picking one adds its `#include`. Also for members and swizzles, semantics, `#pragma` directives, ShaderLab commands, and property and keyword names in C# strings.

<img src="apps/vscode/images/completion.webp" alt="Completion offers SampleSceneDepth and says that it adds DeclareDepthTexture.hlsl" width="100%" />

### Hover Preview

See the signature, documentation and origin of a name by hovering over it. For a macro, see what it really becomes in this pass.

<img src="apps/vscode/images/macro.webp" alt="The hover of SAMPLE_TEXTURE2D shows its documentation and the SampleBias call it becomes, beside dimmed code and the shader panel" width="100%" />

### Keyword Preview

Turn a keyword on in the panel, at the end of its `#pragma` line or from the `#if` it opens. Dimmed code, hovers, suggestions and errors all follow. Keywords start as your URP assets, quality level and material have them, and a preview never changes the project.

<img src="apps/vscode/images/keywords.webp" alt="The state of each keyword at the end of its #pragma line, and the switch that turns on a skipped #if branch" width="100%" />

### Preprocessed Output

Open a whole pass as the compiler reads it, with every `#include`, `#if` and macro resolved, beside its source and linked to it line by line. Compare two passes, or two sets of keywords.

<img src="apps/vscode/images/preprocessed.webp" alt="Crystal.shader on the left, its preprocessed ForwardLit pass on the right" width="100%" />

### Variant Checks

Finds the errors you do not see on screen. On save, the keyword combinations of your materials and a sample of single keywords are checked, and an error that only one of them has is reported with it. The variant report lists what was checked, and how many variants each pass compiles.

<img src="apps/vscode/images/variants.webp" alt="The variant report: with _ADDITIONAL_LIGHTS on, a function is not declared" width="100%" />

### Linting

See errors as you type, without waiting for Unity. An error follows what Unity's two compilers, FXC and DXC, refuse: code that one of them accepts is not called an error.

- **Names and types**: unknown names, calls that no overload takes, values that do not fit, silently cut vectors, writes to what is read-only
- **Declarations**: a name declared twice or used out of its scope, registers, modifiers and element types that do not go together
- **Stages**: `clip` in a vertex function, `SV_Target9`, a missing semantic, an index out of range in code that runs, and how geometry, hull and domain functions are declared
- **Unity**: properties that do not match their HLSL variable, or have none

Many come with a quick fix: misspelled names, unused variables, C# habits such as `Vector3` and `Mathf.Lerp`, GLSL and older Cg such as `mix`, `vec3` and `fixed4`, and a property's missing variable.

<img src="apps/vscode/images/diagnostics.webp" alt="Mathf.Lerp is C#, HLSL writes lerp: a problem with its quick fix" width="100%" />

### Compute and Ray Tracing

`.compute`, `.raytrace` and `.urtshader` files are analyzed as whole programs, with the macros Unity gives them. Pick a kernel in the panel as you pick a pass: each is read with the macros of its own `#pragma kernel` line. `[numthreads]`, payloads, semantics and the functions a stage does not have are checked too.

### Formatting

**Format Document** and **Format Selection** tidy indentation, the spaces around operators, line ends and runs of empty lines. Alignment, braces and macros stay as you wrote them. A setting says how many empty lines in a row stay. The preprocessed output opens formatted too.

### Navigation

Go to definition, find references, rename and call hierarchy work through macros and into URP and Core. `UsePass`, `Fallback` and shader, property and keyword names in C# strings lead to their shader. Renaming a keyword also changes its materials and C# strings, after you have seen which. Renaming a texture also renames its sampler and its `_ST`, `_TexelSize` and `_HDR` variables.

### Include Graph

See why a header comes in, for one pass or the whole project.

<img src="apps/vscode/images/graph.webp" alt="The include graph around RealtimeLights.hlsl" width="100%" />

### Symbol Explorer

Search names and descriptions over the project and its packages, with every definition, overload and reference.

<img src="apps/vscode/images/symbols.webp" alt="The symbol explorer shows the 13 definitions of GetMainLight" width="100%" />

### Shader Templates

Start from 18 files that compile as they are: URP, the Built-in pipeline in Cg, ray tracing, compute and include files.

<img src="apps/vscode/images/new-shader.webp" alt="New Shader: templates for the Built-in pipeline, ray tracing and compute" width="100%" />

### Dashboard

The state of your project, Unity's main shaders by topic, the graph, the symbols and the settings, in one tab. Open it, or one of its pages, from **Dashboard** at the top of the sidebar.

<img src="apps/vscode/images/dashboard.webp" alt="The dashboard of a project" width="100%" />

### Unity Connection

Everything above works without Unity running. An optional, editor-only package adds what only the running editor knows: the material you selected, settings you have not saved, and the errors of Unity's own shader compiler. [Quick Start](#quick-start) says how to install it.

### AI Tools

Let Claude Code, Codex, Cursor and other AI tools ask the same analysis while they write shaders. They get the answer for your project, not one from memory:

- the signature and the `#include` of a name in the URP version you have
- the problems of every pass and kernel, also those of other keywords
- the uses of a property or a keyword in shaders, C# and materials
- a template to start from, and what Unity's compiler says while Unity is open with the package

In Claude Code:

```text
/plugin marketplace add https://uslearn.clerindev.com/plugin/marketplace.json
/plugin install shader-intellisense@clerin
```

It then also checks a shader after each edit, and all changed ones before the work ends.

Other tools take it as an MCP server: [how to set it up](apps/cli/plugin/README.md).

It needs Node.js 22 or later, and works without the VS Code extension. Whether a shader compiles is still for Unity to say.

## How It Compares

| | This extension | [Omni Shader Tools](https://marketplace.visualstudio.com/items?itemName=amlovey.amlovey-omnishader-vsc) | [Unity Shader](https://marketplace.visualstudio.com/items?itemName=ashiqi.UnityShader) | [ShaderLabFormatter](https://marketplace.visualstudio.com/items?itemName=LiteFeel.shaderlabformatter) | [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) |
|---|:---:|:---:|:---:|:---:|:---:|
| Completion and hover | ✅ | ✅ (full completion: paid) | ✅ | — | ✅ |
| Go to definition | ✅ | Paid | ✅ | — | ✅ |
| Find references | ✅ | Paid | ✅ | — | ✅ |
| Rename | ✅ | Paid | ✅ | — | ✅ |
| Errors and warnings | ✅ | Paid | Unused names, variant count | — | ✅ |
| Formatting | ✅ | Paid | ✅ | ✅ | ✅ |
| Dimmed inactive `#if` branches | ✅ | Paid | — | — | ✅ |
| Turning keywords on and off | ✅ | Paid (in comments) | — | — | ✅ |
| **Keywords read from your project's URP settings and materials** | ✅ | — | — | — | — |
| **Preprocessed output of a whole pass** | ✅ | — | — | — | — |
| **Errors that only another keyword combination has** | ✅ | — | — | — | — |
| **Ray tracing shaders (`.raytrace`, `.urtshader`)** | ✅ | — | — | — | — |
| **Errors by shader stage, such as `clip` in a vertex function** | ✅ | — | — | — | — |
| **Errors compared with Unity's FXC and DXC compilers** | ✅ | — | — | — | — |
| **Quick fixes for names of GLSL, Cg and C#** | ✅ | — | — | — | — |
| **Include graph of the project** | ✅ | — | — | — | — |
| Shader, property and keyword names in C# strings | ✅ | — | — | — | Partly |
| Compute shaders (`.compute`) | ✅ | ✅ | Completion, highlighting | — | ✅ |
| Mobile performance hints | — | — | ✅ | — | — |
| Step-through shader debugging | — | — | — | — | ✅ (Windows) |
| Price | Free, open source | Free, paid for more | Free, open source | Free, open source | Paid, free for non-commercial use |

From what each tool says in its own documentation, read on December 29 and 31, 2026. **Paid**: only in its paid version. `—`: its documentation does not mention it. If something is wrong or has changed, please [open an issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues).

## If you come from ShaderlabVSCode or Rider

| What you know | What it is here |
|---|---|
| Completion and hover for ShaderLab and HLSL | They come from an analysis of the pass: overloads are chosen by argument types, members by the real type, names from the packages your project really uses |
| Go to definition | Also through macros, and from `UsePass`, `Fallback` and the names in C# strings |
| Choosing the shader a header is read in | Any pass of any shader can be the context of a `.hlsl` file, even one that does not include it yet |
| Turning keywords on | They start from your project's URP settings and materials. Previews never touch the project, and can be saved, shared and reset |
| Inactive code is greyed out | Each skipped branch says which keywords turn it on, and hover, completion and go to definition keep working inside it |
| Preprocessed code | A macro's expansion in its hover, and the output of the whole pass, linked line by line with the source |
| Errors in the editor | They go on to types, registers, semantics and what each shader stage allows, and follow what Unity's own compilers accept |
| (not there) | Errors that only another keyword combination has are reported with that combination |

## Web Version

**[uslearn.clerindev.com](https://uslearn.clerindev.com/)** runs the same engine in the browser, on the shader source of Unity 6000.7 (URP and Core 17.7.0, Built-in CGIncludes). Nothing to install and no sign-in. Use it to read and learn Unity's shaders, to try something in an editable workspace, or to send someone a line of code.

<img src="apps/vscode/images/web.webp" alt="The web version: a hover in LitForwardPass.hlsl, beside the pass and rendering environment" width="100%" />

| | 🧩 VS Code extension | 🌐 Web version |
|---|---|---|
| **Use it to** | Write shaders in your own project | Read and learn Unity's shader source |
| **Unity version** | The one of your project, 6000.7 or later | The latest: Unity 6000.7.1f1 |
| **Keywords** | Read from your project, with previews on top | You pick them: material presets, rendering environment |
| **Your files** | Stay on your disk | Workspaces in your browser, as a ZIP if you like |
| **Only here** | Variant checks, preprocessed output, materials, C# strings, Unity connection | Links and embeds of a place in the code, works on phones |

The two are connected: **Web version** on the extension's dashboard opens the page you are on (the graph, the symbols, or the file of Unity's you are reading) on the site. The names of your own files are never put in the address.

<details>
<summary><b>Shader sources in the web version</b></summary>

<br />

The site shows one Unity version at a time, taken unmodified from the editor's built-in packages. When a new Unity version ships, the sources and the index are replaced rather than kept side by side.

| Package | Version | Path in the IDE |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes (legacy `.cginc`) | Unity 6000.7.1f1 | `<BUILTIN>/…` |

</details>

## Commands and Settings

All commands are in the Command Palette (`Ctrl+Shift+P`) under **Unity Shader**. On macOS, use `Cmd` for `Ctrl`.

| Command | What it does |
|---|---|
| **Open Dashboard** | The state of the project, the graph, the symbols and the settings |
| **Preview Keyword...** (`Ctrl+K K`) | Turn a keyword on or off |
| **Reset Preview...** (`Ctrl+K Backspace`) | Back to what the project has |
| **Choose Host Pass...** | The shader and pass a file is analyzed in |
| **Open Preprocessed Output** | The pass after preprocessing, beside the source |

<details>
<summary><b>All commands</b></summary>

<br />

| Command | What it does |
|---|---|
| **Open Dashboard** | The state of the project, the graph, the symbols and the settings |
| **Dashboard Settings** | The settings page of the dashboard |
| **New Shader...** | A new file from a template |
| **Choose Host Pass...** | The shader and pass a file is analyzed in |
| **Preview Keyword...** (`Ctrl+K K`) | Turn a keyword on or off |
| **Preview Platform...**, **Preview Quality Level...**, **Choose Material...** | See the shader under them |
| **Reset Preview...** (`Ctrl+K Backspace`) | Back to what the project has |
| **Save Keywords as Preset...**, **Export Saved Keywords...**, **Import Saved Keywords...** | Keep a preview, or hand it to someone |
| **Open Preprocessed Output** | The pass after preprocessing, beside the source |
| **Go to This Line in Preprocessed Output** | The same, at the line of the cursor |
| **Compare Preprocessed Output with Unity** | The same pass as Unity preprocesses it, side by side. Needs the Unity package |
| **Show Variant Report** | The combinations that were checked, and the number of variants. With the Unity package, Unity compiles a combination when you ask for it |
| **Show Include Graph**, **Open Symbol Explorer**, **Find Symbol** | Explore the project and its packages |
| **Find Shader File** | Open a shader file of the project, its packages or the editor by its name or path |
| **Open the Last Symbol Search Again** | **Find Symbol** with the last search |
| **Toggle Errors and Warnings** | Hide this extension's problems in this window, or show them again |
| **Toggle Dimming of Inactive Code** | Dim code that does not compile, or do not |
| **Choose Unity Version for Shader Folder** | The Unity version for a folder outside a Unity project |
| **Connect Unity** | The URL of the optional Unity package, and how to install it |
| **Retry Indexing** | Index the project again after it failed |
| **Show Analysis State** | How the open file was analyzed, to attach to a bug report |
| **Format Document**, **Format Selection** | The editor's own commands, also on right-click |

</details>

The settings you are most likely to change are on the dashboard's **Settings** page.

<details>
<summary><b>All settings</b></summary>

<br />

| Setting | What it does | Default |
|---|---|---|
| `unityShader.editorPath` | The Unity editor's install folder | found automatically |
| `unityShader.platform` | The graphics API and build target shaders are read for | `auto` |
| `unityShader.completion.autoInclude` | Offer names that are not included yet, and add the include | `true` |
| `unityShader.diagnostics.enabled` | Show this extension's errors and warnings. The shader panel has a switch that hides them for a while | `true` |
| `unityShader.diagnostics.variants` | Check other keyword combinations: `onSave`, `background` or `off` | `onSave` |
| `unityShader.diagnostics.unresolved` | How to report names without a declaration | `warning` |
| `unityShader.inactiveCode.enabled` | Dim inactive code | `true` |
| `unityShader.inactiveCode.opacity` | How visible inactive code stays | `0.5` |
| `unityShader.inactiveCode.background` | Mark inactive code with a background color instead | `false` |
| `unityShader.shaderPanel.secondarySideBar` | The shader panel in the Secondary Side Bar while its tab is shown there | `true` |
| `unityShader.inlayHints.keywords` | The keyword that is on, at the end of its `#pragma` line | `true` |
| `unityShader.inlayHints.inactiveBranches` | The keywords that turn a skipped branch on | `project` |
| `unityShader.inlayHints.endif` | The condition a distant `#endif` closes | `true` |
| `unityShader.inlayHints.macroTypes` | The type a macro such as `real3` stands for | `false` |
| `unityShader.format.enabled` | Format shader files with **Format Document** and **Format Selection** | `true` |
| `unityShader.format.generatedCode` | Show the preprocessed output and the code of Shader Graphs formatted | `true` |
| `unityShader.format.maxEmptyLines` | How many empty lines in a row formatting keeps, from 0 to 2 | `1` |
| `unityShader.csharp.enabled` | Shader, keyword and property names in C# strings | `true` |
| `unityShader.unifiedRayTracingBackend` | How `.urtshader` files are read: `compute` or `hardware` | `compute` |
| `unityShader.standalone.unityVersion` | The Unity version for folders and files outside a Unity project | `auto` |
| `unityShader.onlyUnityFiles` | Leave `.hlsl` files that are not Unity's to other extensions, to use this one beside another for HLSL | `false` |
| `unityShader.index.enabled` | Index the project in the background | `true` |
| `unityShader.analysis.cacheLimit` | Memory for kept analyses, in MiB for each project | `768` |

</details>

## Troubleshooting

If something does not look right, there are a few things you can check:

- Open the dashboard. Its **Home** page lists what is missing in the project (the editor, the packages, the render pipeline, the index), with a way to fix it.
- If the Unity editor is not found, set `unityShader.editorPath` to its install folder.
- If the names of URP or Core are unknown, open the project in Unity once, so that its packages are in `Library/PackageCache`.
- If the names in a `.hlsl` file are unknown, the file may not be read in the pass you expect. Choose one with **Unity Shader: Choose Host Pass...**.
- If a block is dimmed but compiles in your project, look at the pass and the keywords in the **Shader** panel, and reset the preview.
- If hovers or suggestions appear twice, another shader extension answers too. Disable it for the workspace.
- Still wrong? The dashboard's **Settings** page opens the log and the analysis state. Please [open an issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml) with the file, the line and the keywords.

## Limitations

- Shader Graph: the code Unity makes of a graph is shown while the project is open in Unity with the Unity package. Without it a graph shows its properties, keywords and functions.
- HDRP files get definition, hover and completion, but no rendering environment.
- Surface shaders are not expanded.
- Not every error of Unity's compilers is found: two resources in one register, or the limits of a whole program, are not. Unity has the last word.
- The formatter changes whitespace only: it does not move braces, break long lines or align code.
- Problems are written in English, Korean and Simplified Chinese; with another display language, in English. The rest of the extension is in 10 languages.
- In the web version, package files are read-only, and references outside the current file are an approximation when several keywords are on.

## FAQ

<details>
<summary><b>Is this Unity's shader compiler?</b></summary>

<br />

No. It is a model of Unity's preprocessor and compiler front end: it reads code, and does not compile or render shaders. With the Unity connection, the errors of the real compiler are listed next to its own.

</details>

<details>
<summary><b>Does my code leave my machine?</b></summary>

<br />

No. The extension reads your project locally and sends nothing anywhere: there is no telemetry. Workspaces of the web version are saved in your browser and are not uploaded.

</details>

<details>
<summary><b>Does it only work with URP?</b></summary>

<br />

No. The Built-in pipeline's Cg shaders, compute shaders, ray tracing shaders and your own HLSL are analyzed the same way. URP gets one thing more: a rendering environment that reads the settings of your URP assets.

</details>

## How it works

A header such as `Lighting.hlsl` means nothing on its own: what it contains depends on the pass that includes it, the keywords and the platform. So the unit of analysis is not a file but **one pass, as Unity compiles it**.

### From source to answers

```mermaid
flowchart TB
  subgraph IN["What decides the code"]
    direction TB
    SRC["Shader and headers"]
    KEY["Keywords<br/>URP assets, quality level,<br/>material, your preview"]
    ENV["Unity version, platform,<br/>shader target"]
  end
  IN --> UNIT["① Build the pass<br/>HLSLINCLUDE + program + Unity's defines"]
  UNIT --> PRE["② Preprocess<br/>include, if, macros"]
  PRE --> PARSE["③ Parse<br/>also code you are still typing"]
  PARSE --> BIND["④ Resolve names and types<br/>scopes, overloads, members"]
  BIND --> A["Hover, completion,<br/>navigation"]
  BIND --> RULES["⑤ Check the rules<br/>conversions, registers,<br/>shader stages"]
  RULES --> B["Errors and<br/>quick fixes"]
  PRE --> C["Dimmed code,<br/>preprocessed output"]
```

1. **Build the pass.** ShaderLab is parsed to find the pass, and the defines Unity would inject are added.
2. **Preprocess.** Every token remembers the file, the position and the macro it came from. That is how the preprocessed output is linked to its source line by line, and how navigation works through macros.
3. **Parse.** The parser tolerates errors, so an unfinished line does not break the rest of the file.
4. **Resolve names and types.** Names follow the scopes of HLSL, and overloads are chosen by argument types, not by matching text.
5. **Check the rules.** Code whose names and types are all known can still fail to compile. The rules for conversions, declarations, registers, semantics and shader stages come from what Unity's compilers accept.

A header is read inside a pass that includes it. Choose another one with **Choose Host Pass...**.

### How deep it looks

Preprocessed, the forward pass of URP's Lit shader is about 72,000 tokens from 102 files. All of them are parsed, and their names and types resolved, not only the file on the screen.

| Layer | What the analysis knows | What it can tell you |
|---|---|---|
| **Preprocessing** | Every `#include`, `#if` and macro, under this pass, platform and set of keywords | Which lines compile, and what a macro becomes |
| **Syntax** | The HLSL both of Unity's compilers read, with inheritance, methods and namespaces | A missing `;`, also while the next line is unfinished |
| **Names and types** | Scopes, overloads, members and the type of each expression | The overload a call takes, a value that does not fit, a write to a read-only buffer |
| **Stages** | The functions Unity compiles for a stage, and the code they reach | `clip` in a vertex function, a semantic the stage does not have |
| **Flow** | Code that is sure to run, constants, and values that reach an output | An index out of range, recursion, a position that is not written in full |
| **Variants** | The same pass under other keywords | An error that only `_ADDITIONAL_LIGHTS` has |

Where it cannot be sure, it stays silent instead of guessing: a type it does not know, a condition it cannot decide or a missing include is no reason for an error on the code that uses it.

### What makes it precise

It does not match text patterns. It builds the syntax tree of the whole pass, with the type of every expression, and answers from that.

| Technique | What it does |
|---|---|
| **A syntax tree after macro expansion** | Unity's shaders declare through macros. As written, `TEXTURE2D(_MainTex);` and `CBUFFER_START(UnityPerMaterial)` do not say what they declare. So `#include`, `#if` and macros are resolved first, and a parser written for Unity's HLSL builds the tree from what the compiler gets |
| **A preprocessor that follows FXC** | FXC, Unity's default compiler for Direct3D, expands the operands of `##` before it joins them, unlike standard C. This preprocessor does the same, so names that URP puts together from macros are the names Unity gets |
| **Overloads by conversion cost** | Every argument of a call is ranked from an exact match to a cut vector, and the best overload wins, as in a compiler. Go to definition leads to that one, not to every function of the name |
| **Edits tried before they are made** | A rename is made in memory first. The passes that read the name are analyzed again, under the keywords that matter to it, and every name is compared. If one would mean something else, nothing changes. Formatting is compared token by token in the same way |
| **Incremental analysis** | After an edit, preprocessing goes on from an `#include` before it, and declarations that did not change are not parsed again. The forward pass of Lit takes about 20 ms after an edit, and 300 ms the first time, on a desktop PC |
| **An engine without native code** | Plain TypeScript with no dependencies. There is no compiler or SDK to install, and the project index and the variant checks run in a thread of their own while you type |

### One engine, three products

```mermaid
flowchart LR
  P["Your Unity project"] --> E
  S["Unity's shader source"] --> E
  E["⚙️ <b>Shared analysis engine</b><br/>libs/engine"]
  E --> SV["Language server<br/>project index,<br/>variant checks"]
  E --> WR["Index generator,<br/>Web Worker"]
  U["Unity editor<br/>(optional package)"] -.-> SV
  SV --> X["🧩 VS Code extension"]
  SV --> A["🤖 AI tools<br/>Claude Code, MCP"]
  WR --> W["🌐 Web version"]
```

All three run the same engine (`libs/engine`), so the same code under the same settings follows the same rules everywhere. The extension and the AI tools also share the code of the language server; the AI tools use it without an editor. The web version reads an index made ahead of time, and a Web Worker analyzes other keywords and your own files in the browser.

### Checked against Unity

The values of the defines come from measurements in Unity, and the results are compared with recorded output of Unity's own preprocessor:

- **Active and inactive lines**: they agree in all of more than 500 recorded cases of URP's Lit shader, over platforms, URP settings and keywords.
- **Expanded code**: it agrees in all of about 50 recorded cases of Lit, Simple Lit, Complex Lit, Unlit and Terrain Lit, apart from whitespace and directives.
- **Errors**: about 10,000 small pieces of HLSL were compiled in Unity 6000.7.1f1 with FXC and DXC, those for ray tracing with DXC alone. None of the 3,900 that compile is called an error, and of the 6,100 that are refused, all but about 80 are reported. The tests list those 80 with the reason.
- **Unity's own shaders**: no pass or compute shader of URP and Core gets an error, in more than 2,000 analyses that turn on their keywords one by one.

This covers the recorded cases, which the rules were written from, not every shader. If you find a difference, please [report it](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose).

## Contributing

You don't need to write code to help. English and Korean are both fine.

| You want to… | Go to |
|---|---|
| Report something wrong | [Bug report](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose) |
| Suggest a feature | [Feature request](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml) |
| Ask a question or share an idea | [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) |
| Translate the symbol descriptions | [The translation issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/2): a few entries are enough |
| Send code | [CONTRIBUTING.md](CONTRIBUTING.md): pull requests go to `main`, and a feature waits for the `accepted` label on its issue |

AI tools are welcome: read what you submit, and say in the pull request that you used one. Report security problems as [SECURITY.md](SECURITY.md) says, not in an issue.

## Development

Requirements: Node.js 22.18+ (or 24.12+) and pnpm 11.

```bash
pnpm install
pnpm verify:vscode  # build, test and pack the extension into apps/vscode/out/
pnpm dev            # the web version at http://localhost:4321/ (builds the shader index first if needed)
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the checks, [AGENTS.md](AGENTS.md) the repository layout and the rules for code. The developer documentation is in Korean: start at [docs/README.md](docs/README.md).

## License and credits

- The code and documentation of this project are © 2026 Clerin, licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for what is not covered.
- Shader sources in [`Packages/`](Packages/) are © Unity Technologies, under the licenses in each package ([Unity Companion License](https://unity.com/legal/licenses/unity-companion-license) for URP and Core). They are included so the site can show and analyze them, and are not covered by the Apache License. The generated index (`release/index-v6/`, `apps/site/public/generated/`) is built from them and keeps their terms. The extension does not include them: it reads the copies in your own project.
- The web version is built with [Astro](https://astro.build/), [Monaco Editor](https://microsoft.github.io/monaco-editor/) and [dagre](https://github.com/dagrejs/dagre), and hosted on Cloudflare Pages.
- Unity and Universal Render Pipeline are trademarks of Unity Technologies, IntelliSense and Visual Studio Code of Microsoft, JetBrains and Rider of JetBrains s.r.o. This project is not affiliated with or endorsed by any of them, or by the author of ShaderlabVSCode.

<div align="center">

Made by Clerin ([jinhyeonseo01](https://github.com/jinhyeonseo01)) · If it helps you, a ⭐ helps others find it.

</div>
