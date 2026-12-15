// Renders the site's social preview card (og:image, 1200×630) from the real IDE.
//
//   pnpm build && pnpm preview          (or any running site)
//   pnpm shots:og                        → apps/site/public/images/og-card.jpg
//   pnpm shots:og -- --base http://localhost:4323
//
// Step 1 captures the editor with a hover open (English UI); step 2 lays that
// capture into a card page and screenshots the card. The card names no Unity
// minor version, so a package update does not make it stale.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchChrome } from "./_lib/headless-chrome.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_FILE = path.join(ROOT, "apps/site/public/images/og-card.jpg");
const CARD = { width: 1200, height: 630 };
const FILE_ID = "Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl";
const LINE = 160;
// Near the left edge, so the whole hover box fits in the card.
const HOVER_TOKEN = "LitPassVertex";

function parseArgs(argv) {
  const args = { base: "http://localhost:4323" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--base") args.base = argv[i + 1].replace(/\/+$/, "");
  }
  return args;
}

async function captureEditor(chrome, base, file) {
  const page = await chrome.newPage({ width: 1280, height: 1000, deviceScaleFactor: 2 });
  try {
    await page.goto(`${base}/ide/?file=${encodeURIComponent(FILE_ID)}&line=${LINE}`);
    await page.waitFor(`document.querySelector('.monaco-editor .view-line')`, 30000);
    await page.waitFor(`!document.querySelector('.shader-ide-loading:not([hidden])')`, 30000).catch(() => {});
    await page.sleep(3000); // analysis + semantic colors
    const point = await page.evaluate(`(() => {
      const span = [...document.querySelectorAll('.monaco-editor .view-line span span')]
        .find((s) => s.textContent === ${JSON.stringify(HOVER_TOKEN)});
      if (!span) return null;
      const r = span.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!point) throw new Error(`token not found: ${HOVER_TOKEN}`);
    await page.mouseMove(point.x, point.y);
    await page.sleep(2200);
    const clip = await page.evaluate(`(() => {
      const editor = document.querySelector('.monaco-editor').getBoundingClientRect();
      const hover = document.querySelector('.monaco-hover:not(.hidden)')?.getBoundingClientRect();
      if (!hover) throw new Error('no hover');
      const top = Math.max(editor.top, Math.min(hover.top, ${point.y}) - 24);
      return { x: editor.left, y: top, width: Math.min(760, editor.width), height: Math.min(430, editor.bottom - top - 20) };
    })()`);
    await page.screenshot(file, { clip, format: "png" });
  } finally {
    await page.close();
  }
}

function cardHtml(editorPng) {
  const shot = `data:image/png;base64,${fs.readFileSync(editorPng).toString("base64")}`;
  const chips = ["Go to definition", "Hover & references", "Keyword variants", "Workspaces"];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: ${CARD.width}px; height: ${CARD.height}px; overflow: hidden; font-family: "Segoe UI", "Inter", system-ui, sans-serif;
    background: radial-gradient(900px 520px at 88% 18%, #1d3a5f 0%, transparent 60%), radial-gradient(700px 500px at 0% 100%, #10283f 0%, transparent 65%), #0d1117; color: #e6edf3; }
  .text { position: absolute; left: 64px; top: 70px; width: 470px; }
  .eyebrow { font: 600 20px/1 Consolas, "Cascadia Mono", monospace; color: #7ab7ff; letter-spacing: .02em; }
  h1 { margin-top: 26px; font-size: 68px; line-height: 1.02; font-weight: 750; letter-spacing: -0.02em; }
  h1 span { color: #7ab7ff; }
  p { margin-top: 26px; font-size: 24px; line-height: 1.4; color: #b4c0cc; }
  ul { list-style: none; padding: 0; margin-top: 34px; display: flex; flex-wrap: wrap; gap: 10px; }
  li { font-size: 18px; padding: 8px 14px; border-radius: 999px; background: #18263a; border: 1px solid #2b4466; color: #cfe3ff; }
  .window { position: absolute; left: 575px; top: 92px; width: 700px; border-radius: 14px; overflow: hidden;
    background: #1e1e1e; border: 1px solid #30363d; box-shadow: 0 30px 80px rgba(0,0,0,.55); }
  .bar { height: 38px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #181818; border-bottom: 1px solid #2b2b2b;
    font: 15px Consolas, monospace; color: #9aa4ad; }
  .dot { width: 11px; height: 11px; border-radius: 50%; background: #3a3f45; }
  .bar b { margin-left: 10px; font-weight: 400; }
  .window img { display: block; width: 760px; }
  .url { position: absolute; left: 64px; bottom: 44px; font: 18px Consolas, monospace; color: #6e7b88; }
</style></head><body>
  <div class="text">
    <div class="eyebrow">Unity 6 · URP · HLSL</div>
    <h1>Unity Shader<br><span>Web IDE</span></h1>
    <p>Read Unity's shader source in the browser, the way the compiler sees it.</p>
    <ul>${chips.map((chip) => `<li>${chip}</li>`).join("")}</ul>
  </div>
  <div class="window">
    <div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><b>${FILE_ID.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</b></div>
    <img src="${shot}" alt="">
  </div>
</body></html>`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "og-card-"));
  const chrome = await launchChrome();
  try {
    const editorPng = path.join(tmp, "editor.png");
    await captureEditor(chrome, args.base, editorPng);
    const cardFile = path.join(tmp, "card.html");
    fs.writeFileSync(cardFile, cardHtml(editorPng));
    const page = await chrome.newPage({ ...CARD, deviceScaleFactor: 1 });
    try {
      await page.goto(pathToFileURL(cardFile).href);
      await page.sleep(400);
      await page.screenshot(OUT_FILE, { format: "jpeg", quality: 88 });
    } finally {
      await page.close();
    }
    console.log(`[shots:og] wrote ${path.relative(ROOT, OUT_FILE)} (${Math.round(fs.statSync(OUT_FILE).size / 1024)} KiB)`);
  } finally {
    await chrome.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
