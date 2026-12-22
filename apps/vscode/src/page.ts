// A page of HTML in a view or a tab. The extension makes the whole content as
// text and the page only puts it in, keeps the focus, the scroll positions and
// the open sections, and tells which control was used.
import { randomBytes } from "node:crypto";
import type { Webview } from "vscode";

export type PageMessage = { type: "set"; key: string; value: string | boolean } | { type: "action"; action: string; key: string };

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// `data-key` on a control, button or section names what it is about;
// `data-action` what a button does. `data-focus` takes the focus,
// `data-scroll` names an element that scrolls, and the arrow keys move
// between the buttons of `data-list`. A page with a script of its own can
// set `drawn`, which runs when the content was put in.
const SCRIPT = `
const vscode = acquireVsCodeApi();
const root = document.getElementById("root");
// Kept by VS Code for a page that comes back after it was hidden.
const kept = { focus: null, scroll: {}, open: {}, ...vscode.getState() };
const keep = () => vscode.setState(kept);
const mark = (element) => element && root.contains(element)
  ? [element.tagName, element.id, element.dataset.key, element.dataset.action, element.type === "radio" ? element.value : ""].join("|") : null;
const scrolls = () => [["page", document.scrollingElement], ...[...root.querySelectorAll("[data-scroll]")].map((element) => [element.dataset.scroll, element])];
let drawing = false;
let drawn = () => {};
addEventListener("message", ({ data }) => {
  const focused = root.firstChild ? mark(document.activeElement) : kept.focus;
  const caret = document.activeElement?.selectionStart ?? null;
  drawing = true;
  root.innerHTML = data.html;
  for (const section of root.querySelectorAll("details[data-key]")) section.open = kept.open[section.dataset.key] ?? section.open;
  drawn();
  for (const [name, element] of scrolls()) element.scrollTop = kept.scroll[name] ?? 0;
  const wanted = root.querySelector("[data-focus]") ?? (focused && [...root.querySelectorAll("[id], [data-key], [data-action]")].find((element) => mark(element) === focused));
  wanted?.focus();
  if (caret !== null && wanted?.selectionStart != null) wanted.setSelectionRange(caret, caret);
  requestAnimationFrame(() => { drawing = false; });
});
addEventListener("scroll", () => {
  if (drawing) return;
  for (const [name, element] of scrolls()) kept.scroll[name] = element.scrollTop;
  keep();
}, true);
root.addEventListener("focusin", ({ target }) => { kept.focus = mark(target); keep(); });
root.addEventListener("toggle", ({ target }) => { kept.open[target.dataset.key] = target.open; keep(); }, true);
root.addEventListener("change", ({ target }) => {
  if (target.dataset.key) vscode.postMessage({ type: "set", key: target.dataset.key, value: target.type === "checkbox" ? target.checked : target.value });
});
root.addEventListener("click", ({ target }) => {
  const button = target.closest("button");
  if (button?.dataset.action) vscode.postMessage({ type: "action", action: button.dataset.action, key: button.dataset.key });
});
root.addEventListener("keydown", (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  const list = step && event.target.closest("[data-list]");
  if (!list) return;
  const buttons = [...list.querySelectorAll("button")];
  buttons[buttons.indexOf(event.target) + step]?.focus();
  event.preventDefault();
});
`;
const READY = `vscode.postMessage({ type: "ready" });`;

const STYLE = `
body { padding: 0 12px 12px; color: var(--vscode-foreground); font: var(--vscode-font-size) var(--vscode-font-family); }
p { margin: 6px 0; color: var(--vscode-descriptionForeground); }
select { min-width: 0; padding: 2px; color: var(--vscode-dropdown-foreground); background: var(--vscode-dropdown-background); border: 1px solid var(--vscode-dropdown-border, transparent); }
input { accent-color: var(--vscode-button-background); margin: 2px; }
button { padding: 1px 6px; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: 1px solid var(--vscode-button-border, transparent); cursor: pointer; }
button:hover { background: var(--vscode-button-secondaryHoverBackground); }
:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
`;

export class Page {
  private readonly webview: Webview;
  private ready = false;
  private html = "";
  private sent = "";

  constructor(webview: Webview, style: string, received: (message: PageMessage) => void, script = "") {
    this.webview = webview;
    webview.options = { enableScripts: true, localResourceRoots: [] };
    webview.onDidReceiveMessage((message: PageMessage | { type: "ready" }) => {
      if (message.type !== "ready") return received(message);
      // The page starts empty, also when it comes back after it was hidden.
      this.ready = true;
      this.redraw();
    });
    const nonce = randomBytes(16).toString("base64");
    webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>${STYLE}${style}</style></head><body><div id="root"></div><script nonce="${nonce}">${SCRIPT}${script}${READY}</script></body></html>`;
  }

  draw(html: string): void {
    this.html = html;
    if (!this.ready || html === this.sent) return;
    this.sent = html;
    void this.webview.postMessage({ html });
  }

  /** Put the values back over what the user set on the page. */
  redraw(): void {
    this.sent = "";
    this.draw(this.html);
  }

  /** What is sent to a page that is not shown is lost. */
  hidden(): void {
    this.ready = false;
  }
}
