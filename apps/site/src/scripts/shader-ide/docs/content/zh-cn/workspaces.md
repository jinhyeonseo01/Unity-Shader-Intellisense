---
title: 工作区
summary: 在浏览器中的虚拟 Assets 文件夹里编写和修改着色器
section: workspace
order: 10
updated: 2026-12-20
aliases: [workspace-files]
---

**工作区** 在浏览器中提供一个虚拟的 `Assets/` 文件夹，用来编写着色器。include 包里的着色器后，跳转到定义、悬停、补全和关键字分析都和在 Shaders 页面中一样可用。不会碰到任何真实的 Unity 项目。

[![在工作区中编辑着色器](/images/ide-help/workspaces.webp)](/images/ide-help/workspaces.webp)

## 开始使用

1. 从顶部菜单打开 **工作区**。
2. 用文件面板标题栏中的 **新建文件**、**新建文件夹** 按钮，或右键点击文件夹。在树中输入名称后按 `Enter`，按 `Esc` 取消。
3. 工具栏模式为 **编辑** 时可以直接修改文件。**查看** 则为只读。
4. 修改会在输入时保存到浏览器。`Ctrl(Cmd)+S` 会立即保存当前状态。

## 多个工作区

点击 `Assets` 行右侧的工作区名称打开工作区菜单。输入文字会进入上方的搜索框并筛选列表。每行显示文件数和最后修改时间，当前工作区带勾选；选中即可切换。

- **创建工作区**：可选空白工作区、带入门着色器（URP Unlit）并立即打开的工作区，或用 ZIP 填充并以文件名命名的工作区。
- **复制工作区**：把当前工作区复制为“<名称> 副本”，并打开同一个文件。
- **重命名工作区**、在 `Assets` 行按 `F2`，或其右键菜单中的 **重命名...**：在名称按钮的位置输入新名称。`Enter` 保存，`Esc` 取消。
- **删除工作区**：会先确认。至少保留一个工作区。

空工作区会在 `Assets` 行下方显示 **新建着色器**、**新建模板**（模板列表）和 **导入 ZIP…**，并提示可以用 **复制到工作区** 把包里的着色器复制进来。

## 文件模板

| 模板 | 起始内容 |
|---|---|
| `.shader`（URP Unlit） | `.shader` 的默认模板。按 URP Unlit.shader 结构编写的无光照着色器（前向 Pass 中的纹理、颜色、Alpha 裁剪、雾效，延迟渲染器绘制的 GBuffer Pass，DepthOnly 与 DepthNormalsOnly Pass） |
| `.shader`（URP Unlit，Pass 分离） | 像 URP 一样拆分的同一着色器：`.shader` 声明各 Pass，并 include `<名称>Input.hlsl`、`<名称>ForwardPass.hlsl` 和 `<名称>GBufferPass.hlsl` |
| `.shader`（URP Lit，PBR） | 按 URP Lit.shader 结构编写的 PBR 着色器：共用顶点阶段的前向与 GBuffer Pass、法线贴图、阴影、光照贴图和探针 GI，带 ShadowCaster、DepthOnly、DepthNormals 和 Meta Pass |
| `.shader`（URP Lit，Pass 分离） | 像 URP 一样拆分的同一着色器：`<名称>Input.hlsl`、`<名称>PassCommon.hlsl`（共用的顶点阶段）、`<名称>ForwardPass.hlsl` 和 `<名称>GBufferPass.hlsl` |
| `.shader`（URP Simple Lit，Blinn-Phong） | 带法线贴图、阴影、附加光源、光照贴图和探针 GI 的 forward-only 光照着色器，带 ShadowCaster、DepthOnly、DepthNormalsOnly 和 Meta Pass |
| `.shader`（uGUI Image / Canvas UI） | 处理 Mask 模板、`UNITY_UI_CLIP_RECT` 和 `UNITY_UI_ALPHACLIP` 的 UI 着色器 |
| `.shader`（URP Fullscreen Blit / PostFX） | 使用 Core `Blit.hlsl`（`Vert`、`_BlitTexture`）的全屏效果 |
| `.shader`（URP Particles Unlit） | 在文件内直接写出顶点颜色、混合模式、雾效与软粒子的粒子着色器 |
| `.urtshader` (Unified RT) | Unified Ray Tracing 入口和配套 HLSL 文件。分析使用计算后端。 |
| `.hlsl`（URP helper include） | 使用 `Core.hlsl` 和 `Lighting.hlsl` 的主光源辅助函数 |
| `.hlsl`（Shader Graph Custom Function） | Shader Graph File 模式的自定义函数（`_float` 与 `_half`） |
| `.hlsli` / `.cginc` | 带 include guard 的共享辅助文件 |
| `.compute`（RWTexture kernel） | `CSMain` kernel 示例 |
| `.txt` | 空文件 |

可以保存 `.shader`、`.urtshader`、`.hlsl`、`.hlsli`、`.cginc`、`.compute` 和 `.txt` 文件，名称中没有这些扩展名时会加上 `.hlsl`。**新建文件** 使用你输入的扩展名的默认模板。右键菜单中的 **从模板新建** 可以从上面任一模板开始，模板的文件名会被选中，方便直接修改。

Pass 分离模板会一次把所有文件并排创建。名称已被占用时，组内所有文件都使用同一个编号（`CustomLit_1.shader`、`CustomLit_1Input.hlsl`、…），include 也随之改名。

## 操作文件树

焦点在文件面板时：

- `↑`/`↓` 在行间移动，`→` 展开文件夹，`←` 折叠或回到上级文件夹（与 Shaders 文件面板相同的键）
- `F2` 就地重命名（选中扩展名之前的部分）
- `Delete` / `Backspace` 删除所选项。只有一项时立即删除，工具栏会显示几秒 **撤销**；多项时先确认。
- `Ctrl(Cmd)+Z` 撤销文件树中最后一次移动、重命名或删除（编辑器有自己的撤销）。
- `Ctrl(Cmd)+C` / `X` / `V` 复制、剪切、粘贴，`Ctrl(Cmd)+D` 创建副本
- `Ctrl(Cmd)+Shift+C` 复制相对路径（相对于 `Assets`，例如 `Shaders/Toon.hlsl`）
- 用 `Ctrl(Cmd)` 和 `Shift` 可以多选。删除和拖动作用于全部所选项，其他命令作用于最后选中的一项。
- 右键菜单：打开、在图谱中查看（以此文件为根的图谱）、新建文件、从模板新建、新建文件夹、剪切、复制、粘贴、创建副本、复制相对路径、重命名、删除、全部折叠/展开

拖放：

- 放到文件夹上即移动，所选项会一起移动。按住 `Ctrl`（Mac 上为 `Option`）放下则改为复制。
- 在折叠的文件夹上停留片刻会展开它，靠近文件树上下边缘时会滚动。
- 目标位置已有同名项时，可选择 **替换** 或 **保留两者**（带编号的名称）。
- 从电脑拖入的文件和文件夹会导入到该文件夹，ZIP 会被解压。不支持的文件会被跳过。
- 把文件树中的文件拖到编辑器或标签栏即可打开。

`Assets` 根目录不能移动或删除；重命名根目录会重命名工作区。

## 修改包文件 — 复制到工作区

Shaders 页面中的文件是只读的。在标签页或列表中的文件上右键 → **复制到工作区**，会把它复制到 `Assets/Localized/...` 下并切换到工作区。例如 `Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader` 会变成 `Assets/Localized/com.unity.render-pipelines.universal/Shaders/Lit.shader`。原文件保持不变，你在副本上做实验。

## include 路径

- 包文件用和 Unity 中相同的路径 include：`#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"`。
- 工作区文件之间使用相对路径（`#include "ToonLighting.hlsl"`、`"../Common.hlsl"`）或 `Assets/...` 路径。文件树中的 **复制相对路径** 可以拿到准确的路径。

## 问题提示与快速修复

编辑时，编辑器会在文件中的问题下画线：红色表示 Unity 编译器拒绝的代码（未知类型、分量个数不对的构造、没有匹配重载的调用、类型没有的 swizzle、结构体没有的成员、函数不存在的 `#pragma vertex`、从不返回值的函数、语法错误、重复声明的名称、缺少语义的入口函数），黄色表示警告（所 include 的文件都未声明的名称、被悄悄截掉分量的向量、从未使用的局部变量）。在 `.shader` 中，会把 `Properties` 里的名称与其赋值的 HLSL 变量进行核对，例如没有变量的属性、无法接收该值的类型，或关键字没有任何 Pass 声明的开关；蓝色表示只会让 SRP Batcher 无法绘制该着色器的问题。把鼠标停在下划线上即可查看内容。能修复的问题可以通过悬停中的 **Quick Fix…** 或行首的灯泡来修复。`Vector3`、`Mathf.Lerp`、`new float3(...)` 这类 C# 写法，以及 `vec3`、`mix` 这类 GLSL 名称，会改成 HLSL 写法。拼错的名称或 ShaderLab 单词会替换为最接近的那个，未使用的局部变量会被删除。

## 导出与载入 ZIP

- **导出 ZIP**（资源管理器的 **⋯** 菜单）：把整个工作区下载为 ZIP。ZIP 中的路径不含 `Assets/`。
- **加载 ZIP**（资源管理器的 **⋯** 菜单）：选择一个 ZIP，再选择要导入的文件类型。相同路径的文件会被覆盖。

## 用链接或嵌入分享

在工作区中，**复制链接** 和 **复制嵌入** 会把工作区文件压缩进地址，打开的人会得到相同的文件。嵌入默认是只读的；在地址中加上 `embedMode=editable` 可以让工作区嵌入变为可编辑。工作区很大时地址会很长，聊天应用可能会截断，这时请改为发送 ZIP。
