---
title: Analyzer and keywords
summary: Shader and pass, rendering environment, material presets and keywords, and dimmed code
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

A Unity shader compiles differently for each combination of keywords. Whether a keyword declared like `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` is on decides which `#if` blocks go in and which drop out. The IDE evaluates `#if` with the keywords you picked and **dims the blocks that do not compile**. Go to definition and hover follow the branch that is on, too.

In Workspaces, hover, completion, signature help and go to definition can use a temporary keyword combination for the inactive line under the cursor. The hover lists any added keywords with a `+`. The selected analyzer profile still controls dimming.

While writing in a workspace, completion after `#` and `#pragma` lists directive names. In `#if` conditions it offers the pass’s declared keywords and injected defines.

[![#if blocks that do not compile with the current keywords are dimmed](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

The **Analyzer** is where you pick those keywords.

## Opening the analyzer

- The **Analyzer** button (a magnifier) on the left rail. It opens in the side panel; click it again to collapse it. On narrow screens the button sits at the left end of the editor toolbar and the analyzer opens as a drawer over the editor.
- The panel has a summary on top and three sections under it: **Shader and pass**, **Rendering environment** and **Keywords**. The ⓘ beside a section title opens this page.

[![Analyzer panel](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## The summary

The box at the top says what the file is analyzed with right now.

- The shader and the pass, such as `Lit.shader › ForwardLit (UniversalForward)`.
- How many keywords the rendering environment turns on in the Forward pass, and how many of them you changed by hand. Hover the second count to see which. **Revert** puts them back to the environment's values.
- The **Dim inactive code** switch. It is the same setting as in [Settings](?doc=display-settings), so you can turn it on and off while you change keywords.

## Shader and pass

An `.hlsl` header does not know its keywords on its own: the shader pass that includes it declares them.

- **Shader**: the shader that uses this header. It starts as the one the index analyzes the header in. `LitForwardPass.hlsl`, for example, gets `Lit.shader`.
- **Pass**: the passes of that shader that include this file, by name and LightMode tag. **Auto** is the pass the index uses: a Forward pass first, else the one with the fewest files (`Auto: ForwardLit (UniversalForward)`). Pick another pass to analyze the file in it instead.
- A `.shader` file has its own passes, so its shader is the file itself. It is analyzed in every pass, and each pass's own program shows as that pass compiles it. Code several passes share, such as `HLSLINCLUDE`, can compile differently in each, so **Pass** picks the one it shows as: dimming, symbol colors, hover and go to definition all follow it. **Auto** is the Forward pass (else the first pass).
- A `.compute` file has kernels in place of passes. Unity compiles the file for each one, with the macros after its name in `#pragma kernel`, so **Pass** lists the kernels and picks the one the file shows as. **Auto** is the first kernel.
- A header no shader pass includes, and a workspace file, is analyzed on its own.

## Rendering environment

Here you pick settings the way the URP Asset inspector in Unity does. The IDE analyzes with the URP keywords and platform defines those settings turn on.

- **Platform**: the graphics API you build for (D3D11, Vulkan Android, Metal iOS…). Each platform changes the defines Unity adds (`SHADER_API_*`, `UNITY_NO_DXT5nm` and so on). Platforms that could not be measured directly are marked **inferred**. The default is D3D12: in the Unity version these sources come from, the Windows editor draws a new project with it.
- **Environment preset**: **PC Forward+** (the URP template's PC_RPAsset), the same asset on another rendering path (**PC Forward**, **PC Deferred**, **PC Deferred+**), **Mobile Forward** (Mobile_RPAsset) and **Off** (no URP keywords). Change any value in the groups below and it becomes **Custom**. The scene assumptions, the platform and the Player settings stay as they are.
- The settings below are grouped by where Unity decides them. **Quality level** changes with the quality level: **URP Asset** (lights, shadows, probes, MSAA), **Renderer** (rendering path), **Renderer Features** (SSAO, decals, screen space reflections and more) and **Quality**. **The whole project** has one value for all quality levels: **Graphics** (exposure, light falloff, reflection probe rotation) and **Player** (color space, normal map encoding), whose settings change the defines Unity adds instead of keywords. **Scene and camera, assumed** is what the settings alone do not decide: whether the main light casts shadows, whether a light has a cookie, the lighting mode of mixed lights, fog and so on.
- The places inside a group start folded, and a folded one sums up its main values. **Find a setting** at the top keeps only the settings with a matching name.

Other passes such as GBuffer and DepthNormals are analyzed with the keywords that fit them (Deferred turns on `_RENDER_PASS_ENABLED` only in the GBuffer pass, for example).

## Material presets

The **Material preset** at the top of **Keywords** picks the keywords the material and the object turn on. It leaves the rendering environment alone, so any preset goes with any environment preset.

| Preset | Pass | What it turns on |
|---|---|---|
| None | — | No material keywords |
| Lit | Lit ForwardLit | GPU instancing, normal, metallic, occlusion and emission maps |
| ComplexLit | ComplexLit ForwardLit | Lit plus clear coat (`_CLEARCOAT`) |
| Terrain Lit | TerrainLit ForwardLit | Lightmaps, normal and mask maps, height blend, per-pixel terrain normals |
| Lit + Lightmaps | Lit ForwardLit | Lit on a lightmapped object (`LIGHTMAP_ON`, directional lightmaps). For Shadowmask, set **Mixed light lighting mode** in the scene assumptions |
| Lit + DOTS Instancing | Lit ForwardLit | DOTS instancing (Entities Graphics) instead of GPU instancing |
| Lit + Motion Vectors | Lit MotionVectors | GPU instancing, LOD cross-fade, precomputed velocity |
| Lit + XR Single Pass | Lit ForwardLit | Lit plus XR Single Pass Instanced (`STEREO_INSTANCING_ON`) |
| Unlit | Unlit Unlit | GPU instancing |
| SimpleLit | SimpleLit ForwardLit | GPU instancing, normal, specular and emission maps |
| BakedLit | BakedLit BakedLit | GPU instancing, normal map, lightmaps (`LIGHTMAP_ON`, directional lightmaps) |
| Particles Unlit | ParticlesUnlit ForwardLit | Transparent surface, soft particles |
| Particles Lit | ParticlesLit ForwardLit | Transparent surface, normal map, soft particles |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU instancing, best wind quality, normal map, hue variation |

Other setups are an environment preset plus a setting: Deferred and Deferred+ are environment presets, decals are under **Renderer Features**, reflection probe rotation under **Graphics**, Adaptive Probe Volumes under **URP Asset**, and a cookie light is a scene assumption.

Change a keyword after picking a preset and the preset name turns into **Custom**.

## Keywords

[![Keyword list](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

Under the material preset you turn keywords on and off one at a time. Click a row to toggle it; hover the row for where it is declared or what it does.

- The search box finds keywords by name and unfolds the groups that have a match.
- Click a group title to fold or unfold it; the number beside it counts its entries. Only **This shader's keywords** starts unfolded.
- **This shader's keywords** lists keywords by `#pragma` line (keyword group). A group with one keyword (`multi_compile _ _FOG`) is a switch; a group with several is a list to pick one from (**Off** turns the whole group off). A keyword the rendering environment decides says why: **On** with the settings that turned it on, or **Off** with the settings that would turn it on if you changed one of them.
- Turn a keyword the rendering environment decides on or off and its row is marked **changed**, with a line saying which way. The summary counts these changes and **Revert** undoes them.

| Section | What it holds |
|---|---|
| This shader's keywords | Every keyword the passes analyzing this file declare with `#pragma`. Keywords that are also in a section below say which one |
| URP Asset / Renderer | Main and additional lights, shadows and soft shadows, light layers and cookies, the rendering path (cluster light loop, native render pass, G-buffer normals), rendering layers, LOD cross-fade, alpha output, light falloff, exposure |
| GI / Probes | Probe volumes, SH evaluation, reflection probe blending, box projection and atlas, bicubic lightmap sampling, shadowmask and subtractive mixing |
| Renderer Features | Keywords a Renderer Feature turns on: screen-space ambient occlusion and irradiance, screen-space shadows, DBuffer decals, screen-space reflection, volumetric fog |
| Object / engine state | Keywords the engine sets per draw: lightmaps on the object, instancing, fog mode, XR stereo, the punctual shadow pass, debug views |
| Material | Keywords the material inspector sets (Lit, SimpleLit, ComplexLit, Terrain, Particles), such as `_NORMALMAP` and `_EMISSION` |
| Shader Graph | Defines Shader Graph writes into the shaders it generates: `SHADERGRAPH_PREVIEW` (every preview in the graph editor) and `SHADERGRAPH_PREVIEW_MAIN` (the main preview). Turn them on to read a Custom Function file the way a preview compiles it. Like the Unity settings, they are defined even without a declaration |
| Unity Player settings | Defines Unity sets from the Player settings, not keywords (color space, lightmap and normal map encoding, shader precision, virtual texturing, Vulkan pre-transform). Turned on, they are defined as 1 even without a declaration |
| Post-processing | Keywords of the post-processing, final blit, HDR output, upscaling and lens flare passes |
| 2D / Nature / Utility | Keywords of 2D lights and sprites, SpeedTree, deferred lighting, SSAO, screen-space reflection, copy and blit passes |
| Your keywords | Names that are not in the lists, added by you (**Add**). Saved in this browser |

> Only one keyword of a group (`multi_compile _ A B C`) is ever on at a time. **This shader's keywords** keeps to that rule. Turning on several keywords of the same group in the other groups gives a combination Unity never compiles.

## Saving and going back

- The rendering environment, the keywords and your own keywords are saved in this browser.
- **Export settings** and **Import settings** at the bottom of the panel save the keyword combination and the rendering environment (platform, settings, scene assumptions, changed keywords) to a file and load them back. Importing an older file without an environment keeps the current environment; keywords that differ from it count as changed.
- **Reset shader and pass** puts the shader and pass of the current file back to auto.
- **Revert** in the summary puts only the keywords you changed back to the environment's values.
- **Reset all** in [Settings](?doc=display-settings) puts everything back to the start, keywords, presets and the rendering environment included.
