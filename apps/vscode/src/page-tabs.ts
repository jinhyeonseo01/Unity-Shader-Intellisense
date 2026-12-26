// Pages of the dashboard in tabs of their own, to have beside the code or to
// compare two of them. They come back with the window.
import { ViewColumn, window, type Disposable, type Uri, type WebviewPanel } from "vscode";
import { CONTROL_STYLE, TAB_STYLE } from "./controls";
import { Page, type PageMessage } from "./page";

/** What the dashboard or a tab shows. It reads nothing while it is not seen. */
export interface PageContent extends Disposable {
  /** What brings it back. */
  readonly state: unknown;
  title(): string;
  html(): string;
  show(visible: boolean): void;
  /** Whether the message was for it. */
  received(message: PageMessage): boolean;
  /** As the e2e tests read it. */
  shown(): object;
  /** The page is empty: what was posted to it is lost. */
  started?(): void;
}

export type ContentOwner = {
  /** The HTML is to be drawn again. */
  draw: () => void;
  post: (message: object) => void;
};

export type TabKind<Content extends PageContent, Start> = {
  type: string;
  icon: Uri;
  /** Names the view for its style. */
  view: string;
  style: string;
  script?: Uri;
  /** What a tab kept, as a start. */
  start: (saved: { state?: unknown; view?: unknown } | undefined) => Start;
  content: (owner: ContentOwner, start: Start) => Content;
};

export class PageTabs<Content extends PageContent, Start> implements Disposable {
  private readonly kind: TabKind<Content, Start>;
  private readonly tabs = new Set<{ panel: WebviewPanel; page: Page; content: Content }>();
  private readonly restoring: Disposable;

  constructor(kind: TabKind<Content, Start>) {
    this.kind = kind;
    this.restoring = window.registerWebviewPanelSerializer(kind.type, {
      deserializeWebviewPanel: async (panel, saved: Parameters<typeof kind.start>[0]) => this.take(panel, kind.start(saved)),
    });
  }

  open(start: Start): void {
    this.take(window.createWebviewPanel(this.kind.type, "", ViewColumn.Active), start);
  }

  /** Show the first tab like this. False when there is none. */
  reveal(like: (content: Content) => boolean): boolean {
    const tab = [...this.tabs].find(({ content }) => like(content));
    tab?.panel.reveal();
    return tab !== undefined;
  }

  /** Each tab as the e2e tests read it, which can also use one as its page does. */
  shown(index?: number, message?: PageMessage) {
    const tabs = [...this.tabs];
    if (message && index !== undefined) tabs[index].content.received(message);
    return tabs.map(({ panel, page, content }) => ({ ...content.shown() as ReturnType<Content["shown"]>, active: panel.active, visible: panel.visible, ready: page.ready }));
  }

  dispose(): void {
    this.restoring.dispose();
    for (const { panel, content } of this.tabs) {
      content.dispose();
      panel.dispose();
    }
  }

  private take(panel: WebviewPanel, start: Start): void {
    const { kind } = this;
    panel.iconPath = kind.icon;
    const draw = () => {
      if (!this.tabs.has(tab)) return;
      const title = content.title();
      if (panel.title !== title) panel.title = title;
      page.draw(`<div data-view="${kind.view}" hidden></div>${content.html()}`, content.state);
    };
    const content = kind.content({ draw, post: (message) => page.post(message) }, start);
    const page = new Page(panel.webview, `${CONTROL_STYLE}${TAB_STYLE}${kind.style}`, (message) => void content.received(message), { bundle: kind.script, started: () => content.started?.() });
    const tab = { panel, page, content };
    this.tabs.add(tab);
    panel.onDidDispose(() => {
      this.tabs.delete(tab);
      content.dispose();
    });
    panel.onDidChangeViewState(() => {
      if (!panel.visible) page.hidden();
      content.show(panel.visible);
    });
    draw();
    content.show(panel.visible);
  }
}
