// A sidebar view drawn as HTML. It can have a place in more than one sidebar,
// each a view of its own to VS Code, that show the same.
import { Disposable, window, type WebviewView, type WebviewViewProvider } from "vscode";
import { Page, type PageMessage } from "./page";

export abstract class FormView implements WebviewViewProvider, Disposable {
  private readonly pages = new Map<WebviewView, Page>();
  private readonly registration: Disposable;
  private readonly style: string;
  private readonly script: string;
  private html = "";
  private state: unknown;

  constructor(ids: readonly string[], style: string, script = "") {
    this.style = style;
    this.script = script;
    this.registration = Disposable.from(...ids.map((id) => window.registerWebviewViewProvider(id, this)));
  }

  resolveWebviewView(view: WebviewView): void {
    const page = new Page(view.webview, this.style, (message) => this.received(message), { script: this.script });
    this.pages.set(view, page);
    page.draw(this.html, this.state);
    view.onDidChangeVisibility(() => {
      if (!view.visible) page.hidden();
      this.visibilityChanged();
    });
    view.onDidDispose(() => {
      this.pages.delete(view);
      this.visibilityChanged();
    });
    this.visibilityChanged();
  }

  shown() {
    return { place: this.place ?? null, html: this.html };
  }

  dispose(): void {
    this.registration.dispose();
  }

  /** The ID of the view that is seen. */
  protected get place(): string | undefined {
    return [...this.pages.keys()].find(({ visible }) => visible)?.viewType;
  }

  /** `state` is what every page of the view has as `kept.state`. */
  protected draw(html: string, state?: unknown): void {
    this.html = html;
    this.state = state;
    this.pages.forEach((page) => page.draw(html, state));
  }

  protected redraw(): void {
    this.pages.forEach((page) => page.redraw());
  }

  protected abstract received(message: PageMessage): void;
  protected abstract visibilityChanged(): void;
}
