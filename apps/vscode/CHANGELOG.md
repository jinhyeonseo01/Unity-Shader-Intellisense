# Changelog

## 1.0.3

- Completion offers more names that need an include: in any case, and from a later word on (`mainlight` finds `GetMainLight`).
- Fixed: macros with arguments, such as `UNITY_SETUP_INSTANCE_ID`, and names of the Core package, such as `TransformObjectToHClip`, were missing from completion until their header was included.
- The shader panel is in the Secondary Side Bar while its tab is shown there. `unityShader.shaderPanel.secondarySideBar` turns this off.
- The shader panel has buttons for the variant report and the preprocessed output.
- The dashboard resets settings to their defaults, one at a time or all of them.
- Needs VS Code 1.106 or later.

## 1.0.2

- Quick fixes for misspelled names, struct members, ShaderLab commands and values, and for removing an unused local variable.
- A member that a struct does not have is a problem now.
- With the Unity package, the first shader you open from Unity in a project also shows the sidebar, and the dashboard in a tab behind the shader.
- `UNITY_PASS_FORWARDBASE`, `UNITY_PASS_SHADOWCASTER` and the like are defined by the pass's LightMode, as in Unity.
- Fixed: completion was missing names after a comment that ends in a period.
- Fixed: `return f(x);` and `else if (x)` at the start of a line were read as a function declaration.
- Fixed: commands ended in an error when a file or the preview changed before the answer came.
- Fixed: the sidebar and the graph missed a shader that was left before its analysis was done.

## 1.0.1

- The dashboard links to the extension's page in the Marketplace.
- The Unity package has a button for that page in **Preferences > Shader IntelliSense**.

## 1.0.0

The first version.

- IntelliSense for ShaderLab, HLSL and Cg: completion with automatic includes, hover with macro expansion, parameter hints, go to definition, references, rename, call hierarchy, outline and inlay hints.
- Keyword preview by pass, material, quality level and platform, with inactive code dimmed.
- Problems with quick fixes, and checks of other keyword combinations with a variant report.
- The preprocessed output of a pass, linked with its source.
- A dashboard with Unity's main shaders by topic, the include graph, the symbol explorer and the settings.
- 18 templates for new shaders: URP, Built-in (Cg), ray tracing, compute and include files.
- Shader, keyword and property names in C# strings.
- An optional Unity package that connects the running editor.
