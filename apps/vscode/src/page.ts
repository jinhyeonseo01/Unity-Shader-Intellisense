// A page of HTML in a view or a tab. The extension makes the whole content as
// text and the page only puts it in, keeps the focus, the scroll positions and
// the open sections, and tells which control was used.
import { randomBytes } from "node:crypto";
import { Uri, type Webview } from "vscode";

export type PageMessage = { type: "set"; key: string; value: string | boolean } | { type: "action"; action: string; key: string };

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// `data-live` on a text box tells each change of its text. `data-of` on an
// element that scrolls says what it lists: another list starts at its top.
// `data-key` on a control, button or section names what it is about;
// `data-action` what a button does. `data-focus` takes the focus,
// `data-scroll` names an element that scrolls, and the arrow keys move
// between the buttons of `data-list`. A section with `data-unkept` is open or
// closed for now, which is not kept. A page with a script of its own can
// set `drawn`, which runs when the content was put in.
const SCRIPT = `
const vscode = acquireVsCodeApi();
const root = document.getElementById("root");
// Kept by VS Code for a page that comes back after it was hidden.
const kept = { focus: null, scroll: {}, open: {}, ...vscode.getState() };
const keep = () => vscode.setState(kept);
const mark = (element) => element && root.contains(element)
  ? [element.tagName, element.id, element.dataset.key, element.dataset.action, element.type === "radio" ? element.value : ""].join("|") : null;
// Each view of a page that has several, named by data-view, has its own scroll position.
const scrolls = () => [["page" + (root.querySelector("[data-view]")?.dataset.view ?? ""), document.scrollingElement], ...[...root.querySelectorAll("[data-scroll]")].map((element) => [element.dataset.scroll, element])];
let drawing = false;
let drawn = () => {};
// What was in the text boxes that are being typed in. An answer to an earlier text must not take back the newer one.
let typed = [];
// While a character is composed the text box must stay as it is.
let composing = false;
let waiting = null;
addEventListener("message", ({ data }) => {
  if (data.html === undefined) return;
  if (composing) waiting = { ...waiting, ...data };
  else draw(data);
});
function draw(data) {
  const focused = root.firstChild ? mark(document.activeElement) : kept.focus;
  const caret = document.activeElement?.selectionStart ?? null;
  const live = document.activeElement?.dataset.live === undefined ? null : document.activeElement.value;
  const lists = new Map(scrolls().map(([name, element]) => [name, element.dataset.of]));
  drawing = true;
  if (data.state !== undefined) { kept.state = data.state; keep(); }
  root.innerHTML = data.html;
  for (const section of root.querySelectorAll("details[data-key]")) section.open = kept.open[section.dataset.key] ?? section.open;
  drawn();
  for (const [name, element] of scrolls()) {
    if (lists.has(name) && lists.get(name) !== element.dataset.of) delete kept.scroll[name];
    element.scrollTop = kept.scroll[name] ?? 0;
  }
  const wanted = root.querySelector("[data-focus]") ?? (focused && [...root.querySelectorAll("[id], [data-key], [data-action]")].find((element) => mark(element) === focused));
  wanted?.focus();
  if (live !== null && wanted?.dataset.live !== undefined) {
    if (typed.includes(wanted.value)) wanted.value = live;
    else typed = [];
  }
  if (caret !== null && wanted?.selectionStart != null) wanted.setSelectionRange(caret, caret);
  const place = data.reveal && document.getElementById(data.reveal);
  if (place) { place.scrollIntoView(); place.focus(); }
  requestAnimationFrame(() => { drawing = false; });
}
const type = (target) => {
  if (target.dataset.live === undefined) return;
  typed = [...typed.slice(-50), target.defaultValue, target.value];
  vscode.postMessage({ type: "set", key: target.dataset.key, value: target.value });
};
root.addEventListener("input", ({ target }) => { if (!composing) type(target); });
root.addEventListener("compositionstart", () => { composing = true; });
root.addEventListener("compositionend", ({ target }) => {
  composing = false;
  type(target);
  if (waiting) draw(waiting);
  waiting = null;
});
addEventListener("scroll", () => {
  if (drawing) return;
  for (const [name, element] of scrolls()) kept.scroll[name] = element.scrollTop;
  keep();
}, true);
root.addEventListener("focusin", ({ target }) => { kept.focus = mark(target); keep(); });
root.addEventListener("toggle", ({ target }) => {
  if (target.dataset.unkept !== undefined) return;
  kept.open[target.dataset.key] = target.open;
  keep();
}, true);
root.addEventListener("change", ({ target }) => {
  if (target.dataset.key && target.dataset.live === undefined) vscode.postMessage({ type: "set", key: target.dataset.key, value: target.type === "checkbox" ? target.checked : target.value });
});
root.addEventListener("click", ({ target }) => {
  const button = target.closest("button");
  if (button?.dataset.action) vscode.postMessage({ type: "action", action: button.dataset.action, key: button.dataset.key });
});
root.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step === 1 && event.target.dataset.live !== undefined) {
    root.querySelector("[data-list] button")?.focus();
    return event.preventDefault();
  }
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
  /** Whether the page is there and shows what was drawn. */
  ready = false;
  private html = "";
  private sent = "";
  private state: unknown;
  private sentState = "";
  private place: string | undefined;

  /**
   * `script` runs in the page's own; `bundle` is a file of the extension that
   * runs after it. `started` is told when the page is empty, at first and when
   * it comes back: what `post` sent it before is lost.
   */
  constructor(webview: Webview, style: string, received: (message: PageMessage) => void, { script = "", bundle, started }: { script?: string; bundle?: Uri; started?: () => void } = {}) {
    this.webview = webview;
    webview.options = { enableScripts: true, localResourceRoots: bundle ? [Uri.joinPath(bundle, "..")] : [] };
    webview.onDidReceiveMessage((message: PageMessage | { type: "ready" }) => {
      if (message.type !== "ready") return received(message);
      // The page starts empty, also when it comes back after it was hidden.
      this.ready = true;
      this.redraw();
      started?.();
    });
    const nonce = randomBytes(16).toString("base64");
    webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'${bundle ? "; worker-src blob:" : ""}">
<style>${STYLE}${style}</style></head><body><div id="root"></div><script nonce="${nonce}">${SCRIPT}${script}</script>${
      bundle ? `<script nonce="${nonce}" src="${webview.asWebviewUri(bundle)}"></script>` : ""}<script nonce="${nonce}">${READY}</script></body></html>`;
  }

  /** `state` is what a tab gets back as `state` of its own when the window opens again. */
  draw(html: string, state?: unknown): void {
    this.html = html;
    this.state = state;
    const sentState = JSON.stringify(state) ?? "";
    if (!this.ready || (html === this.sent && sentState === this.sentState && !this.place)) return;
    this.sent = html;
    this.sentState = sentState;
    void this.webview.postMessage({ html, state, reveal: this.place });
    this.place = undefined;
  }

  /** A message for the page's own script. */
  post(message: object): void {
    if (this.ready) void this.webview.postMessage(message);
  }

  /** Go to the element with the id once it is drawn. */
  reveal(id: string): void {
    this.place = id;
    this.draw(this.html, this.state);
  }

  /** Put the values back over what the user set on the page. */
  redraw(): void {
    this.sent = "";
    this.draw(this.html, this.state);
  }

  /** What is sent to a page that is not shown is lost. */
  hidden(): void {
    this.ready = false;
  }
}
