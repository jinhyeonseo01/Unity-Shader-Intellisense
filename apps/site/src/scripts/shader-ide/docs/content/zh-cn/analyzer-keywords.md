---
title: 分析器与关键字
summary: 着色器与 Pass、渲染环境、材质预设与关键字，以及弱化的代码
section: analysis
order: 10
updated: 2026-12-27
aliases: [intellisense-analyzer-host-pass, intellisense-direct-links-and-macros, intellisense-detailed-settings]
---

Unity 着色器会针对每一种关键字组合分别编译。像 `#pragma multi_compile _ _MAIN_LIGHT_SHADOWS_CASCADE` 这样声明的关键字是否开启，决定了哪些 `#if` 块参与编译、哪些被去掉。IDE 用你选择的关键字求值 `#if`，并 **把不会编译的块变淡**。跳转到定义和悬停也跟随开启的分支。

在工作区中，悬停提示、自动补全、签名帮助和跳转到定义可以为光标所在的非活动行临时启用一组关键字。悬停提示用 `+` 标出临时添加的关键字。代码变暗仍遵循分析器中选择的配置。

在工作区中，`#` 和 `#pragma` 后的自动补全会列出指令名称。在 `#if` 条件中，候选项包括当前 Pass 声明的关键字和预定义宏。

[![在当前关键字下不会编译的 #if 块变淡](/images/ide-help/inactive-code.webp)](/images/ide-help/inactive-code.webp)

选择这些关键字的地方就是 **分析器**。

## 打开分析器

- 左侧竖栏的**分析器**按钮（放大镜）。它在侧边栏中打开，再点一次即收起。在窄屏上，这个按钮位于编辑器工具栏的最左端，分析器以抽屉形式覆盖在编辑器上打开。
- 面板顶部是摘要，下面有三个部分：**着色器与 Pass**、**渲染环境**和**关键字**。点击部分标题旁的 ⓘ 会打开本页。

[![分析器面板](/images/ide-help/analyzer.webp)](/images/ide-help/analyzer.webp)

## 摘要

顶部的框显示此文件当前用什么来分析。

- 着色器与 Pass，例如 `Lit.shader › ForwardLit (UniversalForward)`。
- 渲染环境在 Forward Pass 中开启的关键字数，以及其中你手动更改的数量。把鼠标悬停在第二个数字上可看到是哪些关键字。**还原**会把它们恢复为环境的值。
- **弱化非活动代码**开关。它与[设置](?doc=display-settings)中的是同一个设置，因此可以一边改关键字一边切换。

## 着色器与 Pass

`.hlsl` 头文件本身不知道有哪些关键字：声明关键字的是 include 它的着色器 Pass。

- **着色器**：使用此头文件的着色器。初始为索引分析此头文件时用的着色器。例如 `LitForwardPass.hlsl` 对应 `Lit.shader`。
- **Pass**：该着色器中 include 此文件的 Pass，按名称和 LightMode 标签列出。**自动**是索引使用的 Pass：优先 Forward Pass，否则选文件最少的 Pass（`自动: ForwardLit (UniversalForward)`）。选择其他 Pass 即在该 Pass 中分析此文件。
- `.shader` 文件有自己的 Pass，因此它的着色器就是文件本身。 它会在每个 Pass 中分析，各 Pass 自己的程序按该 Pass 的编译结果显示。 `HLSLINCLUDE` 等多个 Pass 共用的代码在各 Pass 中可能编译不同，因此用 **Pass** 选择按哪个 Pass 显示：弱化、符号颜色、悬停和转到定义都跟随该 Pass。 **自动**是 Forward Pass（没有则为第一个 Pass）。
- `.compute` 文件没有 Pass，而有内核。 Unity 会用 `#pragma kernel` 中名称后面的宏为每个内核分别编译，因此 **Pass** 列出内核，用来选择按哪个内核显示。 **自动**是第一个内核。
- 没有任何着色器 Pass include 的头文件和工作区文件会单独分析。

## 渲染环境

在这里像 Unity 的 URP Asset Inspector 一样选择设置。IDE 会使用这些设置开启的 URP 关键字和平台 define 进行分析。

- **平台**：构建目标的图形 API（D3D11、Vulkan Android、Metal iOS 等）。每个平台会改变 Unity 添加的 define（`SHADER_API_*`、`UNITY_NO_DXT5nm` 等）。无法直接测量的平台标有**推断**。默认为 D3D12：在这些源码所属的 Unity 版本中，Windows 编辑器用它绘制新项目。
- **环境预设**：URP 模板的 **PC Forward+**（PC_RPAsset）、同一资源只换渲染路径的 **PC Forward**、**PC Deferred**、**PC Deferred+**、**Mobile Forward**（Mobile_RPAsset），以及关闭所有 URP 关键字的**关闭**。修改下方分组中的任一值，预设就会变为**自定义**。场景假设、平台和 Player 设置保持不变。
- 下方的设置按它们在 Unity 中由哪里决定来分组。**质量级别**是随质量级别变化的设置：**URP Asset**（光源、阴影、探针、MSAA）、**Renderer**（渲染路径）、**Renderer Features**（SSAO、贴花、屏幕空间反射等）和 **Quality**。**整个项目**是所有质量级别共用一个值的设置：**Graphics**（曝光、光源衰减、反射探针旋转）和 **Player**（颜色空间、法线贴图编码），其中 Player 的设置改变的不是关键字，而是 Unity 添加的 define。**场景与相机（假定）**是仅靠设置无法决定的内容：主光源是否投射阴影、是否有带 cookie 的光源、Mixed 光源的光照模式、雾等。
- 分组内的各项初始为折叠状态，折叠的标题会概括主要的值。在顶部的**查找设置**中输入，只保留名称匹配的设置。

GBuffer、DepthNormals 等其他 Pass 会用适合它们的关键字单独分析（例如 Deferred 只在 GBuffer Pass 中开启 `_RENDER_PASS_ENABLED`）。

## 材质预设

**关键字**顶部的**材质预设**选择材质和对象开启的关键字。它不影响渲染环境，因此任何预设都能与任何环境预设搭配。

| 预设 | Pass | 开启的内容 |
|---|---|---|
| 无 | — | 不开启任何材质关键字 |
| Lit | Lit ForwardLit | GPU 实例化，法线、金属度、遮蔽和自发光贴图 |
| ComplexLit | ComplexLit ForwardLit | Lit 加清漆（`_CLEARCOAT`） |
| Terrain Lit | TerrainLit ForwardLit | 光照贴图、法线与遮罩贴图、高度混合、逐像素地形法线 |
| Lit + Lightmaps | Lit ForwardLit | 使用光照贴图的对象上的 Lit（`LIGHTMAP_ON`、定向光照贴图）。Shadowmask 在场景假设的 **混合光照的光照模式** 中选择 |
| Lit + DOTS Instancing | Lit ForwardLit | 用 DOTS 实例化（Entities Graphics）代替 GPU 实例化 |
| Lit + Motion Vectors | Lit MotionVectors | GPU 实例化、LOD 交叉淡化、预计算速度 |
| Lit + XR Single Pass | Lit ForwardLit | Lit 加 XR Single Pass Instanced（`STEREO_INSTANCING_ON`） |
| Unlit | Unlit Unlit | GPU 实例化 |
| SimpleLit | SimpleLit ForwardLit | GPU 实例化，法线、高光和自发光贴图 |
| BakedLit | BakedLit BakedLit | GPU 实例化，法线贴图，光照贴图（`LIGHTMAP_ON`、定向光照贴图） |
| Particles Unlit | ParticlesUnlit ForwardLit | 透明表面，软粒子 |
| Particles Lit | ParticlesLit ForwardLit | 透明表面，法线贴图，软粒子 |
| SpeedTree8 | SpeedTree8 ForwardLit | GPU 实例化，最高风质量，法线贴图，色调变化 |

其他配置由环境预设加设置组成：Deferred 和 Deferred+ 是环境预设，贴花在 **Renderer Features**，反射探针旋转在 **Graphics**，Adaptive Probe Volumes 在 **URP Asset**，带 cookie 的光源是场景假设。

选择预设后再修改关键字，预设名称会变为**自定义**。

## 关键字

[![关键字列表](/images/ide-help/keywords.webp)](/images/ide-help/keywords.webp)

在材质预设下方逐个开启或关闭关键字。点击一行即可切换；悬停在行上可看到声明位置或说明。

- 搜索框按名称查找关键字，并展开有匹配项的分组。
- 点击分组标题可折叠或展开；旁边的数字是条目数。只有**此着色器的关键字**初始为展开状态。
- **此着色器的关键字**按 `#pragma` 行（关键字组）列出。只有一个关键字的组（`multi_compile _ _FOG`）是开关；有多个关键字的组是单选列表（**关闭**会关闭整个组）。由渲染环境决定的关键字会显示原因：**开**旁边是开启它的设置，**关**旁边是只改其中一个就能开启它的设置。
- 手动开启或关闭由渲染环境决定的关键字后，该行会带上**已更改**标记，以及说明改动方向的一行。摘要会统计这些更改，**还原**可撤销它们。

| 分区 | 内容 |
|---|---|
| 此着色器的关键字 | 分析这个文件的 Pass 用 `#pragma` 声明的所有关键字。同时出现在下面分区中的关键字会注明所属分区 |
| URP Asset / Renderer | 主光源与附加光源、阴影与软阴影、光照层与 Cookie、渲染路径（集群光照循环、原生渲染 Pass、G-buffer 法线）、渲染层、LOD 交叉淡化、Alpha 输出、光源衰减、曝光 |
| GI / 探针 | 探针体积、SH 求值、反射探针的混合/盒体投影/图集、光照贴图双三次采样、Shadowmask 与 Subtractive 混合 |
| Renderer Feature | Renderer Feature 开启的关键字：屏幕空间环境光遮蔽与辐照度、屏幕空间阴影、DBuffer 贴花、屏幕空间反射、体积雾 |
| 对象 / 引擎状态 | 引擎按每次绘制设置的关键字：对象上的光照贴图、实例化、雾模式、XR 立体、精确光源阴影 Pass、调试视图 |
| 材质 | 材质 Inspector 设置的关键字（Lit、SimpleLit、ComplexLit、Terrain、Particles），例如 `_NORMALMAP`、`_EMISSION` |
| Shader Graph | Shader Graph 写入其生成着色器的 define：`SHADERGRAPH_PREVIEW`（图编辑器的所有预览）和 `SHADERGRAPH_PREVIEW_MAIN`（主预览）。打开后可按预览的编译方式阅读 Custom Function 文件。与 Unity 设置一样，即使没有声明也会被定义 |
| Unity Player 设置 | 不是关键字，而是 Unity 根据 Player 设置定义的 define（颜色空间、光照贴图与法线贴图编码、着色器精度、虚拟纹理、Vulkan pre-transform）。开启后即使没有声明也会被定义为 1 |
| 后处理 | 后处理、最终 blit、HDR 输出、超分辨率与镜头光晕 Pass 的关键字 |
| 2D / 自然 / 工具 | 2D 光源与精灵、SpeedTree、延迟光照、SSAO、屏幕空间反射、复制与 blit Pass 的关键字 |
| 你添加的关键字 | 列表中没有、由你添加的名称（**添加**）。保存在此浏览器中 |

> 一个组（`multi_compile _ A B C`）中同一时间只有一个关键字开启。**此着色器的关键字**遵守这一规则。在其他分组中开启同一组的多个关键字，会得到 Unity 永远不会编译的组合。

## 保存与恢复

- 渲染环境、关键字和你添加的关键字都保存在此浏览器中。
- 面板底部的**导出设置**和**导入设置**会把关键字组合与渲染环境（平台、设置、场景假设、更改过的关键字）保存到文件并重新载入。导入不含环境的旧文件时会保留当前环境，与环境不同的关键字计为已更改。
- **重置着色器与 Pass**：把当前文件的着色器与 Pass 恢复为自动。
- 摘要中的**还原**：只把你更改过的关键字恢复为环境的值。
- [设置](?doc=display-settings)中的**全部重置**：把关键字、预设和渲染环境在内的一切恢复到初始状态。
