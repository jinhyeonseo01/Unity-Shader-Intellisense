// Captures the IDE help-doc screenshots (R8, 2026-11-27).
//
//   pnpm build && pnpm preview          (or any running site)
//   pnpm shots:help                      all shots
//   pnpm shots:help -- --only layout,analyzer --base http://localhost:4323
//
// Writes apps/site/public/images/ide-help/<name>.webp. One English set serves the
// docs in every language. Each shot runs in a
// fresh browser context (empty storage), so the IDE starts from defaults.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./_lib/headless-chrome.mjs";
import { getLocaleInfo } from "../apps/site/src/lib/locale-codes.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "apps/site/public/images/ide-help");
const SHOT_LOCALE = "en";

function parseArgs(argv) {
  const args = { base: "http://localhost:4323", only: null };
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i + 1];
    if (argv[i] === "--base") args.base = value.replace(/\/+$/, "");
    if (argv[i] === "--only") args.only = new Set(value.split(","));
  }
  return args;
}

const LIT_FORWARD = "Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl";
const prefix = (locale) => {
  const { prefix: localePrefix } = getLocaleInfo(locale);
  return localePrefix ? `/${localePrefix}` : "";
};
const ideUrl = (locale, page = "", query = "") => `${prefix(locale)}/ide/${page}${query ? `?${query}` : ""}`;
const fileQuery = (fileId, line) => `file=${encodeURIComponent(fileId)}${line ? `&line=${line}` : ""}`;

// Page helpers, evaluated in the page.
const HELPERS = String.raw`
window.__shots = {
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  rect(selector, pad = 0) {
    const el = typeof selector === "string" ? document.querySelector(selector) : selector;
    if (!el) throw new Error("no element: " + selector);
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.left - pad), y: Math.max(0, r.top - pad), width: r.width + pad * 2, height: r.height + pad * 2 };
  },
  union(...rects) {
    const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
    const right = Math.max(...rects.map((r) => r.x + r.width)), bottom = Math.max(...rects.map((r) => r.y + r.height));
    return { x, y, width: right - x, height: bottom - y };
  },
  token(text) {
    const spans = [...document.querySelectorAll(".monaco-editor .view-line span span")];
    const span = spans.find((s) => s.textContent === text);
    if (!span) return null;
    const r = span.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  setInput(selector, value) {
    const input = document.querySelector(selector);
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  },
  /** Numbered callouts for the layout tour: [n, selector, dx, dy, ox, oy]. */
  mark(items) {
    const layer = document.createElement("div");
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99999";
    for (const [n, selector, dx = 0.5, dy = 0.5, ox = 0, oy = 0] of items) {
      const el = document.querySelector(selector);
      if (!el) throw new Error("mark: no element " + selector);
      const b = el.getBoundingClientRect();
      const r = { left: b.left + ox, top: b.top + oy, width: b.width, height: b.height };
      const badge = document.createElement("div");
      badge.textContent = String(n);
      badge.style.cssText = [
        "position:absolute", "width:26px", "height:26px", "border-radius:50%",
        "background:#f5a524", "color:#1e1e1e", "font:700 14px/26px 'Noto Sans Variable',sans-serif", "text-align:center",
        "box-shadow:0 0 0 3px rgba(30,30,30,.85),0 4px 10px rgba(0,0,0,.5)",
        "left:" + (r.left + r.width * dx - 13) + "px", "top:" + (r.top + r.height * dy - 13) + "px",
      ].join(";");
      layer.appendChild(badge);
    }
    document.body.appendChild(layer);
  },
};
true`;

// A small sample project for the Workspaces shot (written for these docs).
const SAMPLE_WORKSPACE_FILES = [
  {
    path: "Assets/Shaders/ToonLighting.hlsl",
    source: `#ifndef MY_TOON_LIGHTING_INCLUDED
#define MY_TOON_LIGHTING_INCLUDED

#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

// Banded main-light diffuse: ndotl snapped to a few steps.
half3 ToonDiffuse(float3 positionWS, half3 normalWS, half steps)
{
    Light mainLight = GetMainLight(TransformWorldToShadowCoord(positionWS));
    half ndotl = saturate(dot(normalWS, mainLight.direction));
    half banded = floor(ndotl * steps) / steps;
    return mainLight.color * banded * mainLight.shadowAttenuation;
}

#endif
`,
  },
  {
    path: "Assets/Shaders/MyToon.shader",
    source: `Shader "Custom/MyToon"
{
    Properties
    {
        _BaseColor ("Base Color", Color) = (1, 1, 1, 1)
        _Steps ("Steps", Range(1, 8)) = 3
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode" = "UniversalForward" }

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ToonLighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _Steps;
            CBUFFER_END

            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct Varyings { float4 positionCS : SV_POSITION; float3 positionWS : TEXCOORD0; half3 normalWS : TEXCOORD1; };

            Varyings Vert(Attributes input)
            {
                Varyings output;
                output.positionWS = TransformObjectToWorld(input.positionOS.xyz);
                output.positionCS = TransformWorldToHClip(output.positionWS);
                output.normalWS = TransformObjectToWorldNormal(input.normalOS);
                return output;
            }

            half4 Frag(Varyings input) : SV_Target
            {
                half3 lighting = ToonDiffuse(input.positionWS, normalize(input.normalWS), _Steps);
                return half4(_BaseColor.rgb * lighting, _BaseColor.a);
            }
            ENDHLSL
        }
    }
}
`,
  },
];

/** Runs in the page: replaces the stored workspaces with one sample workspace. */
function seedWorkspace(key, files) {
  const shader = files.find((file) => file.path.endsWith(".shader"));
  localStorage.setItem(key, JSON.stringify({
    version: 3,
    activeWorkspaceId: "sample",
    workspaces: [{
      id: "sample",
      name: "Toon Sample",
      updatedAt: new Date().toISOString(),
      lastOpenFileId: shader.path,
      rootPath: "Assets",
      selectedFolderPath: "Assets/Shaders",
      folders: ["Assets", "Assets/Shaders"],
      collapsedFolderPaths: [],
      files,
    }],
  }));
  return true;
}

async function openIde(page, url) {
  await page.goto(url);
  await page.evaluate(HELPERS);
  await page.waitFor(`document.querySelector('[data-ide-page-docs]')`);
  await page.waitFor(`!document.querySelector('.shader-ide-loading:not([hidden])')`, 30000).catch(() => {});
  await page.sleep(1200);
}

async function openFile(page, locale, fileId, line) {
  await openIde(page, ideUrl(locale, "", fileQuery(fileId, line)));
  await page.waitFor(`document.querySelector('.monaco-editor .view-line')`);
  await page.sleep(2500); // analysis + semantic colors
}

const SHOTS = [
  {
    name: "layout",
    viewport: { width: 1680, height: 900 },
    async run(page, locale) {
      // Fresh storage: the side panel shows Files (the default view).
      await openFile(page, locale, LIT_FORWARD, 60);
      await page.evaluate(`(() => {
        const links = [...document.querySelectorAll('[data-ide-feature-nav] a, [data-ide-feature-nav] button')];
        links.at(-1).setAttribute('data-shot-last-nav', '');
        return true;
      })()`);
      await page.evaluate(`__shots.mark([
        [1, '[data-shot-last-nav]', 1, 0.5, 22, 0],
        [2, '[data-ide-side-view-button=files]', 1, 0.5, 14, 0],
        [3, '[data-ide-side-view-button=analyzer]', 1, 0.5, 14, 0],
        [4, '[data-ide-files-panel]', 0.6, 0.32],
        [5, '[data-ide-mode-select]', 1, 0.5, 24, 0],
        [6, '.monaco-editor', 0.62, 0.5],
        [7, '.shader-ide-zoom', 0, 0.5, -18, 0],
      ]); true`);
      return null;
    },
  },
  {
    name: "files-filter",
    viewport: { width: 1280, height: 800 },
    scale: 2,
    async run(page, locale) {
      await openIde(page, ideUrl(locale));
      await page.evaluate(`document.querySelector('[data-ide-files-filter-toggle]')?.click(); true`);
      await page.sleep(400);
      await page.evaluate(`__shots.setInput('[data-ide-files-search]', 'Lighting'); true`);
      await page.sleep(900);
      return page.evaluate(`(() => { const r = __shots.rect('.shader-ide-files-panel, [data-ide-files-panel]'); return { ...r, height: Math.min(r.height, 560) }; })()`);
    },
  },
  {
    name: "editor-hover",
    viewport: { width: 1280, height: 800 },
    scale: 1.5,
    async run(page, locale) {
      await openFile(page, locale, LIT_FORWARD, 175);
      const point = await page.evaluate(`__shots.token('GetVertexPositionInputs')`);
      if (!point) throw new Error("token not found");
      await page.mouseMove(point.x, point.y);
      await page.sleep(2200);
      return page.evaluate(`(() => {
        const editor = __shots.rect('.monaco-editor');
        const hoverEl = document.querySelector('.monaco-hover:not(.hidden)');
        if (!hoverEl) throw new Error('no hover');
        const hover = __shots.rect(hoverEl, 14);
        const py = ${point.y};
        const top = Math.max(editor.y, Math.min(hover.y, py - 70));
        const bottom = Math.min(editor.y + editor.height, Math.max(hover.y + hover.height, py + 70));
        const right = Math.min(window.innerWidth, Math.max(hover.x + hover.width, editor.x + 760));
        return { x: editor.x, y: top, width: right - editor.x, height: bottom - top };
      })()`);
    },
  },
  {
    name: "analyzer",
    viewport: { width: 1440, height: 900 },
    scale: 2,
    async run(page, locale) {
      await openFile(page, locale, LIT_FORWARD, 1);
      await page.evaluate(`document.querySelector('[data-ide-side-view-button=analyzer]').click(); true`);
      await page.sleep(1500);
      return page.evaluate(`__shots.rect('[data-ide-tool-host]')`);
    },
  },
  {
    name: "keywords",
    viewport: { width: 1440, height: 900 },
    scale: 2,
    async run(page, locale) {
      await openFile(page, locale, LIT_FORWARD, 1);
      await page.evaluate(`document.querySelector('[data-ide-side-view-button=analyzer]').click(); true`);
      await page.sleep(2200);
      // Scroll so the keyword search and the first groups fill the panel.
      await page.evaluate(`(() => {
        const body = document.querySelector('[data-ide-tool-body]');
        const target = body.querySelector('[data-ide-highlight-settings-macro-search]').closest('div');
        body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
        return true;
      })()`);
      await page.sleep(500);
      return page.evaluate(`__shots.rect('[data-ide-tool-host]')`);
    },
  },
  {
    name: "inactive-code",
    viewport: { width: 1280, height: 800 },
    async run(page, locale) {
      await openFile(page, locale, LIT_FORWARD, 1);
      return page.evaluate(`(() => { const r = __shots.rect('.monaco-editor'); return { x: r.x, y: r.y, width: Math.min(r.width - 90, 820), height: 430 }; })()`);
    },
  },
  {
    name: "display",
    viewport: { width: 1440, height: 900 },
    scale: 2,
    async run(page, locale) {
      await openFile(page, locale, LIT_FORWARD, 1);
      await page.evaluate(`document.querySelector('[data-ide-side-view-button=display]').click(); true`);
      await page.sleep(1200);
      return page.evaluate(`(() => { const r = __shots.rect('[data-ide-tool-host]'); return { ...r, height: Math.min(r.height, 640) }; })()`);
    },
  },
  {
    name: "index",
    viewport: { width: 1440, height: 860 },
    async run(page, locale) {
      await openIde(page, ideUrl(locale, "index/"));
      await page.waitFor(`document.querySelector('[data-ide-index-search]')`);
      await page.sleep(2500);
      await page.evaluate(`__shots.setInput('[data-ide-index-search]', 'GetMainLight'); true`);
      await page.sleep(2000);
      return page.evaluate(`(() => { const r = __shots.rect('[data-ide-page-index]'); return { ...r, height: 520 }; })()`);
    },
  },
  {
    name: "graph",
    viewport: { width: 1440, height: 860 },
    async run(page, locale) {
      // The neighbourhood of Lit.shader, fitted on load; the first file is selected.
      await openIde(page, ideUrl(locale, "graph/", fileQuery("Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader")));
      await page.waitFor(`document.querySelector('[data-ide-graph-root] .shader-refgraph-node')`);
      await page.sleep(1500);
      return page.evaluate(`__shots.rect('[data-ide-page-graph]')`);
    },
  },
  {
    name: "workspaces",
    viewport: { width: 1440, height: 860 },
    async run(page, locale) {
      // Learn the storage key, then seed it from a page that does not run the
      // IDE (the IDE could write its own state back while unloading).
      await openIde(page, ideUrl(locale, "workspaces/"));
      const key = await page.evaluate(`"shader-ide.virtual-workspace:" + (document.querySelector("[data-viewer-version]")?.dataset.viewerVersion || "")`);
      if (key.endsWith(":")) throw new Error("viewer version not found");
      await page.goto("/robots.txt");
      await page.evaluate(`(${seedWorkspace.toString()})(${JSON.stringify(key)}, ${JSON.stringify(SAMPLE_WORKSPACE_FILES)})`);
      await openIde(page, ideUrl(locale, "workspaces/"));
      await page.waitFor(`document.querySelector('.monaco-editor .view-line')`);
      await page.evaluate(`(() => {
        const row = [...document.querySelectorAll('[data-ide-files-panel] button, [data-ide-files-panel] [role=treeitem]')]
          .find((el) => el.textContent.trim().startsWith('MyToon.shader'));
        row?.click();
        return true;
      })()`);
      await page.sleep(3000);
      return null;
    },
  },
  {
    name: "mobile",
    viewport: { width: 390, height: 844, mobile: true },
    scale: 2,
    async run(page, locale) {
      await openFile(page, locale, LIT_FORWARD, 30);
      return null;
    },
  },
];

const args = parseArgs(process.argv.slice(2));
const chrome = await launchChrome();
let failures = 0;
try {
  const locale = SHOT_LOCALE;
  for (const shot of SHOTS) {
    if (args.only && !args.only.has(shot.name)) continue;
    const file = path.join(OUT_DIR, `${shot.name}.webp`);
    const page = await chrome.newPage({
      width: shot.viewport.width,
      height: shot.viewport.height,
      mobile: !!shot.viewport.mobile,
      deviceScaleFactor: shot.scale ?? 1,
    });
    try {
      const urlBase = args.base;
      const proxy = {
        ...page,
        goto: (url) => page.goto(url.startsWith("http") ? url : `${urlBase}${url}`),
      };
      const clip = await shot.run(proxy, locale);
      const rounded = clip
        ? {
            x: Math.round(clip.x),
            y: Math.round(clip.y),
            width: Math.round(clip.width),
            height: Math.round(clip.height),
          }
        : null;
      await page.screenshot(file, { clip: rounded, format: "webp", quality: 86 });
      console.log(`ok   ${shot.name}`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL ${shot.name}: ${error.message}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await chrome.close();
}
process.exitCode = failures ? 1 : 0;
