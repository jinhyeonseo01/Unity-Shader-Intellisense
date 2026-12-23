// A sidebar view drawn as HTML.
import { window, type Disposable, type WebviewView, type WebviewViewProvider } from "vscode";
import { Page, type PageMessage } from "./page";

export abstract class FormView implements WebviewViewProvider, Disposable {
  protected view: WebviewView | undefined;
  private webPage: Page | undefined;
  private readonly registration: Disposable;
  private readonly style: string;
  private readonly script: string;
  private html = "";

  constructor(id: string, style: string, script = "") {
    this.style = style;
    this.script = script;
    this.registration = window.registerWebviewViewProvider(id, this);
  }

  resolveWebviewView(view: WebviewView): void {
    this.view = view;
    const page = this.webPage = new Page(view.webview, this.style, (message) => this.received(message), { script: this.script });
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
