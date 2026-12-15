// Build-time text (SEO descriptions, the no-JavaScript summary, the intro
// strip under the IDE, help section names). English is complete; other locales fall back
// to it per entry (getSiteText).
import type { SiteText } from "../types";
import { SITE_NAME } from "../../lib/site-config";

export const SITE_TEXT: SiteText = {
  seoTitles: {
    code: `${SITE_NAME} — Unity 6 URP Shader IntelliSense`,
    edit: `Shader Workspace Editor | ${SITE_NAME}`,
    index: `HLSL Symbol Index | ${SITE_NAME}`,
    graph: `Include Graph | ${SITE_NAME}`,
    docs: `Help & Guides | ${SITE_NAME}`,
  },
  seoDescriptions: {
    code: "Unity shader IDE in the browser for the latest Unity 6 URP: shader IntelliSense with go to definition, references, hover and keyword variants as Unity compiles.",
    edit: "Edit your own .shader and .hlsl files against Unity 6 URP/Core in the browser, with the same IntelliSense, folders, ZIP import and export, and share links.",
    index: "Search every HLSL function, struct, macro and variable in the Unity 6 URP/Core shaders and jump to where it is defined.",
    graph: "Follow the #include relationships between Unity 6 URP/Core shader files as an interactive graph.",
    docs: `Guides for the ${SITE_NAME}: the layout, keyword variants, the analyzer, display settings, workspaces and shortcuts.`,
  },
  pageIntros: {
    code: {
      heading: "Read Unity's shader library like an IDE",
      body: "Open any URP, Core or Built-in shader file and move through it the way Unity compiles it: go to definition, find references, read hover info, and switch keywords to see which #if branches stay active.",
      points: ["Go to definition and references across URP, Core and Built-in", "Hover info with types, signatures and doc comments", "Keyword variants, with inactive #if branches dimmed", "Outline, file search and links to a line"],
    },
    edit: {
      heading: "Write shaders in a browser workspace",
      body: "Workspaces give you a virtual Assets folder for .shader and .hlsl files. Include the URP and Core libraries and get the same go to definition, hover, completion and keyword analysis as on the package sources. Your work is saved in the browser.",
      points: ["Templates for URP Unlit, Simple Lit, UI, fullscreen blit, particles and compute", "Several workspaces, with ZIP import and export", "Share a workspace as a link", "Copy package shaders in with Localize To Workspace"],
    },
    index: {
      heading: "Search every HLSL symbol",
      body: "Index searches about 12,000 functions, macros, variables, structs and constant buffers in the URP, Core and Built-in packages. Filter by kind, package and file type, then open the definition at its line.",
      points: ["Search by part of a name, ignoring case", "Filters for kind, package and file type", "Signature, file and line on every result", "Symbol pages for key symbols"],
    },
    graph: {
      heading: "Follow #include relations",
      body: "Graph draws the #include relations around one shader or header: the files it pulls in, or the files that use it. Pick a root, set the direction and depth, and open any node in the editor.",
      points: ["Includes and Included by directions", "Depth control, with repeated includes counted", "Workspace files resolved by the editor's rules", "Open any node's file on the Shaders page"],
    },
    docs: {
      heading: "Guides for every part of the IDE",
      body: "Short guides cover the screen layout, reading and searching code, keyword variants and the analyzer, display settings, workspaces and keyboard shortcuts.",
    },
  },
  noscript: {
    heading: "Unity URP/Core Shader IntelliSense",
    description:
      "This IDE provides Unity 6 URP/Core shader code exploration, definition/reference navigation, workspace editing, and symbol index/graph browsing.",
    filesHeading: "Representative Shader Files",
    routesHeading: "IDE Surfaces",
    routeLabels: {
      code: "Shaders",
      edit: "Workspaces",
      index: "Index",
      graph: "Graph",
      docs: "Documents",
    },
  },
  introPanel: {
    showLabel: "Show intro",
    hideLabel: "Hide intro",
    homeLabel: "Home",
    browserRequirements: "Requires JavaScript and a modern browser.",
    sourceIndexHeading: "Complete Shader Source Index",
    sourceIndexLabel: "Shader Source Index",
    symbolIndexLabel: "HLSL symbol index",
    featureList: [
      "Unity 6 URP/Core shader source browsing",
      "Go to definition, references, and completion",
      "Workspace editing with ZIP import and export",
      "Symbol index and include graph exploration",
    ],
  },
  helpSections: {
    start: "Getting started",
    reading: "Reading code",
    analysis: "Analysis & settings",
    workspace: "Workspaces",
    reference: "Reference",
  },
};
