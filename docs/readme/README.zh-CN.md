# Shader IntelliSense for Unity

<img src="../../apps/vscode/images/banner.webp" alt="Shader IntelliSense for Unity：在 Visual Studio Code 中编写 ShaderLab、HLSL 和 Cg" width="100%" />

[English](../../README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **简体中文**

把 [ShaderlabVSCode](https://assetstore.unity.com/packages/tools/utilities/shaderlabvscode-94653) 的便利带入下一代，把 [Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) 的着色器预处理再推进一步，全部装进一个扩展。而且免费、开源。

**着色器真正的代码，要到预处理之后才会显现。** Shader IntelliSense for Unity 会完全按照 Unity 的编译方式展开 `#include`、`#if` 和宏。打开一个关键字，它启用的代码立刻变亮；把鼠标放在宏上，就能看到它实际变成什么；整个 Pass 的预处理结果就在源码旁边，逐行对应。

它了解你项目的 Unity 版本、包、URP 资产和材质，一个 Pass、一个关键字的差别都不会放过。错误以 Unity 的两个编译器 FXC 和 DXC 是否接受为准。

<img src="https://github.com/user-attachments/assets/ca006807-5fb1-498b-bf7d-532f5ae7ce10" alt="在 VS Code 中的演示：include 图、未启用的行变暗的着色器代码，以及着色器面板" width="100%" />

[网页版](https://uslearn.clerindev.com/zh-cn/) · [讨论](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) · [报告缺陷](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)

## 快速开始

### 1. 安装扩展

**[从 Visual Studio Code Marketplace 安装 →](https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity)**

在终端中：`code --install-extension clerin.shader-intellisense-for-unity`。

VSCodium、Cursor 等其他版本可从 [Open VSX](https://open-vsx.org/extension/clerin/shader-intellisense-for-unity) 获取：在扩展视图中搜索并安装。如需用文件安装，请下载[最新发布版](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/releases/latest)中的 `.vsix` 文件，然后在命令面板（`Ctrl+Shift+P`）中运行 **扩展: 从 VSIX 安装...**。

### 2. 打开 Unity 项目

在 VS Code 中选择 **文件 > 打开文件夹**，打开包含 `Assets/` 和 `Packages/` 的文件夹。不需要任何设置。状态栏显示**着色器索引已就绪**后，打开着色器即可使用。

### 3. 安装 Unity 包（可选）

它会连接正在运行的 Unity 编辑器：在 Unity 中双击着色器会用 VS Code 打开，选中的材质和 Unity 编译器的错误也会显示在 VS Code 中。其他功能不装这个包也都能用。

1. 在 Unity 中打开 **Window > Package Manager**，选择 **+ > Install package from git URL**。
2. 粘贴下面的 URL 并安装：

   ```text
   https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge
   ```

## 系统要求

- VS Code 1.106 及以上
- Unity 6000.7 及以上，Unity 包也一样。更早的项目也能打开，但会按 Unity 6000.7 分析

## 功能

> [!TIP]
> 下面的图片把**着色器**面板放在了右侧。打开辅助侧边栏（`Ctrl+Alt+B`）并选择 **Unity Shader** 选项卡，面板就会显示在那里；关闭后，面板会回到左侧。

### 自动补全

为 URP、Core 和你自己头文件中的所有函数、宏和类型提供建议，尚未 include 的也包括在内：选中后会自动加入所需的 `#include`。成员和 swizzle、语义、`#pragma` 指令、ShaderLab 命令，以及 C# 字符串中的属性名和关键字名同样可以补全。

<img src="../../apps/vscode/images/completion.webp" alt="补全 SampleSceneDepth 时提示会加入 DeclareDepthTexture.hlsl" width="100%" />

### 悬停预览

把鼠标放在名称上，即可看到签名、说明和声明位置。对于宏，还能看到它在这个 Pass 中实际变成什么。

<img src="../../apps/vscode/images/macro.webp" alt="SAMPLE_TEXTURE2D 的悬停：说明以及它展开成的 SampleBias 调用" width="100%" />

### 关键字预览

可以在面板中、`#pragma` 行尾，或在它启用的 `#if` 处打开关键字。变暗的代码、悬停、补全和错误都会随之改变。关键字从你的 URP 资产、质量级别和材质的状态开始，预览绝不会修改项目。

<img src="../../apps/vscode/images/keywords.webp" alt="#pragma 行末显示的关键字状态，以及开启被跳过的 #if 分支的开关" width="100%" />

### 预处理结果

把所有 `#include`、`#if` 和宏展开后，在源码旁边打开编译器读到的整个 Pass，并与源码逐行对应。可以比较两个 Pass 或两组关键字。

<img src="../../apps/vscode/images/preprocessed.webp" alt="左边是 Crystal.shader，右边是预处理后的 ForwardLit Pass" width="100%" />

### 变体（Variants）检查

找出屏幕上看不到的错误。保存时会检查你的材质所用的关键字组合，以及逐个切换关键字的抽样，只在某个组合中出现的错误会连同该组合一起报告。变体报告列出检查过的组合，以及每个 Pass 编译的变体数量。

<img src="../../apps/vscode/images/variants.webp" alt="变体报告：开启 _ADDITIONAL_LIGHTS 后有一个函数没有声明" width="100%" />

### 错误检查

无需等待 Unity，输入时就能看到错误。判断的依据是 Unity 的两个编译器 FXC 和 DXC 是否拒绝：只要其中一个接受，就不会标为错误。

- **名称和类型**：未知的名称、没有重载能接受的调用、不匹配的值、被悄悄截断的向量、对只读对象的写入
- **声明**：重复声明或在作用域之外使用的名称，不能搭配的寄存器、修饰符和元素类型
- **着色器阶段**：顶点函数中的 `clip`、`SV_Target9`、缺少的语义、会执行的代码中越界的索引，以及几何、外壳和域函数的声明
- **Unity**：与 HLSL 变量不匹配或没有对应变量的属性

其中许多可以用快速修复改正：拼错的名称、未使用的变量、`Vector3` 和 `Mathf.Lerp` 这类 C# 习惯、`mix`、`vec3`、`fixed4` 等 GLSL 和旧版 Cg 的名称，以及属性缺少的变量声明。

<img src="../../apps/vscode/images/diagnostics.webp" alt="提示 Mathf.Lerp 是 C# 写法、HLSL 写作 lerp 的诊断及其快速修复" width="100%" />

### 计算与光线追踪

`.compute`、`.raytrace` 和 `.urtshader` 文件会连同 Unity 加入的宏，作为一个完整的程序来分析。内核可以像 Pass 一样在面板中选择，每个内核都使用自己 `#pragma kernel` 行中的宏。`[numthreads]`、有效负载、语义以及该阶段没有的函数也会检查。

### 格式化

**格式化文档**和**格式化选定内容**会整理缩进、运算符两侧的空格、行尾和连续空行。对齐、大括号和宏保持原样。最多保留几个连续空行可以在设置中指定。预处理结果打开时也已格式化。

### 代码导航

转到定义、查找引用、重命名和调用层次结构可以穿过宏，一直进入 URP 和 Core。`UsePass`、`Fallback` 以及 C# 字符串中的着色器、属性和关键字名称也能跳转到对应的着色器。重命名关键字时，会先显示将要更改的位置，并同时修改材质和 C# 字符串。重命名纹理时，它的采样器以及 `_ST`、`_TexelSize`、`_HDR` 变量也会一起改名。

### Include 图

查看某个头文件为什么会被引入，可以针对一个 Pass 或整个项目。

<img src="../../apps/vscode/images/graph.webp" alt="以 RealtimeLights.hlsl 为中心的 include 图" width="100%" />

### 符号浏览器

在项目及其包中搜索名称和说明，查看所有定义、重载和引用。

<img src="../../apps/vscode/images/symbols.webp" alt="符号浏览器显示 GetMainLight 的 13 个定义" width="100%" />

### 着色器模板

从 18 种可直接编译的文件开始：URP、用 Cg 编写的内置管线、光线追踪、计算着色器和 include 文件。

<img src="../../apps/vscode/images/new-shader.webp" alt="新建着色器：内置管线、光线追踪和计算模板" width="100%" />

### 仪表板

项目状态、按主题整理的 Unity 主要着色器、图、符号和设置都在一个标签页中。在侧边栏顶部的**仪表板**中可以打开它，或直接打开其中某一页。

<img src="../../apps/vscode/images/dashboard.webp" alt="项目的仪表板" width="100%" />

### 连接 Unity

以上功能都不需要运行 Unity。一个可选的、仅用于编辑器的包会补充只有运行中的编辑器才知道的内容：选中的材质、尚未保存的设置，以及 Unity 着色器编译器的错误。安装方法见[快速开始](#快速开始)。

### AI 工具

Claude Code、Codex、Cursor 等 AI 工具在编写着色器时可以查询同一套分析，得到符合当前项目的答案，而不是凭记忆作答：

- 某个名称在已安装的 URP 版本中的签名和 `#include`
- 每个 Pass 和内核的问题，包括只在其他关键字下出现的问题
- 属性和关键字在着色器、C# 和材质中的使用位置
- 新着色器的模板，以及装有 Unity 包并打开 Unity 时编译器给出的结果

在 Claude Code 中这样安装：

```text
/plugin marketplace add https://uslearn.clerindev.com/plugin/marketplace.json
/plugin install shader-intellisense@clerin
```

安装后，每次编辑着色器都会检查，结束工作前还会检查所有改动过的着色器。

其他工具可将它注册为 MCP 服务器：[设置方法](../../apps/cli/plugin/README.md)（英文）。

需要 Node.js 22 或更高版本，不装 VS Code 扩展也能用。着色器能否编译仍以 Unity 为准。

## 与其他工具对比

| | 本扩展 | [Omni Shader Tools](https://marketplace.visualstudio.com/items?itemName=amlovey.amlovey-omnishader-vsc) | [Unity Shader](https://marketplace.visualstudio.com/items?itemName=ashiqi.UnityShader) | [ShaderLabFormatter](https://marketplace.visualstudio.com/items?itemName=LiteFeel.shaderlabformatter) | [JetBrains Rider](https://www.jetbrains.com/help/rider/Enabling-shader-keywords.html) |
|---|:---:|:---:|:---:|:---:|:---:|
| 补全与悬停 | ✅ | ✅ (完整补全需付费) | ✅ | — | ✅ |
| 转到定义 | ✅ | 付费 | ✅ | — | ✅ |
| 查找引用 | ✅ | 付费 | ✅ | — | ✅ |
| 重命名 | ✅ | 付费 | ✅ | — | ✅ |
| 错误与警告 | ✅ | 付费 | 未使用的名称、变体数量 | — | ✅ |
| 格式化 | ✅ | 付费 | ✅ | ✅ | ✅ |
| 未激活的 `#if` 分支变灰 | ✅ | 付费 | — | — | ✅ |
| 开关关键字 | ✅ | 付费 (用注释指定) | — | — | ✅ |
| **从项目的 URP 设置和材质读取关键字** | ✅ | — | — | — | — |
| **整个 Pass 的预处理结果** | ✅ | — | — | — | — |
| **找出只在其他关键字组合中出现的错误** | ✅ | — | — | — | — |
| **光线追踪着色器 (`.raytrace`、`.urtshader`)** | ✅ | — | — | — | — |
| **按着色器阶段检查错误 (如顶点函数中的 `clip`)** | ✅ | — | — | — | — |
| **与 Unity 的 FXC、DXC 编译器对照过的错误检查** | ✅ | — | — | — | — |
| **改正 GLSL、Cg 和 C# 名称的快速修复** | ✅ | — | — | — | — |
| **项目的 include 图** | ✅ | — | — | — | — |
| C# 字符串中的着色器、属性和关键字名称 | ✅ | — | — | — | 部分 |
| 计算着色器 (`.compute`) | ✅ | ✅ | 补全、语法高亮 | — | ✅ |
| 移动端性能提示 | — | — | ✅ | — | — |
| 着色器单步调试 | — | — | — | — | ✅ (Windows) |
| 价格 | 免费、开源 | 免费，更多功能需付费 | 免费、开源 | 免费、开源 | 付费，非商业用途免费 |

根据 2026 年 12 月 29 日和 31 日查阅的各工具官方文档整理。**付费**表示仅付费版提供，`—` 表示其文档未提及。如有错误或变化，请[提交 issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues)。

## 如果你用过 ShaderlabVSCode 或 Rider

| 你熟悉的功能 | 在这里 |
|---|---|
| ShaderLab 和 HLSL 的补全与悬停 | 答案来自对 Pass 的分析：按参数类型选择重载，按真实类型列出成员，名称来自项目真正使用的包 |
| 转到定义 | 可以穿过宏，也可以从 `UsePass`、`Fallback` 和 C# 字符串中的名称跳转 |
| 选择用哪个着色器来读头文件 | 任何着色器的任何 Pass 都可以作为 `.hlsl` 文件的上下文，即使它还没有 include 该文件 |
| 开启关键字 | 从项目的 URP 设置和材质开始。预览不会改动项目，并且可以保存、分享和重置 |
| 未激活代码变灰 | 每个被跳过的分支都会说明由哪些关键字开启，在其中仍然可以悬停、补全和转到定义 |
| 预处理后的代码 | 宏的展开在悬停中显示，整个 Pass 的结果与源码逐行对应 |
| 编辑器中的错误提示 | 还会检查类型、寄存器、语义以及各着色器阶段允许的内容，并以 Unity 的编译器是否接受为准 |
| （以前没有） | 只在其他关键字组合中出现的错误，会连同那个组合一起报告 |

## 网页版

**[uslearn.clerindev.com](https://uslearn.clerindev.com/zh-cn/)** 在浏览器中运行同一个引擎，对象是 Unity 6000.7 的着色器源码（URP 和 Core 17.7.0、内置 CGIncludes）。无需安装，也无需登录。适合阅读和学习 Unity 的着色器、在可编辑的工作区里做试验，或把某一行代码发给别人。

<img src="../../apps/vscode/images/web.webp" alt="网页版：LitForwardPass.hlsl 中的悬停，旁边是 Pass 和渲染环境" width="100%" />

| | 🧩 VS Code 扩展 | 🌐 网页版 |
|---|---|---|
| **用途** | 在自己的项目中编写着色器 | 阅读和学习 Unity 的着色器源码 |
| **Unity 版本** | 项目所用的版本，6000.7 及以上 | 最新：Unity 6000.7.1f1 |
| **关键字** | 从项目读取，并在其上预览 | 自己选择：材质预设、渲染环境 |
| **你的文件** | 留在你的磁盘上 | 浏览器中的工作区，需要时可导出 ZIP |
| **仅此处有** | 变体检查、预处理结果、材质、C# 字符串、连接 Unity | 代码位置的链接和嵌入、支持手机 |

两者是相通的：点击扩展仪表板上的**网页版**，会在网站上打开你正在看的页面（图、符号，或你正在阅读的 Unity 文件）。你自己文件的名称绝不会出现在地址里。

<details>
<summary><b>网页版中的着色器源码</b></summary>

<br />

网站一次只展示一个 Unity 版本的源码，取自编辑器内置包，未作修改。新的 Unity 版本发布后，源码和索引会直接替换为新版本，而不是并存。

| 包 | 版本 | IDE 中的路径 |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes（旧式 `.cginc`） | Unity 6000.7.1f1 | `<BUILTIN>/…` |

</details>

## 命令与设置

所有命令都在命令面板（`Ctrl+Shift+P`）的 **Unity Shader** 下。在 macOS 上，请用 `Cmd` 代替 `Ctrl`。

| 命令 | 作用 |
|---|---|
| **打开仪表板** | 项目状态、图、符号和设置 |
| **预览关键字...** (`Ctrl+K K`) | 开启或关闭关键字 |
| **重置预览...** (`Ctrl+K Backspace`) | 回到项目本来的状态 |
| **选择宿主 Pass...** | 分析文件时使用的着色器和 Pass |
| **打开预处理结果** | 在源码旁边打开预处理后的 Pass |

<details>
<summary><b>所有命令</b></summary>

<br />

| 命令 | 作用 |
|---|---|
| **打开仪表板** | 项目状态、图、符号和设置 |
| **仪表板设置** | 仪表板的设置页面 |
| **新建着色器...** | 从模板新建文件 |
| **选择宿主 Pass...** | 分析文件时使用的着色器和 Pass |
| **预览关键字...** (`Ctrl+K K`) | 开启或关闭关键字 |
| **预览平台...**, **预览质量级别...**, **选择材质...** | 在该条件下查看着色器 |
| **重置预览...** (`Ctrl+K Backspace`) | 回到项目本来的状态 |
| **将关键字保存为预设...**, **导出保存的关键字...**, **导入保存的关键字...** | 保留预览，或交给别人 |
| **打开预处理结果** | 在源码旁边打开预处理后的 Pass |
| **转到此行的预处理结果** | 在光标所在行的位置打开 |
| **将预处理结果与 Unity 比较** | 与 Unity 对同一个 Pass 的预处理结果并排显示。需要 Unity 包 |
| **显示变体（Variants）报告** | 检查过的组合和变体数量。安装 Unity 包后，可以让 Unity 编译选定的组合 |
| **显示 include 图谱**, **打开符号浏览器**, **查找符号** | 浏览项目及其包 |
| **查找着色器文件** | 按名称或路径查找并打开项目、包和编辑器的着色器文件 |
| **重新打开上次的符号查找** | 用上次的搜索词打开**查找符号** |
| **切换错误和警告的显示** | 在此窗口中隐藏或重新显示扩展报告的问题 |
| **切换未激活代码变暗显示** | 是否让不编译的代码变暗 |
| **选择着色器文件夹的 Unity 版本** | 不是 Unity 项目的文件夹所用的 Unity 版本 |
| **连接 Unity** | 可选 Unity 包的 URL 和安装方法 |
| **重试索引** | 索引失败后重新为项目建立索引 |
| **显示分析状态** | 当前文件是如何分析的，可附在缺陷报告中 |
| **格式化文档**, **格式化选定内容** | 编辑器自带的命令，右键菜单中也有 |

</details>

常用的设置在仪表板的**设置**页面。

<details>
<summary><b>所有设置</b></summary>

<br />

| 设置 | 作用 | 默认值 |
|---|---|---|
| `unityShader.editorPath` | Unity 编辑器的安装文件夹 | 自动查找 |
| `unityShader.platform` | 读取着色器时使用的图形 API 和构建目标 | `auto` |
| `unityShader.completion.autoInclude` | 提供尚未 include 的名称，并加入 include | `true` |
| `unityShader.diagnostics.enabled` | 显示此扩展的错误和警告。着色器面板中的开关可以暂时隐藏它们 | `true` |
| `unityShader.diagnostics.variants` | 何时检查其他关键字组合：`onSave`、`background` 或 `off` | `onSave` |
| `unityShader.diagnostics.unresolved` | 如何报告没有声明的名称 | `warning` |
| `unityShader.inactiveCode.enabled` | 让未激活代码变暗 | `true` |
| `unityShader.inactiveCode.opacity` | 未激活代码的可见程度 | `0.5` |
| `unityShader.inactiveCode.background` | 改用背景色标记未激活代码 | `false` |
| `unityShader.shaderPanel.secondarySideBar` | 辅助侧边栏中显示其选项卡时，在那里显示着色器面板 | `true` |
| `unityShader.inlayHints.keywords` | 在 `#pragma` 行末显示当前开启的关键字 | `true` |
| `unityShader.inlayHints.inactiveBranches` | 开启被跳过分支的关键字 | `project` |
| `unityShader.inlayHints.endif` | 较远的 `#endif` 所结束的条件 | `true` |
| `unityShader.inlayHints.macroTypes` | `real3` 之类的宏所代表的类型 | `false` |
| `unityShader.format.enabled` | 用**格式化文档**和**格式化选定内容**整理着色器文件 | `true` |
| `unityShader.format.generatedCode` | 将预处理结果和 Shader Graph 的代码格式化后显示 | `true` |
| `unityShader.format.maxEmptyLines` | 格式化时最多保留的连续空行数（0 到 2） | `1` |
| `unityShader.csharp.enabled` | C# 字符串中的着色器、关键字和属性名称 | `true` |
| `unityShader.unifiedRayTracingBackend` | `.urtshader` 文件的读取方式：`compute` 或 `hardware` | `compute` |
| `unityShader.standalone.unityVersion` | Unity 项目之外的文件夹和文件所用的 Unity 版本 | `auto` |
| `unityShader.onlyUnityFiles` | 将不属于 Unity 的 `.hlsl` 文件交给其他扩展，便于与其他 HLSL 扩展一起使用 | `false` |
| `unityShader.index.enabled` | 在后台为项目建立索引 | `true` |
| `unityShader.analysis.cacheLimit` | 保留分析结果的内存，每个项目的 MiB 数 | `768` |

</details>

## 故障排查

如果有什么不对，可以检查以下几点：

- 打开仪表板。**主页**会列出项目中缺少的内容（编辑器、包、渲染管线、索引）以及修复方法。
- 如果找不到 Unity 编辑器，请把 `unityShader.editorPath` 设为其安装文件夹。
- 如果提示 URP 或 Core 的名称未知，请用 Unity 打开一次项目，这样 `Library/PackageCache` 中才会有包。
- 如果 `.hlsl` 文件中的名称未知，它可能不是在你预期的 Pass 中读取的。用 **Unity Shader: 选择宿主 Pass...** 选择。
- 如果某段代码变暗，但在你的项目中会编译，请在**着色器**面板中检查 Pass 和关键字，并重置预览。
- 如果悬停或建议出现两次，说明另一个着色器扩展也在响应。请在此工作区中禁用它。
- 仍然不对？仪表板的**设置**页可以打开日志和分析状态。请附上文件、行号和关键字[提交 issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)。

## 限制

- Shader Graph：在 Unity 中打开已安装 Unity 包的项目时，会显示 Unity 由图生成的代码；否则只显示图的属性、关键字和函数。
- HDRP 文件支持转到定义、悬停和补全，但没有渲染环境。
- 不展开表面着色器。
- 并不能找出 Unity 编译器的所有错误：例如多个资源占用同一个寄存器，或整个程序的上限。最终以 Unity 为准。
- 格式化只改动空白：不移动大括号、不拆分长行、不对齐代码。
- 问题消息有英语、韩语和简体中文，其他显示语言下为英语。扩展的其余部分支持 10 种语言。
- 网页版中的包文件是只读的；开启多个关键字时，当前文件以外的引用是近似结果。

## 常见问题

<details>
<summary><b>这是 Unity 的着色器编译器吗？</b></summary>

<br />

不是。它是 Unity 预处理器和编译器前端的模型：只读代码，不编译也不渲染着色器。连接 Unity 后，真正编译器的错误会一并列出。

</details>

<details>
<summary><b>我的代码会离开我的电脑吗？</b></summary>

<br />

不会。扩展只在本地读取你的项目，不向任何地方发送内容，也没有遥测。网页版的工作区保存在你的浏览器中，不会上传。

</details>

<details>
<summary><b>只支持 URP 吗？</b></summary>

<br />

不是。内置管线的 Cg 着色器、计算着色器、光线追踪着色器和你自己的 HLSL 都以同样的方式分析。URP 多一项功能：读取 URP 资源设置的渲染环境。

</details>

## 工作原理

像 `Lighting.hlsl` 这样的头文件，单独看并没有确定的含义：它的内容取决于哪个 Pass 引入了它，以及关键字和平台。因此分析的单位不是文件，而是 **Unity 所编译的一个 Pass**。

### 从源码到答案

```mermaid
flowchart TB
  subgraph IN["决定代码的因素"]
    direction TB
    SRC["着色器和头文件"]
    KEY["关键字<br/>URP 资源、<br/>质量级别、<br/>材质、<br/>你的预览"]
    ENV["Unity 版本、<br/>平台、<br/>着色器目标"]
  end
  IN --> UNIT["① 组成 Pass<br/>HLSLINCLUDE +<br/>程序 +<br/>Unity 的 define"]
  UNIT --> PRE["② 预处理<br/>include、if、<br/>宏"]
  PRE --> PARSE["③ 语法解析<br/>包括正在<br/>输入的代码"]
  PARSE --> BIND["④ 解析名称<br/>和类型<br/>作用域、重载、<br/>成员"]
  BIND --> A["悬停、补全、<br/>导航"]
  BIND --> RULES["⑤ 检查规则<br/>转换、寄存器、<br/>着色器阶段"]
  RULES --> B["错误和<br/>快速修复"]
  PRE --> C["变暗的代码、<br/>预处理结果"]
```

1. **组成 Pass。** 解析 ShaderLab 找到 Pass，并加入 Unity 会注入的 define。
2. **预处理。** 每个标记（token）都记得自己来自哪个文件、哪个位置和哪个宏。因此预处理结果能与源码逐行对应，也能穿过宏进行导航。
3. **语法解析。** 解析器能容忍错误，没写完的一行不会影响文件的其余部分。
4. **解析名称和类型。** 名称按 HLSL 的作用域查找，重载按参数类型选择，而不是靠文字匹配。
5. **检查规则。** 名称和类型都已知的代码，仍然可能无法编译。转换、声明、寄存器、语义和着色器阶段的规则，都来自 Unity 的编译器实际接受的内容。

头文件会在引入它的 Pass 中读取。要换一个 Pass，请使用 **选择宿主 Pass...**。

### 分析有多深

URP Lit 着色器的 Forward Pass 经过预处理后，是来自 102 个文件的约 72,000 个标记。不只是屏幕上的文件，全部内容都会被解析，并确定其中的名称和类型。

| 层次 | 分析所了解的内容 | 能告诉你什么 |
|---|---|---|
| **预处理** | 在这个 Pass、平台和关键字组合下的每一个 `#include`、`#if` 和宏 | 哪些行会编译，宏会变成什么 |
| **语法** | Unity 的两个编译器都能读的 HLSL，包括继承、方法和命名空间 | 缺少的 `;`，即使下一行还没写完 |
| **名称和类型** | 作用域、重载、成员以及每个表达式的类型 | 调用选中的重载、不匹配的值、对只读缓冲区的写入 |
| **阶段** | Unity 为各阶段编译的函数，以及它们能到达的代码 | 顶点函数中的 `clip`、该阶段没有的语义 |
| **流程** | 一定会执行的代码、常量，以及到达输出的值 | 越界的索引、递归、没有写全的位置输出 |
| **变体** | 开启其他关键字的同一个 Pass | 只在 `_ADDITIONAL_LIGHTS` 下出现的错误 |

无法确定时，它不会猜测，而是保持沉默：不会因为未知的类型、无法判断的条件或找不到的 include，就把用到它们的代码标为错误。

### 为什么准确

它不是靠匹配文字，而是为整个 Pass 建立语法树，求出每个表达式的类型，再据此回答。

| 技术 | 作用 |
|---|---|
| **宏展开之后的语法树** | Unity 的着色器用宏来声明。只看写下的文字，`TEXTURE2D(_MainTex);` 和 `CBUFFER_START(UnityPerMaterial)` 并没有说明声明了什么。因此先处理 `#include`、`#if` 和宏，再由专为 Unity 的 HLSL 编写的解析器，用编译器实际得到的代码建立语法树 |
| **遵循 FXC 的预处理器** | Unity 在 Direct3D 上默认使用的 FXC 与标准 C 不同，会先展开 `##` 两侧再拼接。这个预处理器也这样做，所以 URP 用宏拼出的名称与 Unity 中一致 |
| **按转换代价选择重载** | 对调用的每个参数，从完全匹配到向量被截断依次排序，像编译器一样选出最合适的重载。转到定义会到达那一个函数，而不是所有同名函数 |
| **先试后改** | 重命名会先在内存中进行。读到该名称的 Pass 会在相关的关键字下重新分析，并逐一比较所有名称。只要有一个含义会改变，就什么也不改。格式化也同样逐个比较标记 |
| **增量分析** | 编辑之后，预处理从该处之前的某个 `#include` 继续，没有变化的声明不会重新解析。在台式机上，Lit 的 Forward Pass 首次分析约 300 毫秒，编辑后约 20 毫秒 |
| **没有原生代码的引擎** | 纯 TypeScript，没有依赖包。无需安装编译器或 SDK，项目索引和变体检查在单独的线程中运行，不妨碍输入 |

### 一个引擎，三个产品

```mermaid
flowchart LR
  P["你的<br/>Unity 项目"] --> E
  S["Unity<br/>着色器源码"] --> E
  E["⚙️ <b>共用的<br/>分析引擎</b><br/>libs/engine"]
  E --> SV["语言服务器<br/>项目索引、<br/>变体检查"]
  E --> WR["索引生成器、<br/>Web Worker"]
  U["Unity 编辑器<br/>（可选的包）"] -.-> SV
  SV --> X["🧩 VS Code<br/>扩展"]
  SV --> A["🤖 AI 工具<br/>Claude Code、<br/>MCP"]
  WR --> W["🌐 网页版"]
```

三者都运行同一个引擎（`libs/engine`），因此同样的代码在同样的设置下，在任何地方都遵循同样的规则。扩展和 AI 工具还共用语言服务器的代码，AI 工具无需编辑器即可使用它。网页版读取预先生成的索引，其他关键字和你的文件由浏览器中的 Web Worker 分析。

### 与 Unity 对照

define 的值来自在 Unity 中的实测，分析结果会与记录下来的 Unity 自身预处理器的输出进行比对：

- **激活和未激活的行**：在 URP Lit 着色器的 500 多个记录用例中（涵盖不同平台、URP 设置和关键字）全部一致。
- **展开后的代码**：在 Lit、Simple Lit、Complex Lit、Unlit 和 Terrain Lit 的约 50 个记录用例中，除空白和指令外全部一致。
- **错误**：在 Unity 6000.7.1f1 中用 FXC 和 DXC 编译了约 10,000 段小的 HLSL 代码（光线追踪只用 DXC）。能编译的 3,900 段没有一段被标为错误；被拒绝的 6,100 段中，除约 80 段外都会报告。这 80 段连同原因都列在测试中。
- **Unity 自己的着色器**：URP 和 Core 的 Pass 与计算着色器都不会出现错误，这是逐个开启关键字、分析 2,000 多次的结果。

这只涵盖已记录的用例，规则也是根据这些用例编写的，并非所有着色器。如果发现差异，请[告诉我们](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose)。

## 参与贡献

不写代码也可以参与。请使用英语或韩语。

| 你想… | 前往 |
|---|---|
| 报告问题 | [缺陷报告](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new/choose) |
| 建议新功能 | [功能建议](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml) |
| 提问或分享想法 | [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions) |
| 翻译符号说明 | [翻译 Issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/2)：只翻译几条也可以 |
| 提交代码 | [CONTRIBUTING.md](../../CONTRIBUTING.md)（英文）：拉取请求提交到 `main`；新功能需等 Issue 加上 `accepted` 标签 |

可以使用 AI 工具：提交前请自己读一遍，并在拉取请求中说明。安全问题请不要提交 Issue，而是按照 [SECURITY.md](../../SECURITY.md) 处理。

## 开发

环境要求：Node.js 22.18 及以上（或 24.12 及以上），pnpm 11。

```bash
pnpm install
pnpm verify:vscode  # 构建并测试扩展，打包到 apps/vscode/out/
pnpm dev            # 在 http://localhost:4321/ 运行网页版 (需要时会先生成着色器索引)
```

环境搭建和检查见 [CONTRIBUTING.md](../../CONTRIBUTING.md)，仓库结构和代码规则见 [AGENTS.md](../../AGENTS.md)（英文）。开发文档使用韩语编写，请从 [docs/README.md](../README.md) 开始。

## 许可与致谢

- 本项目的代码和文档版权归 © 2026 Clerin 所有，遵循 [Apache License 2.0](../../LICENSE)。不适用的部分见 [NOTICE](../../NOTICE)。
- [`Packages/`](../../Packages/) 中的着色器源码版权归 © Unity Technologies 所有，遵循各包附带的许可（URP 和 Core 为 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)）。收录它们是为了在网站上展示和分析，不适用 Apache License。由它们生成的索引（`release/index-v6/`、`apps/site/public/generated/`）也遵循原始源码的条款。扩展不包含这些源码，而是读取你自己项目中的副本。
- 网页版使用 [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/) 和 [dagre](https://github.com/dagrejs/dagre) 构建，托管于 Cloudflare Pages。
- Unity 和 Universal Render Pipeline 是 Unity Technologies 的商标，IntelliSense 和 Visual Studio Code 是 Microsoft 的商标，JetBrains 和 Rider 是 JetBrains s.r.o. 的商标。本项目与这些公司以及 ShaderlabVSCode 的作者均无关联，也未获得其认可。

<div align="center">

作者：Clerin（[jinhyeonseo01](https://github.com/jinhyeonseo01)）· 如果它对你有帮助，点个 ⭐ 能让更多人找到它。

</div>
