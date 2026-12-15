<div align="center">

<a href="https://uslearn.clerindev.com/zh-cn/">
  <img src="../../apps/site/public/images/og-card.jpg" alt="Unity Shader Web IDE：在浏览器中按编译器的视角阅读 Unity 着色器源码" width="820" />
</a>

<h1>Unity Shader Web IDE</h1>

<p><b>在浏览器中按编译器的视角阅读 Unity 的 URP 与 Core 着色器源码。</b><br />
跨包跳转到定义，显示当前关键字会编译哪些 <code>#if</code> 块，追踪每一条 <code>#include</code>。无需安装。</p>

<p>
  <a href="https://uslearn.clerindev.com/zh-cn/"><b>打开 IDE</b></a> ·
  <a href="https://uslearn.clerindev.com/zh-cn/ide/index/">符号搜索</a> ·
  <a href="https://uslearn.clerindev.com/zh-cn/ide/graph/">include 图谱</a> ·
  <a href="https://uslearn.clerindev.com/zh-cn/ide/workspaces/">工作区</a> ·
  <a href="https://uslearn.clerindev.com/zh-cn/ide/docs/">使用指南</a>
</p>

<p>
  <a href="https://uslearn.clerindev.com/zh-cn/"><img alt="Website" src="https://img.shields.io/website?url=https%3A%2F%2Fuslearn.clerindev.com&label=uslearn.clerindev.com" /></a>
  <img alt="Unity 6000.6" src="https://img.shields.io/badge/Unity-6000.6.11f1-000000?logo=unity&logoColor=white" />
  <img alt="URP and Core 17.6.0" src="https://img.shields.io/badge/URP%20%C2%B7%20Core-17.6.0-2f6fb0" />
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

## 为什么做这个

URP 的着色器代码分散在数百个头文件中。`Lit.shader` 的一个 Pass 就会引入几十个文件，大部分 API 被宏包裹，而 `#pragma multi_compile` 关键字决定了哪些 `#if` 块存在。在 GitHub 或文本编辑器里阅读时，只能靠 grep 找定义，靠猜测判断哪个分支会被编译。

Unity Shader Web IDE 预先索引了 URP、Core 和 Built-in 着色器源码中的所有符号，并像 Unity 一样运行预处理器：按着色器 Pass，带上你选择的关键字和平台 define。你可以从 `LitPassFragment` 用 `F12` 一路跳到 `Core.hlsl`，并看到在某个渲染设置下真正被编译的代码。

## 功能

### 像桌面 IDE 一样导航

将鼠标悬停在函数、结构体、宏或变量上，可以看到签名、声明上方的注释，以及定义所在的文件和行。`F12`（或 `Ctrl`+单击）可以跳转到定义，即使它在另一个包里；`Alt+←` 返回。大纲列出文件中所有的函数、结构体和宏。

<img src="../../apps/site/public/images/ide-help/editor-hover.webp" alt="悬停在函数上会显示签名和定义位置" width="720" />

### 只突出关键字会编译的代码

着色器在每种关键字组合下的编译结果都不同。选择一个材质预设，或逐个打开关键字，不会被编译的 `#if` 块就会变淡。`.hlsl` 头文件在包含它的着色器 Pass 中分析（`LitForwardPass.hlsl` → `Lit.shader` 的 ForwardLit Pass），因此头文件的关键字也是正确的。

**渲染环境**的用法与 URP Asset 检视面板相同：选择平台（D3D11、Vulkan、Metal…）、渲染路径（Forward、Forward+、Deferred）以及阴影级联、SSAO、贴花等设置，IDE 就会打开 Unity 会打开的关键字和 define。

<img src="../../apps/site/public/images/ide-help/inactive-code.webp" alt="当前关键字不会编译的 #if 块被弱化显示" width="720" />

### 追踪每一条 include

**图谱**把一个文件放在中间：右边是它包含的文件，左边是包含它的文件，每一步一列。切换到**整体结构**视图可以排布着色器能到达的所有文件，也可以只看某一个 Pass。右键单击文件并选择**显示到此文件的路径**，就能回答"这个头文件为什么会被引入？"。

<img src="../../apps/site/public/images/ide-help/graph.webp" alt="以 Lit.shader 为中心的 include 图谱" width="720" />

### 搜索约 12,000 个符号

**索引**可以搜索 URP、Core 和 Built-in 包中的函数、宏、变量、结构体、常量缓冲区和字段，并按种类、包和文件类型筛选。单击结果会打开对应的行，重要符号还有带说明的专属页面。

<img src="../../apps/site/public/images/ide-help/index.webp" alt="符号搜索结果" width="720" />

### 在工作区中编写自己的着色器

**工作区**是浏览器中的虚拟 `Assets/` 文件夹。包含 URP 头文件后，悬停、跳转到定义和关键字分析都照常工作，输入时还有补全和参数提示。可以同时保留多个工作区，从 URP Unlit 模板开始，或把包中的着色器复制进来，并以 ZIP 导入或导出全部内容。文件保存在你的浏览器中（IndexedDB），不会上传到任何地方。

<img src="../../apps/site/public/images/ide-help/workspaces.webp" alt="在工作区中编辑着色器" width="720" />

### 其他

- **分享代码位置**：*复制链接*会复制包含文件和行的地址；*复制嵌入代码*会复制只显示所选行的 `<iframe>` 代码。
- **10 种语言**：English、한국어、日本語、简体中文、繁體中文、Русский、Français、Español、Português (Brasil)、Deutsch。
- **手机也能用**：布局会适应窄屏。
- **无需登录或安装**：一切都在浏览器中运行。分析器运行在 Web Worker 中，编辑器不会卡顿。

## 着色器源码

网站一次只展示一个 Unity 版本的源码，取自编辑器内置包，未作修改。

| 包 | 版本 | IDE 中的路径 |
|---|---|---|
| Universal RP (`com.unity.render-pipelines.universal`) | 17.6.0 | `Packages/com.unity.render-pipelines.universal/…` |
| URP Config (`com.unity.render-pipelines.universal-config`) | 17.6.0 | `Packages/com.unity.render-pipelines.universal-config/…` |
| Core RP (`com.unity.render-pipelines.core`) | 17.6.0 | `Packages/com.unity.render-pipelines.core/…` |
| Built-in CGIncludes（旧式 `.cginc`） | Unity 6000.6.11f1 | `<BUILTIN>/…` |

新的 Unity 版本发布后，源码和索引会直接替换为新版本，而不是并存。

## 快捷键

| 按键 | 操作 |
|---|---|
| `F12`、`Ctrl(Cmd)`+单击、`Ctrl(Cmd)+Enter` | 跳转到定义 |
| `Alt+←` / `Alt+→` | 后退 / 前进 |
| `/`、`Ctrl(Cmd)+P` | 搜索文件 |
| `Ctrl(Cmd)+Space` | 补全 |
| `F1`、`Ctrl(Cmd)+Shift+P` | 命令列表 |

全部快捷键和各页面的用法见[使用指南](https://uslearn.clerindev.com/zh-cn/ide/docs/)。

## 局限

- 分析是对 Unity 预处理器和编译器前端的建模，而不是真正的编译器。它只读代码，不会编译或渲染着色器。
- 不显示也不分析 Shader Graph（`.shadergraph`）文件。ShaderLab 块（`Properties`、渲染状态）只做语法着色，不做类型检查。
- 补全和参数提示在工作区中可用；包中的文件是只读的。
- 同时打开多个关键字时，当前文件*之外*的引用是近似结果。编辑器在当前文件中的着色是精确的。

发现定义错误或代码块被错误弱化？请附上文件、行号和关键字[提交 Issue](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues)。

## 参与贡献

欢迎提交缺陷报告、想法、翻译和代码，请使用英语或韩语。

- **先提交 Issue**：[缺陷报告](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=bug_report.yml)或[功能建议](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/issues/new?template=feature_request.yml)。功能建议需等到加上 `accepted` 标签后再提交拉取请求；错别字和翻译可以直接提交拉取请求。
- **拉取请求请提交到默认分支 `main`**。`production` 是已发布的网站，只在部署时更新。
- **可以使用 AI 工具**：请在拉取请求中说明，只做 Issue 所需的最小修改，并遵循 [AGENTS.md](../../AGENTS.md) 中的约定。
- 问题和想法请到 [Discussions](https://github.com/jinhyeonseo01/Unity-Shader-Web-IDE/discussions)，安全问题见 [SECURITY.md](../../SECURITY.md)。

详细说明见 [CONTRIBUTING.md](../../CONTRIBUTING.md)（英文）。

## 开发

环境要求：Node.js 22.18 及以上（或 24.12 及以上），pnpm 11。

```bash
pnpm install
pnpm dev        # http://localhost:4321/ (需要时会先生成着色器索引)
pnpm build      # 在 dist/ 生成静态站点
pnpm verify     # 全部检查，约 3 分钟
```

| 路径 | 内容 |
|---|---|
| `libs/engine/` | 纯 TypeScript 分析器：词法分析 → 预处理（宏展开、Unity Pass 规则、注入的 define）→ 语法分析 → 绑定与类型 → 服务（定义、悬停、语义标记）。索引生成器（Node）和分析 Worker（浏览器）共用 |
| `tools/build-index.mjs` | 从 `Packages/` 生成着色器索引 |
| `apps/site/src/scripts/shader-ide/` | IDE 界面（Astro + Monaco Editor） |
| `apps/site/src/scripts/reference-graph/` | include 图谱 |
| `apps/vscode/docs/` | 基于同一引擎的 VS Code 扩展开发计划（韩语，尚未发布） |
| `Packages/` | Unity 着色器源码（见上方着色器源码表） |

开发文档使用韩语编写，请从 [docs/README.md](../README.md) 和 [docs/architecture/OVERVIEW.md](../architecture/OVERVIEW.md) 开始。

## 致谢与许可

- 本项目的代码和文档版权归 © 2026 Clerin 所有，遵循 [Apache License 2.0](../../LICENSE)。不适用的部分见 [NOTICE](../../NOTICE)。
- [`Packages/`](../../Packages/) 中的着色器源码版权归 © Unity Technologies 所有，遵循各包附带的许可（URP 和 Core 为 [Unity Companion License](https://unity.com/legal/licenses/unity-companion-license)）。收录它们是为了在网站上展示和分析，不适用 Apache License。由它们生成的索引（`release/index-v6/`、`apps/site/public/generated/`）也遵循原始源码的条款。
- 使用 [Astro](https://astro.build/)、[Monaco Editor](https://microsoft.github.io/monaco-editor/) 和 [dagre](https://github.com/dagrejs/dagre) 构建，托管于 Cloudflare Pages。
- Unity 和 Universal Render Pipeline 是 Unity Technologies 的商标。本项目与 Unity Technologies 无关，也未获得其认可。

作者：Clerin（[jinhyeonseo01](https://github.com/jinhyeonseo01)）
