<div align="center">

<a href="https://uslearn.clerindev.com/zh-cn/">
  <img src="../../apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE：在浏览器中按编译器的视角阅读 Unity 着色器源码" width="820" />
</a>

<h1>Unity Shader IntelliSense</h1>

<p><b>按编译器的视角阅读和编写 Unity 着色器。</b><br />
跨 URP 与 Core 跳转到定义，显示当前关键字会编译哪些 <code>#if</code> 块，追踪每一条 <code>#include</code>。<br />
在浏览器中用 <b>Unity Shader Web IDE</b>，在自己的项目中用 <b>VS Code 扩展</b>。</p>

<p>
  <a href="https://uslearn.clerindev.com/zh-cn/"><b>打开 Web IDE</b></a> ·
  <a href="#vs-code-扩展"><b>安装到 VS Code</b></a> ·
  <a href="https://uslearn.clerindev.com/zh-cn/ide/docs/">使用指南</a> ·
  <a href="https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml">报告缺陷</a>
</p>

<!-- 🚧 扩展发布时：把 "in development" 徽章换成 VS Code Marketplace 的版本、安装量徽章和 Open VSX 的下载量徽章。 -->
<p>
  <a href="https://uslearn.clerindev.com/zh-cn/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="VS Code extension: in development" src="https://img.shields.io/badge/VS%20Code%20extension-in%20development-lightgrey" />
  <img alt="Unity 6000.7" src="https://img.shields.io/badge/Unity-6000.7.0f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.7.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.7.0-2f6fb0" />
  <img alt="10 languages" src="https://img.shields.io/badge/UI-10%20languages-6f42c1" />
  <a href="../../LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue" /></a>
</p>

<p>
  <a href="../../README.md">English</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.ja.md">日本語</a> ·
  <b>简体中文</b>
</p>

</div>

---

URP 的着色器代码分散在数百个头文件中。`Lit.shader` 的一个 Pass 就会引入几十个文件，大部分 API 被宏包裹，而 `#pragma multi_compile` 关键字决定了哪些 `#if` 块存在。在普通文本编辑器里，只能靠 grep 找定义，靠猜测判断哪个分支会被编译，错误要等 Unity 编译时才知道。

Unity Shader IntelliSense 按 Unity 编译着色器的方式来分析它们：一次一个着色器 Pass，带上真实渲染设置的关键字和平台 define。同一个引擎驱动两个工具。

| | 🌐 Unity Shader Web IDE | 🧩 Shader IntelliSense for Unity |
|---|---|---|
| **用途** | 阅读和学习 Unity 的着色器源码 | 在自己的 Unity 项目中编写着色器 |
| **在哪里** | 浏览器，无需安装 | VS Code（Marketplace、Open VSX）及其他 LSP 编辑器 |
| **Unity 版本** | 最新：Unity 6000.7，URP 与 Core 17.7.0 | 项目使用的版本 |
| **关键字** | 自己选择：材质预设、渲染环境 | 从项目中读取，并可在其上预览 |
| **获取** | [uslearn.clerindev.com](https://uslearn.clerindev.com/zh-cn/) | [安装](#安装) 🚧 *尚未发布* |

## 亮点

- 🎯 **像 Unity 一样编译**：每个着色器 Pass 是一个分析单元，平台、阶段和目标 define 是在 Unity 中实测的值。变淡的块就是不会被编译的块。
- 🔑 **理解关键字**：打开一个材质预设、一项 URP 设置或一个关键字，被编译的代码也随之改变。
- 🧭 **随处跳转到定义**：穿过宏和 `#include`，从你的 Pass 一直到 Core 内部。
- 🕸️ **追踪每一条 include**：一张回答"这个头文件为什么会被引入？"的图谱。
- 🩺 **输入时就发现错误**：Unity 编译器会报告的 HLSL 错误，以及 `Vector3` → `float3` 这类 C# 习惯的修正。
- ✅ **与 Unity 对照**：预处理结果会与 Unity 预处理器的实际输出进行比对检查。

## 快速开始

**在浏览器中**，无需安装：

1. 打开 [uslearn.clerindev.com](https://uslearn.clerindev.com/zh-cn/)，在 **Files** 中选择一个着色器。
2. 悬停在函数上阅读它，按 `F12` 跳转到定义。
3. 打开 **Analyzer** 并打开关键字，`#if` 块会随之变化。

**在 VS Code 中**：

1. 安装 **Shader IntelliSense for Unity** 🚧 *Marketplace 和 Open VSX 链接在发布时提供*。
2. 打开你的 Unity 项目文件夹（包含 `Assets/` 和 `Packages/` 的文件夹）。
3. 打开一个 `.shader` 或 `.hlsl` 文件。状态栏会显示 Unity 版本和正在分析的 Pass。

## Web IDE

能点着读的 Unity 着色器源码更容易学。[Web IDE](https://uslearn.clerindev.com/zh-cn/) 预先索引了 URP、Core 和 Built-in 源码中的所有符号，其余部分在你的浏览器中分析。

### 像桌面 IDE 一样导航

将鼠标悬停在函数、结构体、宏或变量上，可以看到签名、声明上方的注释，以及定义所在的文件和行。`F12`（或 `Ctrl`+单击）可以跳转到定义，即使它在另一个包里；`Alt+←` 返回。大纲列出文件中所有的函数、结构体和宏。

<img src="../../apps/site/public/images/ide-help/editor-hover.webp" alt="悬停在函数上会显示签名和定义位置" width="720" />

### 只突出关键字会编译的代码

着色器在每种关键字组合下的编译结果都不同。选择一个材质预设，或逐个打开关键字，不会被编译的 `#if` 块就会变淡。`.hlsl` 头文件在包含它的着色器 Pass 中分析（`LitForwardPass.hlsl` → `Lit.shader` 的 ForwardLit Pass），因此头文件的关键字也是正确的。

**渲染环境**的用法与 URP Asset 检视面板相同：选择平台（D3D11、Vulkan、Metal…）、渲染路径（Forward、Forward+、Deferred）以及阴影级联、SSAO、贴花等设置，IDE 就会打开 Unity 会打开的关键字和 define。

<img src="../../apps/site/public/images/ide-help/inactive-code.webp" alt="当前关键字不会编译的 #if 块被弱化显示" width="720" />

### 追踪每一条 include

**图谱**把一个文件放在中间：右边是它包含的文件，左边是包含它的文件，每一步一列。切换到**整体结构**视图可以排布着色器能到达的所有文件，也可以只看某一个 Pass。还可以右键单击文件并选择**显示到此文件的路径**。

<img src="../../apps/site/public/images/ide-help/graph.webp" alt="以 Lit.shader 为中心的 include 图谱" width="720" />

### 搜索约 12,000 个符号

**索引**可以搜索 URP、Core 和 Built-in 包中的函数、宏、变量、结构体、常量缓冲区和字段，并按种类、包和文件类型筛选。单击结果会打开对应的行，重要符号还有带说明的专属页面。

<img src="../../apps/site/public/images/ide-help/index.webp" alt="符号搜索结果" width="720" />

### 在工作区中编写自己的着色器

**工作区**是浏览器中的虚拟 `Assets/` 文件夹。包含 URP 头文件后，悬停、跳转到定义和关键字分析都照常工作，输入时还有补全和参数提示。Unity 编译器会拒绝的代码会被加上下划线，`Vector3`、`Mathf.Lerp` 这类 C# 习惯可以一键改成 HLSL 写法。可以同时保留多个工作区，从 URP Unlit 模板开始，或把包中的着色器复制进来，并以 ZIP 导入或导出全部内容。文件只保存在你的浏览器中（IndexedDB），不会上传到任何地方。

<img src="../../apps/site/public/images/ide-help/workspaces.webp" alt="在工作区中编辑着色器" width="720" />

### 其他

- 🔗 **分享代码位置**：*复制链接*会复制包含文件和行的地址；*复制嵌入代码*会复制只显示所选行的 `<iframe>` 代码。
- 🌍 **10 种语言**：English、한국어、日本語、简体中文、繁體中文、Русский、Français、Español、Português (Brasil)、Deutsch。
- 📱 **手机也能用**：布局会适应窄屏。
- ⚡ **无需登录或安装**：分析器运行在 Web Worker 中，编辑器不会卡顿。

<details>
<summary><b>Web IDE 中的着色器源码</b></summary>

<br />

网站一次只展示一个 Unity 版本的源码，取自编辑器内置包，未作修改。新的 Unity 版本发布后，源码和索引会直接替换为新版本，而不是并存。

| 包 | 版本 | IDE 中的路径 |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.7.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.7.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes（旧式 `.cginc`） | Unity 6000.7.0f1 | `<BUILTIN>/…` |

</details>

<details>
<summary><b>快捷键</b></summary>

<br />

| 按键 | 操作 |
|---|---|
| `F12`、`Ctrl(Cmd)`+单击、`Ctrl(Cmd)+Enter` | 跳转到定义 |
| `Alt+←` / `Alt+→` | 后退 / 前进 |
| `/`、`Ctrl(Cmd)+P` | 搜索文件 |
| `Ctrl(Cmd)+Space` | 补全 |
| `F1`、`Ctrl(Cmd)+Shift+P` | 命令列表 |

全部快捷键和各页面的用法见[使用指南](https://uslearn.clerindev.com/zh-cn/ide/docs/)。

</details>

<details>
<summary><b>Web IDE 的局限</b></summary>

<br />

- 不显示也不分析 Shader Graph（`.shadergraph`）文件。ShaderLab 块（`Properties`、渲染状态）只做语法着色，不做类型检查。
- 补全、参数提示和问题提示在工作区中可用；包中的文件是只读的。
- 同时打开多个关键字时，当前文件*之外*的引用是近似结果。编辑器在当前文件中的着色是精确的。

</details>

## VS Code 扩展

> [!NOTE]
> 扩展尚未发布。本节按照 [`apps/vscode/docs/`](../../apps/vscode/docs/README.md)（韩语）中的计划介绍它的首个版本。🚧 标记的是发布时再填写的内容：链接、ID、版本和截图。

着色器是否正确，取决于你项目的 Unity 版本、包和设置。**Shader IntelliSense for Unity** 从你打开的项目中读取这三者，并在你编写时提供帮助：自动添加 include 的补全、覆盖所有变体的诊断，以及 ShaderLab、HLSL 与材质之间的关联。

🚧 *截图：带有悬停、变淡代码和状态栏上下文的着色器。*

### 安装

1. 从 VS Code Marketplace 🚧 *链接* 安装 **Shader IntelliSense for Unity**；VSCodium、Cursor 等 VS Code 衍生版可从 Open VSX 🚧 *链接* 安装。也可以在终端中运行 `code --install-extension clerin.shader-intellisense-for-unity` 🚧 *ID 为暂定名*。
2. 打开你的 Unity 项目文件夹。
3. 打开任意 `.shader`、`.hlsl`、`.cginc` 或 `.compute` 文件。

扩展会找到项目的 Unity 版本和为它安装的编辑器，并读取 `Packages/packages-lock.json` 来找到项目使用的包文件。它不复制也不打包任何东西，只读取你电脑上已有的文件。如果找不到编辑器，请设置 `unityShader.editorPath`。不是 Unity 项目的文件夹（例如只有 `.hlsl` 文件的文件夹）会以独立模式打开：你选择一个 Unity 版本，关键字像 Web IDE 一样从预设中选择。

环境要求：VS Code 🚧 *最低版本*，以及受支持的 Unity 版本（见下方*支持的 Unity 版本*）。

### 你的项目，你的变体

状态栏显示项目（Unity 与 URP 版本）和上下文（宿主着色器 › Pass · 平台 · 质量等级）。在该上下文中不会被编译的代码会变淡，悬停时会告诉你哪些关键字能打开它。即使在变淡的块中，补全和悬停也会以能编译该块的设置继续工作。

- **关键字视图**：从项目设置开始；勾选关键字即可预览，不会改动项目。
- **保存时检查所有变体**：只在其他变体中出现的错误会连同条件一起报告："仅在 `_NORMALMAP` 时"。
- **变体报告**：每个 Pass 会编译多少个变体，以及产生它们的关键字组。

### 边输入边补全

成员（`light.`）、类型、语义、`#pragma`、include 路径、ShaderLab 块和代码片段。

- **include 之前就能补全**：URP 与 Core 的全部函数在 include 之前就会出现在候选中；选中后会在合适的位置添加通常应包含的头文件（是 `Lighting.hlsl`，而不是恰好声明它的文件）。
- **被关键字关闭的符号**：已经 include 但被编译排除的符号，会标注"仅在 `_ADDITIONAL_LIGHTS` 时"，而不是再添加 include。

🚧 *动画：补全 `GetMainLight` 时添加 `#include "…/Lighting.hlsl"`。*

### 诊断与快速修复

- **HLSL**：未知类型、分量数不对的构造函数、没有匹配重载的调用、类型不支持的分量重组（swizzle）、被悄悄截断的向量。
- **Unity 开发者的习惯**：`Vector3` → `float3`、`Mathf.Lerp` → `lerp`、`Time.time` → `_Time.y`，都附带快速修复。
- **ShaderLab 与 HLSL 一起检查**：没有对应 `UnityPerMaterial` 变量的属性、没有 `shader_feature` 的 `[Toggle(_KW)]`、破坏 SRP Batcher 兼容性的 Pass。
- **Unity 的真实错误**：有了 [Unity 桥接](#unity-桥接-可选)，Unity 的编译错误会出现在同一个问题列表中。

### 导航、阅读与查看

- **导航**：跨包跳转到定义、查找引用、重命名、调用层次结构、大纲、`Ctrl+T` 查找任意符号，以及连说明也能搜索的 **查找符号**。
- **更丰富的悬停**：签名、注释、重要符号的说明，以及宏在当前设置下的展开结果。内嵌提示会显示 `real3` 背后的实际类型，以及每个 `#endif` 结束的条件。
- **ShaderLab 与材质**：悬停属性即可看到它对应的 HLSL 变量，从 `UsePass` 和 `Fallback` 跳转到它们指向的着色器，查看使用某个着色器的材质。
- **Unity Shader 侧边栏**：上下文、关键字、渲染环境、include 层次结构和着色器库（项目中的包，只读）。
- **编辑器标签页**：include 图谱（与 Web IDE 相同的图谱）、符号详情、变体报告，以及显示编译器实际收到的代码的只读文档"预处理结果"。

🚧 *截图：侧边栏和 include 图谱标签页。*

### Unity 桥接 (可选)

有些信息只有 Unity 编辑器知道：运行时设置的全局关键字、所选材质的关键字，以及真实的编译错误。一个小型编辑器包会把它们发送给扩展。在 Unity 中打开 **Package Manager → + → Add package from git URL** 并输入：

```
https://github.com/jinhyeonseo01/Unity-Shader-Intellisense.git?path=/unity-bridge#vscode-vX.Y.Z
```

🚧 *`vscode-vX.Y.Z` 替换为已发布的标签；之后可能也会上架 OpenUPM。*

### 其他编辑器

语言服务器是一个独立的程序，也会发布到 npm，因此 Neovim、Zed、Helix 等 LSP 编辑器也能使用。🚧 *包名和配置示例在发布时提供。*

<details>
<summary><b>支持的 Unity 版本</b></summary>

<br />

| 支持 | Unity | 可用功能 |
|---|---|---|
| 一级 | 最新的 Unity 6 正式版和最新的 LTS 🚧 *版本在发布时确定* | 全部：在该 Unity 版本中实测的 define、完整的渲染环境模型 |
| 二级 | 其他 Unity 6 版本、2022.3 LTS | 定义、悬停、补全和弱化显示；define 取自最接近的实测版本；模型不认识的设置会被略过 |
| 不支持 | 更早的版本 | 可以运行，但不保证准确性 |

有了 Unity 桥接，无论哪个等级，扩展都会直接从你的编辑器获取 define。

</details>

<details>
<summary><b>设置</b> 🚧 <i>暂定名称</i></summary>

<br />

| 设置 | 默认值 | 作用 |
|---|---|---|
| `unityShader.editorPath` | 自动查找 | Unity 编辑器的安装位置 |
| `unityShader.platform` | `auto` | 分析着色器所用的图形 API 与构建目标；`auto` 为 Unity 编辑器绘制所用的 API |
| `unityShader.inactiveCode.opacity` | `0.5` | 非活动代码的弱化程度 |
| `unityShader.diagnostics.variants` | `onSave` | 检查所有变体：`off`、`onSave` 或 `background` |
| `unityShader.diagnostics.unresolved` | `warning` | 找不到声明的名称的严重级别 |
| `unityShader.completion.autoInclude` | `true` | 在候选中显示尚未 include 的符号，并添加 include |
| `unityShader.preview.scope` | `shader` | 关键字预览按着色器文件生效，或对整个项目生效 |
| `unityShader.index.enabled` | `true` | 项目索引（包和 `Assets/`） |

</details>

<details>
<summary><b>命令</b> 🚧 <i>暂定名称</i></summary>

<br />

| 命令 | 作用 |
|---|---|
| Unity Shader: Find Symbol | 搜索所有符号，包括说明 |
| Unity Shader: Show Include Graph | 打开当前文件的 include 图谱 |
| Unity Shader: Open Preprocessed Output | 显示当前上下文中编译器收到的代码 |
| Unity Shader: Show Variant Report | 当前着色器的变体和关键字组 |
| Unity Shader: Select Pass | 选择分析头文件时所用的宿主着色器和 Pass |

</details>

<details>
<summary><b>扩展的局限</b></summary>

<br />

- Shader Graph：只分析用 **View Generated Shader** 打开的生成着色器（Unity 会把它写到 `Temp/`）。
- HDRP 文件支持定义、悬停和补全，但没有渲染环境模型。
- 没有 HLSL 格式化工具。

</details>

## 工作原理

```mermaid
flowchart LR
  P["Unity 包<br/>(Packages/)"] --> G["索引生成器<br/>(tools/)"]
  G --> W["🌐 Web IDE"]
  E["分析引擎<br/>(libs/engine)"] --> G
  E --> K["分析 Worker<br/>(浏览器)"] --> W
  E --> S["语言服务器<br/>(libs/language-server)"]
  U["你的 Unity 项目<br/>Assets/ + 包缓存"] --> S
  S --> V["🧩 VS Code"]
  S --> O["Neovim · Zed · Helix"]
  B["Unity 桥接<br/>(可选)"] -.-> S
```

引擎是不使用浏览器或 Node API 的纯 TypeScript：词法分析 → 预处理（宏展开、Unity Pass 规则、注入的 define）→ HLSL 与 ShaderLab 语法分析 → 绑定与类型 → 语言服务。Web IDE 用预先生成的索引回答大部分问题，其余由 Web Worker 中的引擎回答；扩展在语言服务器中运行同一个引擎，处理你项目中的文件。

## 常见问题

<details>
<summary><b>这是 Unity 的着色器编译器吗？</b></summary>

<br />

不是。它是对 Unity 预处理器和编译器前端的建模，只读代码，不会编译或渲染着色器。预处理结果会与 Unity 的实际输出对照检查；在扩展中，Unity 桥接还会加入 Unity 的真实编译错误。

</details>

<details>
<summary><b>我的代码会离开我的电脑吗？</b></summary>

<br />

不会。Web IDE 的工作区保存在你的浏览器中（IndexedDB），不会上传。扩展在本地读取你的项目，不向任何地方发送数据，也没有遥测。

</details>

<details>
<summary><b>支持哪些渲染管线和 Unity 版本？</b></summary>

<br />

URP 以及内置渲染管线（Built-in）的 include。Web IDE 只展示最新的一个 Unity 版本。扩展跟随你项目的 Unity 版本（见 [VS Code 扩展](#vs-code-扩展)中的*支持的 Unity 版本*），HDRP 文件也支持定义、悬停和补全，但没有渲染环境模型。

</details>

<details>
<summary><b>某个块变淡了，但它在我的项目里能编译。</b></summary>

<br />

在 Web IDE 中，请检查 **Analyzer** 中的关键字和渲染环境，它们可能与你的项目不同。如果设置一致仍然不对，或者扩展在使用项目设置时也判断错误，请附上文件、行号和关键字[提交 Issue](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)。

</details>

## 参与贡献

欢迎提交缺陷报告、想法、翻译和代码，请使用英语或韩语。

- **先提交 Issue**：[缺陷报告](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=bug_report.yml)或[功能建议](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/issues/new?template=feature_request.yml)，并注明是 Web IDE 还是扩展。功能建议需等到加上 `accepted` 标签后再提交拉取请求；错别字和翻译可以直接提交拉取请求。
- **拉取请求请提交到默认分支 `main`**。`production` 是已发布的网站，只在部署时更新。
- **可以使用 AI 工具**：请在拉取请求中说明，只做 Issue 所需的最小修改，并遵循 [AGENTS.md](../../AGENTS.md) 中的约定。
- 问题和想法请到 [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/discussions)，安全问题见 [SECURITY.md](../../SECURITY.md)。

详细说明见 [CONTRIBUTING.md](../../CONTRIBUTING.md)（英文）。

## 开发

环境要求：Node.js 22.18 及以上（或 24.12 及以上），pnpm 11。仓库是一个 pnpm workspace，请在根目录运行命令。

```bash
pnpm install
pnpm dev        # 在 http://localhost:4321/ 运行 Web IDE (需要时会先生成着色器索引)
pnpm build      # 在 dist/ 生成静态站点
pnpm typecheck  # 先单独检查引擎，再检查全部类型
pnpm test:core  # 分析器测试
pnpm verify     # 全部检查，约 3 分钟
```

🚧 *扩展的构建、调试（`F5`）和打包命令。*

| 路径 | 内容 |
|---|---|
| `libs/engine/` | 分析引擎（`@clerin/shader-engine`） |
| `libs/language-server/` | 语言服务器：LSP 适配层、调度器和项目上下文。也发布到 npm |
| `libs/include-graph/` | Web IDE 与扩展共用的 include 图谱 |
| `apps/site/` | Web IDE（`@clerin/shader-site`），Astro + Monaco Editor |
| `apps/vscode/` | VS Code 扩展：客户端、Webview、TextMate 语法、测试用项目，以及 `docs/` 中的开发计划（韩语） |
| `unity-bridge/` | Unity 编辑器桥接（C#，UPM 包） |
| `tools/` | 着色器索引生成器、检查和 Unity 预言机（oracle）工具 |
| `Packages/` | Web IDE 展示的 Unity 着色器源码 |
| `release/index-v6/` | 网站部署使用的着色器索引（用 `pnpm release:index` 生成） |

发布：Web IDE 从 `production` 分支部署，并打 `vX.Y.Z` 标签。扩展从 `main` 上的 `vscode-vX.Y.Z` 标签发布，同一个 VSIX 同时发布到 VS Code Marketplace 和 Open VSX。

开发文档使用韩语编写，请从 [docs/README.md](../README.md) 和 [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md) 开始。

## 许可与致谢

- 本项目的代码和文档版权归 © 2026 Clerin 所有，遵循 [Apache License 2.0](../../LICENSE)。不适用的部分见 [NOTICE](../../NOTICE)。
- [`Packages/`](../../Packages/) 中的着色器源码版权归 © Unity Technologies 所有，遵循各包附带的许可（URP 和 Core 为 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)）。收录它们是为了在网站上展示和分析，不适用 Apache License。由它们生成的索引（`release/index-v6/`、`apps/site/public/generated/`）也遵循原始源码的条款。扩展不包含这些源码，而是读取你自己项目中的副本。
- Web IDE 使用 [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/) 和 [dagre](https://github.com/dagrejs/dagre) 构建，托管于 Cloudflare Pages。
- Unity 和 Universal Render Pipeline 是 Unity Technologies 的商标，IntelliSense 是 Microsoft 的商标。本项目与这两家公司无关，也未获得其认可。

<div align="center">

作者：Clerin（[jinhyeonseo01](https://github.com/jinhyeonseo01)）· 如果它对你有帮助，点个 ⭐ 能让更多人找到它。

</div>
