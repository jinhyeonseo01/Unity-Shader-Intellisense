import type { SiteTextTable } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteTextTable = {
  seoTitles: {
    code: `${SITE_NAME} — Unity 6 URP 着色器 IntelliSense`,
    edit: `着色器工作区编辑器 | ${SITE_NAME}`,
    index: `HLSL 符号索引 | ${SITE_NAME}`,
    graph: `Include 图谱 | ${SITE_NAME}`,
    docs: `帮助与指南 | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "面向最新 Unity 6 URP 的浏览器 Shader（着色器）IDE：借助着色器 IntelliSense 跳转到定义、查找引用、查看悬停信息与关键字变体，结果与 Unity 的编译方式一致。",
    edit: "在浏览器中基于 Unity 6 URP/Core 编辑你自己的 .shader 与 .hlsl 文件，提供同样的 IntelliSense、文件夹、ZIP 导入导出与分享链接。",
    index: "搜索 Unity 6 URP/Core 着色器中的 HLSL 函数、结构体、宏与变量，并直接跳转到定义位置。",
    graph: "以交互式图谱追踪 Unity 6 URP/Core 着色器文件之间的 #include 关系。",
    docs: `${SITE_NAME} 使用指南：界面布局、关键字变体、分析器、显示设置、工作区与快捷键。`,
  },
  pageIntros: {
    code: {
      heading: "像使用 IDE 一样阅读 Unity 着色器库",
      body: "打开任意 URP、Core 或 Built-in 着色器文件，按照 Unity 编译它的方式浏览：跳转到定义、查找引用、查看悬停信息，并切换关键字，看哪些 #if 分支仍然有效。",
      points: ["在 URP、Core 和 Built-in 之间跳转到定义和引用", "显示类型、签名和文档注释的悬停信息", "关键字变体，未生效的 #if 分支变暗显示", "大纲、文件搜索和指向某一行的链接"],
    },
    edit: {
      heading: "在浏览器工作区中编写着色器",
      body: "工作区是一个存放 .shader 和 .hlsl 文件的虚拟 Assets 文件夹。包含 URP 和 Core 库后，跳转到定义、悬停、补全和关键字分析与包源码中一样可用。你的工作保存在浏览器中。",
      points: ["URP Unlit、Simple Lit、UI、全屏 Blit、粒子和计算着色器模板", "多个工作区，支持 ZIP 导入和导出", "以链接分享工作区", "用“复制到工作区”复制包中的着色器"],
    },
    index: {
      heading: "搜索所有 HLSL 符号",
      body: "索引可搜索 URP、Core 和 Built-in 包中约 12,000 个函数、宏、变量、结构体和常量缓冲区。按种类、包和文件类型筛选后，直接打开定义所在的行。",
      points: ["按名称的一部分搜索，不区分大小写", "按种类、包和文件类型筛选", "每条结果显示签名、文件和行号", "重要符号有自己的符号页面"],
    },
    graph: {
      heading: "追踪 #include 关系",
      body: "图谱以一个着色器或头文件为中心绘制 #include 关系：它引入的文件，或使用它的文件。选择根节点，设置方向和深度，并在编辑器中打开任意节点的文件。",
      points: ["包含的文件和被谁包含两个方向", "深度控制，并统计重复的 include", "工作区文件按编辑器的规则解析", "在 Shaders 页面打开任意节点的文件"],
    },
    docs: {
      heading: "IDE 各项功能的指南",
      body: "简短的指南介绍界面布局、阅读和搜索代码、关键字变体与分析器、显示设置、工作区和快捷键。",
    },
  },
  noscript: {
    heading: "Unity URP/Core Shader IntelliSense",
    description:
      "该 IDE 提供 Unity 6 URP/Core 着色器代码浏览、定义/引用跳转、工作区编辑，以及符号索引与关系图浏览。",
    filesHeading: "代表性着色器文件",
    routesHeading: "IDE 页面入口",
    routeLabels: {
      code: "Shaders",
      edit: "工作区",
      index: "索引",
      graph: "图谱",
      docs: "文档",
    },
  },
  introPanel: {
    showLabel: "显示简介",
    hideLabel: "隐藏简介",
    homeLabel: "首页",
    browserRequirements: "需要 JavaScript 与现代浏览器。",
    sourceIndexHeading: "完整着色器源码索引",
    sourceIndexLabel: "着色器源码索引",
    symbolIndexLabel: "HLSL 符号索引",
    featureList: [
      "浏览 Unity 6 URP/Core 着色器源码",
      "定义/引用跳转与自动补全",
      "工作区编辑与 ZIP 导入导出",
      "符号索引与 include 图谱浏览",
    ],
  },
  helpSections: {
    start: "入门",
    reading: "阅读代码",
    analysis: "分析与设置",
    workspace: "工作区",
    reference: "参考",
  },
};
