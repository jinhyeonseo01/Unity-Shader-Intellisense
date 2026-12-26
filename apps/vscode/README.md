![Shader IntelliSense for Unity: ShaderLab, HLSL and Cg in Visual Studio Code](images/banner.webp)

The convenience of [ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653), taken to the next generation. The shader preprocessing of [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html), pushed a step further. Both in one extension, free and open source.

**The real code of a shader only shows after preprocessing.** Shader IntelliSense for Unity resolves every `#include`, `#if` and macro the way Unity compiles them. Turn a keyword on, and the code it brings to life lights up. Hover a macro, and see what it really becomes. Open a whole pass preprocessed, beside its source and linked to it line by line.

It knows your project's Unity version, packages, URP assets and materials, so the difference of a single pass or a single keyword does not get past it.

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

Highlights errors and potential bugs: unknown names, calls that no overload takes, silently cut vectors, properties that do not match their HLSL variable. Misspelled names, unused variables and C# habits such as `Vector3` and `Mathf.Lerp` come with a quick fix.

![Mathf.Lerp is C#, HLSL writes lerp: a problem with its quick fix](images/diagnostics.webp)

### Navigation

Go to definition, find references, rename and call hierarchy work through macros and into URP and Core. `UsePass`, `Fallback` and shader, property and keyword names in C# strings lead to their shader. Renaming a keyword also changes its materials and C# strings, after you have seen which.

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

## If you come from ShaderlabVSCode or Rider

| What you know | What it is here |
|---|---|
| Completion and hover for ShaderLab and HLSL | They come from an analysis of the pass: overloads are chosen by argument types, members by the real type, names from the packages your project really uses |
| Go to definition | Also through macros, and from `UsePass`, `Fallback` and the names in C# strings |
| Choosing the shader a header is read in | Any pass of any shader can be the context of a `.hlsl` file, even one that does not include it yet |
| Turning keywords on | They start from your project's URP settings and materials. Previews never touch the project, and can be saved, shared and reset |
| Inactive code is greyed out | Each skipped branch says which keywords turn it on, and hover, completion and go to definition keep working inside it |
| Preprocessed code | A macro's expansion in its hover, and the output of the whole pass, linked line by line with the source |
| (not there) | Errors that only another keyword combination has are reported with that combination |

## Web Version

[uslearn.clerindev.com](https://uslearn.clerindev.com/) shows the shader source of Unity 6000.7 (URP, Core and Built-in) with the same analysis: nothing to install, no sign-in. Read Unity's shaders there, try something in an editable workspace, or send someone a link to a line. **Web version** on the dashboard opens the page you are on, or the file of Unity's you are reading. The names of your own files are never put in the address.

![The web version: a hover in LitForwardPass.hlsl, beside the pass and rendering environment](images/web.webp)

## Extension Commands

All commands are in the Command Palette under **Unity Shader**. On macOS, use `Cmd` for `Ctrl`.

### `Open Dashboard`

The state of the project, the graph, the symbols and the settings.

### `New Shader...`

A new file from a template.

### `Choose Host Pass...`

The shader and pass a file is analyzed in.

### `Preview Keyword...` (`Ctrl+K K`)

Turn a keyword on or off.

### `Preview Platform...`, `Preview Quality Level...`, `Choose Material...`

See the shader under them.

### `Reset Preview...` (`Ctrl+K Backspace`)

Back to what the project has.

### `Save Keywords as Preset...`, `Export Saved Keywords...`, `Import Saved Keywords...`

Keep a preview, or hand it to someone.

### `Open Preprocessed Output`

The pass after preprocessing, beside the source.

### `Format Document`, `Format Selection`

The editor's own commands, also on right-click: indentation, spaces around operators, line ends and runs of empty lines. Alignment, braces and macros stay as you wrote them.

### `Compare Preprocessed Output with Unity`

The same pass as Unity preprocesses it, side by side. Needs the Unity package.

### `Show Variant Report`

The combinations that were checked, and the number of variants. With the Unity package, Unity compiles a combination when you ask for it.

### `Show Include Graph`, `Open Symbol Explorer`, `Find Symbol`

Explore the project and its packages.

### `Toggle Dimming of Inactive Code`

Dim code that does not compile, or do not.

### `Connect Unity`

The URL of the optional Unity package, and how to install it.

## Extension Settings

The dashboard's **Settings** page has the important ones.

### `unityShader.editorPath`

The Unity editor's install folder. **Default: found automatically**

### `unityShader.platform`

The graphics API and build target shaders are read for. **Default: `auto`**

### `unityShader.preview.scope`

Preview an environment in one shader, or in the whole project. **Default: `shader`**

### `unityShader.completion.autoInclude`

Offer names that are not included yet, and add the include. **Default: `true`**

### `unityShader.diagnostics.enabled`

Show this extension's errors and warnings. The shader panel has a switch that hides them for a while. **Default: `true`**

### `unityShader.diagnostics.variants`

Check other keyword combinations: `onSave`, `background` or `off`. **Default: `onSave`**

### `unityShader.diagnostics.unresolved`

How to report names without a declaration. **Default: `warning`**

### `unityShader.inactiveCode.enabled`

Dim inactive code. **Default: `true`**

### `unityShader.inactiveCode.opacity`

How visible inactive code stays. **Default: `0.5`**

### `unityShader.inactiveCode.background`

Mark inactive code with a background color instead. **Default: `false`**

### `unityShader.shaderPanel.secondarySideBar`

The shader panel in the Secondary Side Bar while its tab is shown there. **Default: `true`**

### `unityShader.inlayHints.keywords`

The keyword that is on, at the end of its `#pragma` line. **Default: `true`**

### `unityShader.inlayHints.inactiveBranches`

The keywords that turn a skipped branch on. **Default: `project`**

### `unityShader.inlayHints.endif`

The condition a distant `#endif` closes. **Default: `true`**

### `unityShader.inlayHints.macroTypes`

The type a macro such as `real3` stands for. **Default: `false`**

### `unityShader.format.enabled`

Format shader files with **Format Document** and **Format Selection**. **Default: `true`**

### `unityShader.format.generatedCode`

Show the preprocessed output and the code of Shader Graphs formatted. **Default: `true`**

### `unityShader.csharp.enabled`

Shader, keyword and property names in C# strings. **Default: `true`**

### `unityShader.unifiedRayTracingBackend`

How `.urtshader` files are read: `compute` or `hardware`. **Default: `compute`**

### `unityShader.standalone.unityVersion`

The Unity version for folders that are not a Unity project. **Default: `auto`**

### `unityShader.index.enabled`

Index the project in the background. **Default: `true`**

### `unityShader.analysis.cacheLimit`

Memory for kept analyses, in MiB for each project. **Default: `768`**

## Troubleshooting

If something does not look right, there are a few things you can check:

- Open the dashboard. Its **Home** page lists what is missing in the project (the editor, the packages, the render pipeline, the index), with a way to fix it.
- If the Unity editor is not found, set [`unityShader.editorPath`](#unityshadereditorpath) to its install folder.
- If the names of URP or Core are unknown, open the project in Unity once, so that its packages are in `Library/PackageCache`.
- If the names in a `.hlsl` file are unknown, the file may not be read in the pass you expect. Choose one with **Unity Shader: Choose Host Pass...**.
- If a block is dimmed but compiles in your project, look at the pass and the keywords in the **Shader** panel, and reset the preview.
- If hovers or suggestions appear twice, another shader extension answers too. Disable it for the workspace.
- Still wrong? The dashboard's **Settings** page opens the log and the analysis state. Please [open an issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml) with the file, the line and the keywords.

## Limitations

- Shader Graph: the code Unity makes of a graph is shown while the project is open in Unity with the Unity package. Without it a graph shows its properties, keywords and functions.
- HDRP files get definition, hover and completion, but no rendering environment.
- Surface shaders are not expanded.
- The formatter changes whitespace only: it does not move braces, break long lines or align code.
- Problems are written in English, Korean and Simplified Chinese; with another display language, in English. The rest of the extension is in 10 languages.

## Privacy

The extension reads your project on your machine and sends nothing anywhere. There is no telemetry.

## License

[Apache License 2.0](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/blob/main/LICENSE). Unity's shader sources are not part of the extension: it reads the copies in your own project.

Unity and Universal Render Pipeline are trademarks of Unity Technologies, IntelliSense and Visual Studio Code of Microsoft, JetBrains and Rider of JetBrains s.r.o. This project is not affiliated with or endorsed by any of them, or by the author of ShaderlabVSCode.
