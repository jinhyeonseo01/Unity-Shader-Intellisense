// A sidebar view drawn as HTML, for forms and bars a tree has no place for.
import { window, type Disposable, type WebviewView, type WebviewViewProvider } from "vscode";
import { Page, type PageMessage } from "./page";

const STYLE = `
h3 { margin: 14px 0 4px; font-size: 11px; font-weight: 700; color: var(--vscode-sideBarSectionHeader-foreground, inherit); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; padding: 3px 0; }
.row label { flex: 1 1 110px; overflow-wrap: anywhere; }
.row select { flex: 0 1 140px; }
.row .change { flex: 1 0 100%; display: flex; align-items: center; gap: 8px; font-size: 0.92em; color: var(--vscode-descriptionForeground); }
.changed label { font-weight: 700; }
.use { padding: 4px 0; }
.use .line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
.use .value { color: var(--vscode-descriptionForeground); }
.bar { height: 6px; margin-top: 3px; border: 1px solid var(--vscode-contrastBorder, transparent); background: var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.35)); }
.bar div { height: 100%; background: var(--vscode-progressBar-background); }
.over .bar div { background: var(--vscode-editorWarning-foreground); }
`;

export abstract class FormView implements WebviewViewProvider, Disposable {
  protected view: WebviewView | undefined;
  private webPage: Page | undefined;
  private readonly registration: Disposable;
  private html = "";

  constructor(id: string) {
    this.registration = window.registerWebviewViewProvider(id, this);
  }

  resolveWebviewView(view: WebviewView): void {
    this.view = view;
    const page = this.webPage = new Page(view.webview, STYLE, (message) => this.received(message));
    page.draw(this.html);
    view.onDidChangeVisibility(() => {
      if (!view.visible) page.hidden();
      this.visibilityChanged();
    });
    view.onDidDispose(() => {
      if (this.view === view) this.view = this.webPage = undefined;
      this.visibilityChanged();
    });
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
    this.webPage?.draw(html);
  }

  protected redraw(): void {
    this.webPage?.redraw();
  }

  protected abstract received(message: PageMessage): void;
  protected abstract visibilityChanged(): void;
}
