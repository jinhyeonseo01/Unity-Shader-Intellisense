// A sidebar view drawn as HTML, for forms and bars a tree has no place for.
// The extension makes the whole content as text and the page only puts it in,
// keeps the focus and tells which control was used.
import { randomBytes } from "node:crypto";
import { window, type Disposable, type WebviewView, type WebviewViewProvider } from "vscode";

export type FormMessage = { type: "set"; key: string; value: string | boolean } | { type: "action"; action: string; key: string };

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// `data-key` on a control or button names what it is about; `data-action` what a button does.
const SCRIPT = `
const vscode = acquireVsCodeApi();
const root = document.getElementById("root");
const mark = (element) => element && root.contains(element) ? [element.tagName, element.dataset.key, element.dataset.action].join("|") : null;
addEventListener("message", ({ data }) => {
  const focused = mark(document.activeElement);
  root.innerHTML = data.html;
  if (focused) [...root.querySelectorAll("[data-key]")].find((element) => mark(element) === focused)?.focus();
});
root.addEventListener("change", ({ target }) => {
  if (target.dataset.key) vscode.postMessage({ type: "set", key: target.dataset.key, value: target.type === "checkbox" ? target.checked : target.value });
});
root.addEventListener("click", ({ target }) => {
  const button = target.closest("button");
  if (button) vscode.postMessage({ type: "action", action: button.dataset.action, key: button.dataset.key });
});
vscode.postMessage({ type: "ready" });
`;

const STYLE = `
body { padding: 0 12px 12px; color: var(--vscode-foreground); font: var(--vscode-font-size) var(--vscode-font-family); }
h3 { margin: 14px 0 4px; font-size: 11px; font-weight: 700; color: var(--vscode-sideBarSectionHeader-foreground, inherit); }
p { margin: 6px 0; color: var(--vscode-descriptionForeground); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; padding: 3px 0; }
.row label { flex: 1 1 110px; overflow-wrap: anywhere; }
.row select { flex: 0 1 140px; min-width: 0; padding: 2px; color: var(--vscode-dropdown-foreground); background: var(--vscode-dropdown-background); border: 1px solid var(--vscode-dropdown-border, transparent); }
.row input { accent-color: var(--vscode-button-background); margin: 2px; }
.row .change { flex: 1 0 100%; display: flex; align-items: center; gap: 8px; font-size: 0.92em; color: var(--vscode-descriptionForeground); }
.changed label { font-weight: 700; }
button { padding: 1px 6px; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: 1px solid var(--vscode-button-border, transparent); cursor: pointer; }
button:hover { background: var(--vscode-button-secondaryHoverBackground); }
:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
.use { padding: 4px 0; }
.use .line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
.use .value { color: var(--vscode-descriptionForeground); }
.bar { height: 6px; margin-top: 3px; border: 1px solid var(--vscode-contrastBorder, transparent); background: var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.35)); }
.bar div { height: 100%; background: var(--vscode-progressBar-background); }
.over .bar div { background: var(--vscode-editorWarning-foreground); }
`;

export abstract class FormView implements WebviewViewProvider, Disposable {
  protected view: WebviewView | undefined;
  private readonly registration: Disposable;
  private ready = false;
  private html = "";
  private sent = "";

  constructor(id: string) {
    this.registration = window.registerWebviewViewProvider(id, this);
  }

  resolveWebviewView(view: WebviewView): void {
    this.view = view;
    this.ready = false;
    this.sent = "";
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.onDidReceiveMessage((message: FormMessage | { type: "ready" }) => {
      if (message.type !== "ready") return this.received(message);
      // The page starts empty, also when it comes back after it was hidden.
      this.ready = true;
      this.sent = "";
      this.draw(this.html);
    });
    view.onDidChangeVisibility(() => {
      if (!view.visible) this.ready = false;
      this.visibilityChanged();
    });
    view.onDidDispose(() => {
      if (this.view === view) this.view = undefined;
      this.visibilityChanged();
    });
    const nonce = randomBytes(16).toString("base64");
    view.webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>${STYLE}</style></head><body><div id="root"></div><script nonce="${nonce}">${SCRIPT}</script></body></html>`;
    this.visibilityChanged();
  }

  shown() {
    return { visible: this.view?.visible === true, html: this.html, description: this.view?.description ?? "" };
  }

  dispose(): void {
    this.registration.dispose();
  }

  protected draw(html: string): void {
    this.html = html;
    if (!this.ready || html === this.sent) return;
    this.sent = html;
    void this.view?.webview.postMessage({ html });
  }

  /** Put the values back over what the user set on the page. */
  protected redraw(): void {
    this.sent = "";
    this.draw(this.html);
  }

  protected abstract received(message: FormMessage): void;
  protected abstract visibilityChanged(): void;
}
