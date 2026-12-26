// Takes the images of the README files, in English, from the packed VSIX.
//
//   pnpm shots:vscode                      all of them, into apps/vscode/images/
//   pnpm shots:vscode -- --only macro,graph
//
// VS Code opens a copy of the oracle's Unity project, which has URP itself,
// with the shaders of images/project. Unity must have opened that project once
// (tools/oracle/unity-project), so that its package cache is there. What each
// image shows is in images/scenes.ts. The icon and the banner are drawn from
// images/*.html afterwards, and `web` is taken from the built site, which has
// to run (pnpm preview --port 4323).
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { downloadAndUnzipVSCode, runVSCodeCommand } from "@vscode/test-electron";
import * as esbuild from "esbuild";
import { launchChrome } from "../../../tools/_lib/headless-chrome.mjs";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));
const version = manifest.engines.vscode.replace(/^\^/, "");
const cachePath = path.join(appDir, ".vscode-test");
const source = path.join(appDir, "../../tools/oracle/unity-project");
const images = path.join(appDir, "images");
const SITE = "http://localhost:4323";
const PORT = 9378;
const SIZE = { width: 1440, height: 860 };
const SCALE = 2;
const TIME_LIMIT_MS = 300_000;

const only = process.argv.includes("--only") ? new Set(process.argv[process.argv.indexOf("--only") + 1].split(",")) : null;
const wanted = (name) => !only || only.has(name);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// On Windows the VS Code CLI runs through a shell, which splits unquoted paths at spaces.
const cliPath = (value) => (process.platform === "win32" && /\s/.test(value) ? `"${value}"` : value);

if (!existsSync(path.join(source, "Library", "PackageCache"))) throw new Error("Open tools/oracle/unity-project with Unity once: its package cache is missing");
mkdirSync(images, { recursive: true });

/** Talks to the window's page, as a browser's developer tools do. */
async function connect() {
  for (let tries = 0; tries < 300; tries++) {
    const targets = await fetch(`http://127.0.0.1:${PORT}/json`).then((answer) => answer.json(), () => []);
    const page = targets.find(({ type, url }) => type === "page" && url.includes("workbench"));
    if (page) {
      const socket = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));
      const waiting = new Map();
      let last = 0;
      socket.onmessage = ({ data }) => {
        const { id, result, error } = JSON.parse(data);
        waiting.get(id)?.(error ? Promise.reject(new Error(error.message)) : result);
        waiting.delete(id);
      };
      return (method, params = {}) => new Promise((resolve) => {
        waiting.set(++last, resolve);
        socket.send(JSON.stringify({ id: last, method, params }));
      });
    }
    await pause(100);
  }
  throw new Error("VS Code did not open");
}

/** Rests the mouse on a word of the editor, for its hover. */
async function pointAt(send, word) {
  const { result } = await send("Runtime.evaluate", { returnByValue: true, expression: `(() => {
    const text = [...document.querySelectorAll(".view-line span span")].filter((each) => each.textContent.includes(${JSON.stringify(word)})).at(-1).firstChild;
    const range = document.createRange();
    range.setStart(text, text.data.indexOf(${JSON.stringify(word)}));
    range.setEnd(text, range.startOffset + ${word.length});
    const box = range.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()` });
  if (!result.value) throw new Error(`${word} is not on the screen`);
  const { x, y } = result.value;
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x - 3, y });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await pause(1_500);
}

async function captureScenes() {
  const temp = mkdtempSync(path.join(os.tmpdir(), "unity-shader-images-"));
  const project = path.join(temp, "CrystalCave");
  let window;
  try {
    for (const folder of ["Assets", "Packages", "ProjectSettings", "Library/PackageCache"]) cpSync(path.join(source, folder), path.join(project, folder), { recursive: true });
    for (const folder of ["Editor", "DefineProbeGenerated"]) rmSync(path.join(project, "Assets", folder), { recursive: true, force: true });
    cpSync(path.join(appDir, "scripts/images/project"), project, { recursive: true });
    const executable = await downloadAndUnzipVSCode({ version, cachePath });
    const user = path.join(temp, "user");
    const extensions = path.join(temp, "extensions");
    await runVSCodeCommand(["--install-extension", cliPath(path.join(appDir, "out", `${manifest.name}-${manifest.version}.vsix`)),
      `--extensions-dir=${cliPath(extensions)}`, `--user-data-dir=${cliPath(user)}`], { version, cachePath });
    mkdirSync(path.join(user, "User"), { recursive: true });
    writeFileSync(path.join(user, "User", "settings.json"), JSON.stringify({
      "window.restoreWindows": "none", "extensions.ignoreRecommendations": true, "editor.minimap.enabled": false, "editor.fontSize": 13,
      "breadcrumbs.enabled": false, "workbench.tips.enabled": false, "editor.hover.delay": 100, "workbench.layoutControl.enabled": false, "editor.stickyScroll.enabled": false, "window.title": "CrystalCave",
    }));

    // An extension of its own sets the scenes: each asks for its picture and waits until it is taken.
    const driver = path.join(temp, "driver");
    mkdirSync(driver);
    const scenes = path.join(driver, "scenes.js");
    await esbuild.build({ absWorkingDir: appDir, entryPoints: ["scripts/images/scenes.ts"], outfile: scenes, bundle: true, platform: "node", format: "cjs", target: "node20", external: ["vscode"] });
    writeFileSync(path.join(driver, "package.json"), JSON.stringify({ name: "images-driver", publisher: "test", version: "0.0.1", engines: manifest.engines, main: "./main.js", activationEvents: ["onStartupFinished"] }));
    writeFileSync(path.join(driver, "main.js"), `
      const { existsSync, writeFileSync } = require("node:fs");
      const file = (name) => ${JSON.stringify(temp + path.sep)} + name;
      const picture = async (name, hover = "", widget = "") => {
        writeFileSync(file("asked"), [name, hover, widget].join("|"));
        while (!existsSync(file(name + ".taken"))) await new Promise((resolve) => setTimeout(resolve, 50));
      };
      exports.activate = () => void require("./scenes.js").scenes(picture)
        .then(() => writeFileSync(file("ended"), ""), (error) => writeFileSync(file("ended"), error.stack));
    `);
    window = spawn(executable, [project, `--extensions-dir=${extensions}`, `--user-data-dir=${user}`, `--extensionDevelopmentPath=${driver}`, "--disable-workspace-trust",
      "--skip-welcome", "--skip-release-notes", "--disable-updates", `--force-device-scale-factor=${SCALE}`, `--remote-debugging-port=${PORT}`, `--window-size=${SIZE.width},${SIZE.height}`], { stdio: "ignore" });
    const send = await connect();
    // A window behind others gets no focus, and VS Code would show no hover in it.
    await send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await send("Emulation.setDeviceMetricsOverride", { ...SIZE, deviceScaleFactor: SCALE, mobile: false });

    const started = Date.now();
    const asked = path.join(temp, "asked");
    while (!existsSync(path.join(temp, "ended"))) {
      if (Date.now() - started > TIME_LIMIT_MS) throw new Error("The scenes took too long");
      await pause(50);
      const [name, hover, widget] = existsSync(asked) ? readFileSync(asked, "utf8").split("|") : "";
      if (!name) continue;
      rmSync(asked);
      if (wanted(name)) {
        if (hover) await pointAt(send, hover);
        const shows = hover ? ".monaco-hover:not(.hidden) .hover-contents" : widget;
        if (shows && !(await send("Runtime.evaluate", { returnByValue: true, expression: `!!document.querySelector(${JSON.stringify(shows)})` })).result.value) throw new Error(`${name}: ${shows} is not shown`);
        // The window of an extension under development says so in its title.
        await send("Runtime.evaluate", { expression: `for (const each of document.querySelectorAll(".command-center .search-label")) each.textContent = each.textContent.replace("[Extension Development Host] ", "")` });
        const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 88 });
        writeFileSync(path.join(images, `${name}.webp`), Buffer.from(data, "base64"));
        console.log(`[shots:vscode] ${name}`);
      }
      writeFileSync(path.join(temp, `${name}.taken`), "");
    }
    const error = readFileSync(path.join(temp, "ended"), "utf8");
    if (error) throw new Error(error);
  } finally {
    window?.kill();
    await pause(1_500);
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

/** The web version with a header of URP: a hover, dimmed code and the analyzer. */
async function captureSite(chrome) {
  const page = await chrome.newPage({ ...SIZE, deviceScaleFactor: SCALE });
  await page.goto(`${SITE}/ide/?file=${encodeURIComponent("Packages/com.unity.render-pipelines.universal/Shaders/LitForwardPass.hlsl")}&line=194`);
  await page.waitFor(`document.querySelector(".monaco-editor .view-line")`, 30_000);
  await page.evaluate(`document.querySelector("[data-ide-side-view-button=analyzer]").click()`);
  await page.sleep(5_000);
  await pointAt(page.call, "GetVertexPositionInputs");
  await page.screenshot(path.join(images, "web.webp"), { quality: 88 });
  await page.close();
  console.log("[shots:vscode] web");
}

/** The icon of the listing and the image on top of the READMEs. */
async function drawPages() {
  const chrome = await launchChrome();
  try {
    if (wanted("web")) await captureSite(chrome);
    for (const [name, file, size, options] of [
      ["icon", "icon.png", { width: 256, height: 256 }, { format: "png", quality: undefined }],
      ["banner", "banner.webp", { width: 1280, height: 640, deviceScaleFactor: 2 }, {}],
    ]) {
      if (!wanted(name)) continue;
      const page = await chrome.newPage(size);
      await page.goto(pathToFileURL(path.join(appDir, "scripts/images", `${name}.html`)).href);
      await page.sleep(500);
      // Without this, Chrome puts white behind a page that has no background.
      await page.call("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
      await page.screenshot(path.join(images, file), options);
      await page.close();
      console.log(`[shots:vscode] ${name}`);
    }
  } finally {
    await chrome.close();
  }
}

if (!only || [...only].some((name) => !["icon", "banner", "web"].includes(name))) await captureScenes();
await drawPages();
