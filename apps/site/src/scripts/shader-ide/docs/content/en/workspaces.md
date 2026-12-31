---
title: Workspaces
summary: Write and change shaders in a virtual Assets folder inside the browser
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

**Workspaces** gives you a virtual `Assets/` folder in the browser to write shaders in. Include the package shaders and go to definition, hover, completion and keyword analysis work just like on the Shaders page. Nothing touches a real Unity project.

[![Editing a shader in Workspaces](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## Getting started

1. Open **Workspaces** from the top menu.
2. Use **Create file** and **Create folder** in the Files panel header, or right-click a folder. Type the name in the tree and press `Enter`; `Esc` cancels.
3. With the toolbar mode on **Edit** you can change the file right away. **View** makes it read-only.
4. Changes are saved in the browser as you type. `Ctrl(Cmd)+S` saves the current state at once.

## Several workspaces

The workspace name at the right of the `Assets` row opens the workspace menu. Typing goes into its search box and filters the list. Each workspace shows its file count and when it last changed, and the open one is checked; pick one to switch to it.

- **Create workspace** makes an empty workspace, one with a starter shader (URP Unlit) that opens right away, or one filled from a ZIP and named after the file.
- **Duplicate workspace** copies the open workspace as "<name> copy" and opens the same file.
- **Rename workspace**, `F2` on the `Assets` row, or **Rename...** in its right-click menu lets you type the new name where the button was. `Enter` saves, `Esc` cancels.
- **Delete workspace** asks first. At least one workspace always stays.

An empty workspace shows **New Shader**, **New Template** (the template list) and **Import ZIP…** under the `Assets` row, with a reminder that **Localize To Workspace** copies package shaders in.

## File templates

| Template | Starts with |
|---|---|
| `.shader` (URP Unlit) | The default for `.shader`. An unlit shader shaped like URP Unlit.shader: texture, color, alpha clip and fog in a forward pass, the GBuffer pass the deferred renderer draws, and DepthOnly and DepthNormalsOnly passes |
| `.shader` (URP Unlit, split passes) | The same shader split like URP: the `.shader` declares the passes and includes `<name>Input.hlsl`, `<name>ForwardPass.hlsl` and `<name>GBufferPass.hlsl` |
| `.shader` (URP Lit, PBR) | A PBR shader shaped like URP Lit.shader: forward and GBuffer passes sharing one vertex stage, a normal map, shadows, lightmaps and probe GI, plus ShadowCaster, DepthOnly, DepthNormals and Meta passes |
| `.shader` (URP Lit, split passes) | The same shader split like URP: `<name>Input.hlsl`, `<name>PassCommon.hlsl` (the shared vertex stage), `<name>ForwardPass.hlsl` and `<name>GBufferPass.hlsl` |
| `.shader` (URP Simple Lit, Blinn-Phong) | A forward-only lit shader with a normal map, shadows, additional lights, lightmaps and probe GI, plus ShadowCaster, DepthOnly, DepthNormalsOnly and Meta passes |
| `.shader` (uGUI Image / Canvas UI) | A UI shader that handles the Mask stencil, `UNITY_UI_CLIP_RECT` and `UNITY_UI_ALPHACLIP` |
| `.shader` (URP Fullscreen Blit / PostFX) | A fullscreen effect on Core `Blit.hlsl` (`Vert`, `_BlitTexture`) |
| `.shader` (URP Particles Unlit) | A particle shader written out in the file: vertex color, blend mode, fog and soft particles |
| `.urtshader` (Unified RT) | A Unified Ray Tracing entry point and a companion HLSL file. Analysis uses the compute backend. |
| `.hlsl` (URP helper include) | A main light helper using `Core.hlsl` and `Lighting.hlsl` |
| `.hlsl` (Shader Graph Custom Function) | A Shader Graph File-mode custom function (`_float` and `_half`) |
| `.hlsli` / `.cginc` | A shared helper with an include guard |
| `.compute` (RWTexture kernel) | A `CSMain` kernel example |
| `.txt` | An empty file |

You can save `.shader`, `.urtshader`, `.hlsl`, `.hlsli`, `.cginc`, `.compute` and `.txt` files; a name without one of these gets `.hlsl`. **New File** starts with the default template of the extension you type. **New from Template** in the right-click menu starts from any template above, its file name selected so you can change it.

The split templates make all their files at once, next to each other. When a name is taken, every file of the group gets the same number (`CustomLit_1.shader`, `CustomLit_1Input.hlsl`, …), and the includes follow it.

## Working with the file tree

With focus in the Files panel:

- `↑`/`↓` move between rows, `→` opens a folder, `←` closes it or goes to its parent (the same keys as the Shaders Files panel).
- `F2` renames in place (the name without its extension is selected).
- `Delete` or `Backspace` deletes the selection. A single entry goes at once, and **Undo** shows in the toolbar for a few seconds; several entries ask first.
- `Ctrl(Cmd)+Z` undoes the tree's last move, rename or delete (the editor keeps its own undo).
- `Ctrl(Cmd)+C` / `X` / `V` copy, cut and paste; `Ctrl(Cmd)+D` duplicates.
- `Ctrl(Cmd)+Shift+C` copies the relative path (relative to `Assets`, e.g. `Shaders/Toon.hlsl`).
- `Ctrl(Cmd)` and `Shift` select several entries. Delete and dragging take them all; the other commands apply to the last one you selected.
- The context menu has Open, Show in Graph (the Graph page with this file as its root), New File, New from Template, New Folder, Cut, Copy, Paste, Duplicate, Copy Relative Path, Rename, Delete, Collapse All and Expand All.

Dragging:

- Drop entries on a folder to move them; the whole selection moves together. Hold `Ctrl` (`Option` on a Mac) to copy instead.
- Hold a drag over a closed folder to open it. Near the top or bottom edge the tree scrolls.
- If the name is already taken there, choose **Replace** or **Keep Both** (a numbered name).
- Files and folders dragged in from your computer are imported into that folder, and a ZIP is unpacked. Unsupported files are skipped.
- Drop tree files on the editor or the tab bar to open them.

The `Assets` root cannot be moved or deleted; renaming it renames the workspace.

## Changing a package file — Localize To Workspace

Files on the Shaders page are read-only. Right-click a tab or a file in the list → **Localize To Workspace** copies it under `Assets/Localized/...` and switches to Workspaces. `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader`, for example, becomes `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`. The original stays as it is, and you experiment on the copy.

## Include paths

- Include package files with the same path as in Unity: `#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`.
- Between workspace files, use a relative path (`#include "ToonLighting.hlsl"`, `"../Common.hlsl"`) or an `Assets/...` path. **Copy Relative Path** in the tree gives you the exact path.

## Problems and quick fixes

While you edit, the editor underlines problems in the file: red for code Unity's compiler rejects (an unknown type, a constructor with the wrong number of components, a call no overload takes, a swizzle the type does not have, a member its struct does not declare, a `#pragma vertex` whose function does not exist, a function that never returns its value, a syntax error, a name declared twice, an entry function without its semantics), yellow for warnings (a name the file's includes do not declare, a vector silently cut to fewer components, a local variable that is never used). In a `.shader`, the names in `Properties` are checked against the HLSL variables they set, for example a property without a variable, a type that cannot take the value or a toggle whose keyword no pass declares; blue marks what only keeps the SRP Batcher from drawing the shader. Hover the underline to read it. Some come with a fix: **Quick Fix…** in the hover, or the lightbulb at the start of the line. C# habits such as `Vector3`, `Mathf.Lerp` and `new float3(...)` are fixed to their HLSL form, and so are names of GLSL such as `vec3` and `mix`. A misspelled name or ShaderLab word is replaced by the one it is closest to, and an unused local variable is removed.

## Exporting and loading a ZIP

- **Export ZIP** (explorer **⋯** menu): downloads the whole workspace as a ZIP. Paths in the ZIP leave out `Assets/`.
- **Load ZIP** (explorer **⋯** menu): pick a ZIP, then the file types to import. Files at the same path are overwritten.

## Sharing with a link or an embed

In Workspaces, **Copy link** and **Copy embed** compress the workspace files into the address, so whoever opens it gets the same files. An embed is read-only by default; add `embedMode=editable` to the address to make a Workspaces embed editable. A big workspace makes a long address that chat apps may cut off, so send a ZIP instead.
