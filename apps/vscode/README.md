![Shader IntelliSense for Unity: ShaderLab, HLSL and Cg in Visual Studio Code](images/banner.webp)

The convenience of [ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653), taken to the next generation. The shader preprocessing of [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html), pushed a step further. Both in one extension, free and open source.

**The real code of a shader only shows after preprocessing.** Shader IntelliSense for Unity resolves every `#include`, `#if` and macro the way Unity compiles them. Turn a keyword on, and the code it brings to life lights up. Hover a macro, and see what it really becomes. Open a whole pass preprocessed, beside its source and linked to it line by line.

It knows your project's Unity version, packages, URP assets and materials, so the difference of a single pass or a single keyword does not get past it. Its errors follow what Unity's own two compilers, FXC and DXC, accept.

![A short tour in Visual Studio Code: the include graph, shader code with its inactive lines dimmed, and the shader panel](https://github.com/user-attachments/assets/ca006807-5fb1-498b-bf7d-532f5ae7ce10)

[GitHub](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense) · [Web version](https://uslearn.clerindev.com/) · [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) · [Report a bug](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)

## Quick Start

### 1. Install the extension

**[Install via the Visual Studio Code Marketplace →](https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity)**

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

> **Tip**: the images below have the **Shader** panel on the right. Open the Secondary Side Bar (`Ctrl+Alt+B`) and choose its **Unity Shader** tab. Close it, and the panel is back on the left.

### Autocomplete

Intelligent suggestions for every function, macro and type of URP, Core and your own headers, even before you include them: picking one adds its `#include`. Also for members and swizzles, semantics, `#pragma` directives, ShaderLab commands, and property and keyword names in C# strings.

![Completion offers SampleSceneDepth and says that it adds DeclareDepthTexture.hlsl](images/completion.webp)

### Hover Preview

See the signature, documentation and origin of a name by hovering over it. For a macro, see what it really becomes in this pass.

![The hover of SAMPLE_TEXTURE2D shows its documentation and the SampleBias call it becomes, beside dimmed code and the shader panel](images/macro.webp)

### Keyword Preview

Turn a keyword on in the panel, at the end of its `#pragma` line or from the `#if` it opens. Dimmed code, hovers, suggestions and errors all follow. Keywords start as your URP assets, quality level and material have them, and a preview never changes the project.

![The state of each keyword at the end of its #pragma line, and the switch that turns on a skipped #if branch](images/keywords.webp)

### Preprocessed Output

Open a whole pass as the compiler reads it, with every `#include`, `#if` and macro resolved, beside its source and linked to it line by line. Compare two passes, or two sets of keywords.

![Crystal.shader on the left, its preprocessed ForwardLit pass on the right](images/preprocessed.webp)

### Variant Checks

Finds the errors you do not see on screen. On save, the keyword combinations of your materials and a sample of single keywords are checked, and an error that only one of them has is reported with it. The variant report lists what was checked, and how many variants each pass compiles.

![The variant report: with _ADDITIONAL_LIGHTS on, a function is not declared](images/variants.webp)

### Linting

See errors as you type, without waiting for Unity. An error follows what Unity's two compilers, FXC and DXC, refuse: code that one of them accepts is not called an error.

- **Names and types**: unknown names, calls that no overload takes, values that do not fit, silently cut vectors, writes to what is read-only
- **Declarations**: a name declared twice or used out of its scope, registers, modifiers and element types that do not go together
- **Stages**: `clip` in a vertex function, `SV_Target9`, a missing semantic, an index out of range in code that runs, and how geometry, hull and domain functions are declared
- **Unity**: properties that do not match their HLSL variable, or have none

Many come with a quick fix: misspelled names, unused variables, C# habits such as `Vector3` and `Mathf.Lerp`, GLSL and older Cg such as `mix`, `vec3` and `fixed4`, and a property's missing variable.

![Mathf.Lerp is C#, HLSL writes lerp: a problem with its quick fix](images/diagnostics.webp)

### Compute and Ray Tracing

`.compute`, `.raytrace` and `.urtshader` files are analyzed as whole programs, with the macros Unity gives them. Pick a kernel in the panel as you pick a pass: each is read with the macros of its own `#pragma kernel` line. `[numthreads]`, payloads, semantics and the functions a stage does not have are checked too.

### Formatting

**Format Document** and **Format Selection** tidy indentation, the spaces around operators, line ends and runs of empty lines. Alignment, braces and macros stay as you wrote them. A setting says how many empty lines in a row stay. The preprocessed output opens formatted too.

### Navigation

Go to definition, find references, rename and call hierarchy work through macros and into URP and Core. `UsePass`, `Fallback` and shader, property and keyword names in C# strings lead to their shader. Renaming a keyword also changes its materials and C# strings, after you have seen which. Renaming a texture also renames its sampler and its `_ST`, `_TexelSize` and `_HDR` variables.

### Include Graph

See why a header comes in, for one pass or the whole project.

![The include graph around RealtimeLights.hlsl](images/graph.webp)

### Symbol Explorer

Search names and descriptions over the project and its packages, with every definition, overload and reference.

![The symbol explorer shows the 13 definitions of GetMainLight](images/symbols.webp)

### Shader Templates

Start from 18 files that compile as they are: URP, the Built-in pipeline in Cg, ray tracing, compute and include files.

![New Shader: templates for the Built-in pipeline, ray tracing and compute](images/new-shader.webp)

### Dashboard

The state of your project, Unity's main shaders by topic, the graph, the symbols and the settings, in one tab. Open it, or one of its pages, from **Dashboard** at the top of the sidebar.

![The dashboard of a project](images/dashboard.webp)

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

Other tools take it as an MCP server: [how to set it up](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/apps/cli/plugin/README.md).

It needs Node.js 22 or later, and works without the VS Code extension. Whether a shader compiles is still for Unity to say.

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

[uslearn.clerindev.com](https://uslearn.clerindev.com/) shows the shader source of Unity 6000.7 (URP, Core and Built-in) with the same analysis: nothing to install, no sign-in. Read Unity's shaders there, try something in an editable workspace, or send someone a link to a line. **Web version** on the dashboard opens the page you are on, or the file of Unity's you are reading. The names of your own files are never put in the address.

![The web version: a hover in LitForwardPass.hlsl, beside the pass and rendering environment](images/web.webp)

## Commands and Settings

All commands are in the Command Palette (`Ctrl+Shift+P`) under **Unity Shader**. On macOS, use `Cmd` for `Ctrl`.

| Command | What it does |
|---|---|
| **Open Dashboard** | The state of the project, the graph, the symbols and the settings |
| **Preview Keyword...** (`Ctrl+K K`) | Turn a keyword on or off |
| **Reset Preview...** (`Ctrl+K Backspace`) | Back to what the project has |
| **Choose Host Pass...** | The shader and pass a file is analyzed in |
| **Open Preprocessed Output** | The pass after preprocessing, beside the source |

The settings you are most likely to change are on the dashboard's **Settings** page. The [README on GitHub](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/README.md#commands-and-settings) lists every command and setting.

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

## How it works

A header means nothing on its own, so the unit of analysis is **one pass, as Unity compiles it**: the pass is put together with the defines Unity injects, preprocessed, parsed, and its names and types are resolved. Then the code is checked against the rules for conversions, registers, semantics and shader stages.

It looks at the whole pass, not only the file on the screen: preprocessed, the forward pass of URP's Lit shader is about 72,000 tokens from 102 files. Where it cannot be sure, it stays silent instead of guessing.

- **A syntax tree, not text patterns.** `#include`, `#if` and macros are resolved first, so that `TEXTURE2D(_MainTex);` is the declaration it becomes. A parser written for Unity's HLSL then builds the tree of the pass, with the type of every expression.
- **It follows the compiler.** Macros are joined as FXC joins them, and overloads are ranked by the conversions of their arguments.
- **Edits are tried before they are made.** A rename is made in memory first, and the passes that read the name are analyzed again under the keywords that matter. If a name would mean something else, nothing changes.
- **Fast after each key.** Only what an edit can change is analyzed again: about 20 ms for that pass on a desktop PC. The project index and the variant checks run in a thread of their own.

The results are compared with recorded output of Unity's own preprocessor, and the errors with what FXC and DXC say in Unity about 10,000 small pieces of HLSL: none of those that compile is called an error. [More, with diagrams](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/README.md#how-it-works)

## Contributing

You don't need to write code to help. English and Korean are both fine.

| You want to… | Go to |
|---|---|
| Report something wrong | [Bug report](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose) |
| Suggest a feature | [Feature request](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml) |
| Ask a question or share an idea | [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) |
| Translate the symbol descriptions | [The translation issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/2): a few entries are enough |
| Send code | [CONTRIBUTING.md](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/CONTRIBUTING.md): pull requests go to `main`, and a feature waits for the `accepted` label on its issue |

AI tools are welcome: read what you submit, and say in the pull request that you used one. Report security problems as [SECURITY.md](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/SECURITY.md) says, not in an issue.

## Privacy

The extension reads your project on your machine and sends nothing anywhere. There is no telemetry.

## License

[Apache License 2.0](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/LICENSE). Unity's shader sources are not part of the extension: it reads the copies in your own project.

Unity and Universal Render Pipeline are trademarks of Unity Technologies, IntelliSense and Visual Studio Code of Microsoft, JetBrains and Rider of JetBrains s.r.o. This project is not affiliated with or endorsed by any of them, or by the author of ShaderlabVSCode.
