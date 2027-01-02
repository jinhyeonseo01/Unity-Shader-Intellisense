# Changelog

## 1.3.2

- Hover has a short description for 748 more of Unity's functions, macros, structs and variables, 2,984 in all, in English and Korean: the time variables such as `_Time`, the matrices of the Built-in pipeline, lights and cookies, the pass functions of URP and the Standard shader, 2D lights, color conversion and sampling.
- Variables that URP declares but never sets, such as `_ViewMatrix` and `_InvProjMatrix`, say so, with the name to use instead.
- The README has a short tour of the extension.

## 1.3.1

- Completion has the names of your own headers, and of a package's public ones, from the first letters on, before they are included. The include is found for the name that you pick. Before, a name was in the list only once its header had been tried, and those of URP went first: `InitializeSurface` of your own header was missing at `Initialize`.
- Your own names go before those of packages among the names that need an include, and only names that can stand at the cursor are listed.
- Renaming a texture property also renames what Unity finds by its name: `sampler_MainTex`, `_MainTex_ST`, `_MainTex_TexelSize` and `_MainTex_HDR`. Before, they kept the old name. If C# or an animation uses one of them by name, nothing is renamed and the message says where it is used.
- A texture declared with `TEXTURE2D(_MainTex)` or used in `TRANSFORM_TEX(uv, _MainTex)` can be renamed.
- Renaming a property changes its variable in every pass of the shader, also where each pass declares its own.
- `unityShader.format.maxEmptyLines` says how many empty lines in a row formatting keeps, from 0 to 2. It is 1, as before.
- The README has the address of the plugin for AI tools that Claude Code can install from.

## 1.3.0

- A missing include is found for `Light l = GetMainLight();` too, where the name's type is not known either, and for a type by itself.
- Names of GLSL and of the older Cg get what HLSL writes for them: `mix` is `lerp`, `vec3` is `float3`, `fixed4` is `half4`. Before, `mix` was taken for a misspelled `max`.
- A property that HLSL reads without a variable for it is said to lack the variable, with a quick fix that declares it: in `UnityPerMaterial`, or before it for a texture and its sampler. Before, the header of the terrain was offered for `_MainTex`.
- No header of a package is offered for a variable that shaders declare themselves. The headers of the project still are.
- The header offered for a name is the one that URP's shaders share: `SampleSceneNormals` comes with `DeclareNormalsTexture.hlsl`, not with a header of screen space reflections. Deprecated headers, and those that bring the material of another shader, are not offered.
- A header that needs another one before it, as `Lighting.hlsl` needs `Core.hlsl`, is told at the line that includes it, with a quick fix that includes the other.
- A name comes with the header that shaders include for it: `PackNormalWSToTexture` with `PackNormalsTexture.hlsl`, and `Vert` of a full screen pass with `Blit.hlsl`.
- `SV_DepthLessEqual` and `SV_DepthGreaterEqual` with a position that is not `centroid` or `sample` is an error, with a quick fix. So is a position that is `nointerpolation`.
- `UnityObjectToClipPos`, `UnityObjectToWorldNormal` and `UnityObjectToWorldDir` in a URP shader come with a quick fix that writes the function of the Core package.
- Where no overload fits, the current functions are listed before the deprecated ones. A member that a struct does not have leads to the struct.
- An error of Unity goes as soon as an edit in another line solves it, as an added include does for a name. Before, it stayed until Unity had compiled the saved file.
- An error that Unity has inside a header of a package is shown at the include of the shader that causes it, no longer in the header, which other shaders use without an error.
- A name whose include is missing has one message, no longer one of the analyzer and one of Unity.
- The functions that only DXC has are known, with hover, signatures and completion: `WaveActiveAllEqual`, `WaveMatch`, `WaveMultiPrefixSum`, `QuadAny`, `QuadAll`, `IsHelperLane`, `asfloat16`, `and`, `or`, `dot4add_u8packed`, `GetAttributeAtVertex` and more.
- Completion offers the modifiers of a field or a parameter, as `linear noperspective centroid`, without those that do not go with what is written. The modifiers of the interpolation have a hover.
- The parameters of a function that has a body get types and `in`, `out` and `inout`, as those of a function being written do.
- System semantics (`SV_Position`) have a slightly different color from the others (`TEXCOORD0`).
- A function that is called and never returns its value is an error, as it is in Unity.
- More of HLSL is read as Unity's compilers read it, without a line under valid code: `class` and `interface`, a struct with a base, a struct inside a struct, `this`, `S::member`, methods and fields used before their declaration, `enum`, `using`, a `typedef` of several names, array casts, and the variable of a `for` after the loop. Go to definition and completion know these names too, with the members that a struct has from its base.
- Errors for what both of Unity's compilers refuse to convert or compute: a value that does not fit its variable, parameter or return type, a cast between types of another shape, an initializer with too few or too many values, an operator on a texture or a struct, a vector as a condition (with quick fixes for `any` and `all`), an index into something without elements. `float3(x)` with one number is one too, with a quick fix that writes `(float3)(x)`.
- Errors for a write to what cannot be written: a constant, a result, `a.xx`, an element of a read-only buffer or texture, also through an `out` parameter. The arguments of intrinsics and of the methods of textures and buffers are checked too, as in `lerp(a, b)`.
- A macro called with too few or too many arguments is an error, as it is in Unity.
- A function named like an intrinsic no longer hides it for calls that only the intrinsic takes.
- Syntax errors in a pass whose headers are all found are errors, no longer warnings, and more is found: a word of HLSL as a name, `1f`, a missing `;` after a struct, a comma at the end of the arguments.
- Errors for declarations that both of Unity's compilers refuse: a name declared twice, or used before its declaration or after its block has ended, the size of an array that is not a constant, a field with a default value, `StructuredBuffer` without its type.
- Errors for code that a pass runs and Unity does not compile: an index out of range, `break` and `continue` where there is nothing to leave, the same `case` twice, recursion, a function without a body, `clip`, `ddx` or `Sample` in the vertex function, a missing semantic. Code that no entry function runs is left alone, as the compilers leave it.
- A compute shader is read as Unity compiles it for a kernel: with the macros of that stage and those after the kernel's name in `#pragma kernel`. The first kernel is shown, and the shader panel picks another. The check on saving reads the other kernels, and go to references finds their code.
- Compute and ray tracing shaders get the errors that passes do, and more for how a kernel or a ray tracing function is declared: `[numthreads]`, its parameters and semantics, a result it returns.
- Errors for semantics that a stage does not have: `SV_Target9`, `SV_VertexID` in the fragment function, `TEXCOORD8` of a mesh, `SV_Position` that is not `float4`, two outputs with one semantic, and a position that the vertex function does not write in full.
- Errors for how geometry, hull and domain functions are declared: `[maxvertexcount]`, the primitive and its number of vertices, `[domain]`, `[partitioning]` and the others, and the number of tessellation factors.
- Errors for a function in a stage that does not have it, as `TraceRay` in an any hit function or a group barrier outside a compute shader.
- Errors for registers, modifiers and element types that both compilers refuse: `RWTexture2D` in `t0`, `packoffset` across a register, `static uniform`, `row_major float3`, `Texture2D<float4x4>`.
- Errors for `InterlockedAdd` on a local variable or a `float`, a sample offset that is not constant or out of range, `Sample` on a texture of whole numbers, and `[unroll]` on a loop whose length an input decides.
- A `cbuffer` in a `cbuffer`, `unsigned int3`, `(void)x`, `buffer.Load<S>(0)` and `StructuredBuffer<row_major float4x4>` are read without a line. The type in `InputPatch<V, 3>` and `TriangleStream<V>` leads to its struct, and the elements of a patch have their members.
- `vector<float, N>` and `matrix<float, N, N>` have the size of the constant `N`, and one whose size is not a constant is an error. An object type that is misspelled, as `RWTexure2D`, is an unknown type.
- A function in a namespace is found by its full name, or by its last name inside that namespace.
- A function, a type or a constant buffer used as a value is an error, and so is a misspelled method of a texture or a buffer, with a quick fix.

## 1.2.2

- A shader file opened by itself, without its folder, is analyzed too: with the Unity project it is in, or else with the packages of an installed Unity editor. Without an editor it is read as plain HLSL. Search in the whole project still needs its folder.
- The new setting `unityShader.onlyUnityFiles`, off by default and also on the settings page of the dashboard, leaves the `.hlsl` and `.hlsli` files that are not Unity's to other extensions, to use this one beside another for HLSL.
- Outside a Unity project, names are no longer called undeclared when an include of the file was not found.

## 1.2.1

- **Find Shader File**, also a button on the title of the Files view, opens a shader file by a part of its name or path: those of the project, of its packages and of the editor's `CGIncludes`.
- **Find Symbol** has a button there too.
- The box beside the completion list says what the hover says of the selected name: its description, the comment above it, where it is declared and its other overloads. A function's signature there has its name.
- The completion list shows a function of URP by its current definition, not by a prototype or an old overload in a `*.deprecated.hlsl`.
- The parameters shown while a call is typed come with the description of the function, HLSL intrinsics included.

## 1.2.0

- The Rendering Environment tab groups the settings by where Unity decides them: the quality level (URP Asset, Renderer, Renderer Features, Quality), the whole project (Graphics, Player), and the scene, which is assumed. A folded place sums up its values, and the name of its file opens it. **Find a setting** and **Changed only** narrow the list.
- A keyword of the rendering environment says why it is on or off: the setting that turned it on, or the one that would turn it on if you changed it. The tooltip lists all of them.
- More of the project's settings are read, and can be tried in the preview: Screen Space Reflection, Shadowmask Mode, Billboards Face Camera Position, and from the Player settings the color space, normal map encoding, shader precision model and lightmap encoding.
- The preview of a platform, a quality level or a setting always applies to the whole project. The setting `unityShader.preview.scope`, which could keep it to one shader, is gone. Materials and keywords stay per shader.
- Screen Space Ambient Occlusion, Screen Space Reflection and volumetric fog are read from the project's Volume Profiles: the default one and that of the URP Asset. **Preview Volume Profile of the Scene** puts another profile of the project over them.
- The keywords that the rendering settings turn on were compared with what URP 17.7 turns on in Unity, and corrected. Among others, SSAO is after opaque only where a Volume Profile says so, the additional light and shadow keywords stay on without such a light in view, and an automatic decal always writes three DBuffer targets.
- `_FORWARD_PLUS` and `_MIXED_LIGHTING_SUBTRACTIVE`, the old names that URP still sets, are on where URP turns them on, so shaders written for them are analyzed as Unity compiles them.
- A setting whose value in the project is not known, for example a rendering path of a newer URP, is marked in the Rendering Environment tab with the value used instead. Before, it was read as the default without a word.
- Projects are indexed once again after the update.

## 1.1.3

- A new icon: a shaded ball in an open cube. The sidebar, the tabs of the dashboard, graphs, symbols and variant reports, and the Unity package have it too.
- Hover and the symbol explorer show the description of a Unity symbol also where Unity's source has a comment above it, with the comment below. Before, only the comment was shown, for about a third of the described symbols.

## 1.1.2

- Rename (F2) works on local variables and parameters in packages inside the project's `Packages/` folder, not only under `Assets/`.
- Renaming a local variable includes its uses in `#if` branches that are off now and in macro arguments, a declaration of it in each branch, and functions that start with a macro such as `fixed4` or `real`. It is refused, with the line, where the name could be another variable.
- A rename that is refused says why, instead of "The element can't be renamed".
- Hover, completion, parameter hints and go to definition work in skipped `#if` code of a header whose keywords are declared elsewhere, for example in a Shader Graph: the line is analyzed as if the names in its condition were defined. The section can be turned on in the preview the same way, also when its condition needs several names.
- A name that a file's own includes do not explain, such as a function that only the shader or graph around it includes, shows the project's declarations of the same name in the hover and in go to definition. The hover says that they only share the name.
- The analysis cache of a project (`unityShader.analysis.cacheLimit`) is 768 MiB by default, was 384: the files of URP you have open stay ready when you switch between them. The memory is used only as files need it.

## 1.1.1

- Shader files can be formatted with **Format Document** and **Format Selection**, also on right-click: indentation, spaces around operators and after commas, line ends and runs of empty lines. Braces, line breaks, alignment, directives and macros stay as they are written, and the code compiles to the same thing. Turn it off with `unityShader.format.enabled`.
- The preprocessed output and the code Unity makes of a Shader Graph open formatted, with the statements of a macro on lines of their own. Turn it off with `unityShader.format.generatedCode`.
- Rename a keyword (F2 on it in a `#pragma`, an `#if` or a `[Toggle]`): in every shader that shares it, their materials, shader variant collections and C# strings. What is not certain is listed in the preview for you to choose. It is refused when a package or Unity uses the keyword by name.
- Property and keyword names in C# strings, such as `SetFloat("_Rim")`, have go to definition, find references and a hover. The references of a property or a keyword in a shader include C# and, for a keyword, materials.
- Hover explains `#pragma` directives, semantics, HLSL attributes, property attributes such as `[Toggle]`, tags and their values, and render states.
- More snippets: `Attributes` and `Varyings` structs, URP's light and shadow keywords, and a loop over URP's additional lights.
- The file list's right-click menu has more: show in VS Code's Explorer, copy the path, compare two files, find in a folder, and a new shader in a folder.
- `.hlslinc` files are read as shader headers.
- Fixed: closing the tab of a Shader Graph's code while another shader was open stopped the language server, and after a few times graphs could not be opened until VS Code was restarted.
- Fixed: a header that the code of a Shader Graph includes had the graph's passes only while the graph's tab was open.

## 1.1.0

**If you use the Unity package, update it too.** An older package cannot connect to this version, and Unity does not update it by itself: install it again from `https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge`. The dashboard tells you when it is needed. The package is still optional.

- Shader Graph: the file list has the graphs of the project. A graph shows its properties, keywords and functions, and with the Unity package the code Unity makes of it, read as any other shader. Nothing is written to your project.
- An HLSL file of a Custom Function node is analyzed in the graph that uses it. There is a warning when the file does not have the function the node calls.
- With the Unity package, the variant report compiles a combination of keywords in Unity and shows its errors, constant buffers and bindings.
- **Compare Preprocessed Output with Unity** shows the code of a pass as this extension and as Unity preprocess it. Needs the Unity package.
- **Select in Unity** in the sidebar's material list selects the material in the editor.
- The Unity package has a window, **Window > Shader IntelliSense**, with the selected material's keywords, a compile test of its passes and the compiler's messages, each of which opens at its line in VS Code.
- The inspector of materials, shader files and Shader Graphs has an **Open in VS Code** button.
- Structs, control blocks, constant buffers and `//#region` fold, also in branches that no pass compiles.
- Completion in `Properties` offers a declaration of each common type.
- Fixed: the semantic `BLENDWEIGHTS` was missing.

## 1.0.4

- Hover has a short description for 647 more of Unity's functions, macros, structs and variables, 2,236 in all.
- With VS Code in Korean, the descriptions of Unity's symbols and of HLSL's own functions and methods are in Korean, in the symbol explorer too.
- The shader panel has a switch that hides this extension's errors and warnings for a while. `unityShader.diagnostics.enabled` hides them for good.
- A header that no known shader includes shows unknown names and types as warnings, not errors. The shader panel says why and lets you choose a pass to check it in.
- A shader opened from a Unity project that is not open in the window offers to open that project.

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
