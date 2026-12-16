// Dims the code the server reports inactive in `unityShader/fileView`: `#if`
// branches the preprocessor skips and macro arguments an expansion drops, and
// with them the macro names a directive tests that the current keywords leave
// undefined. A decoration rather than a diagnostic or a token color, so that
// its look has settings of its own (unityShader.inactiveCode.*), whatever the
// theme, and it stays out of the Problems panel.
import {
  Range,
  ThemeColor,
  window,
  workspace,
  type DecorationRenderOptions,
  type Disposable,
  type TextEditor,
  type TextEditorDecorationType,
} from "vscode";
import type { LanguageClient, StaticFeature } from "vscode-languageclient/node";
import { FILE_VIEW_CAPABILITY, type FileViewParams } from "@clerin/shader-language-server/protocol";

const BACKGROUND_COLOR = "unityShader.inactiveCodeBackground";

/** What the extension drew over a document: ranges as [line, character, end line, end character], and the look. */
export type DrawnInactiveCode = { ranges: [number, number, number, number][]; style: { opacity?: string; backgroundColor?: string } };

// Tells the server, at initialization, that this client draws inactive code.
const fileViewCapability: StaticFeature = {
  fillClientCapabilities(capabilities) {
    capabilities.experimental = { ...(capabilities.experimental as object | undefined), [FILE_VIEW_CAPABILITY]: true };
  },
  initialize() {},
  getState: () => ({ kind: "static" }),
  clear() {},
};

export class InactiveCode implements Disposable {
  // The last view of each open document, by URI.
  private readonly views = new Map<string, FileViewParams>();
  private readonly drawn = new Map<string, DrawnInactiveCode>();
  private style: DrawnInactiveCode["style"] = {};
  private decorations = this.makeDecorations();
  private readonly subscriptions: Disposable[];

  /** Call before the client starts: it declares the capability at initialization. */
  constructor(client: LanguageClient) {
    client.registerFeature(fileViewCapability);
    this.subscriptions = [
      // An editor that comes back into view has lost its decorations.
      window.onDidChangeVisibleTextEditors((editors) => editors.forEach((editor) => this.draw(editor))),
      workspace.onDidCloseTextDocument((document) => {
        this.views.delete(document.uri.toString());
        this.drawn.delete(document.uri.toString());
      }),
      workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration("unityShader.inactiveCode")) return;
        this.disposeDecorations();
        this.decorations = this.makeDecorations();
        window.visibleTextEditors.forEach((editor) => this.draw(editor));
      }),
    ];
  }

  /** Draws a view the server sent (`unityShader/fileView`) in the editors that show its document. */
  show(view: FileViewParams): void {
    this.views.set(view.uri, view);
    for (const editor of window.visibleTextEditors) if (editor.document.uri.toString() === view.uri) this.draw(editor);
  }

  /** What is drawn over the document at `uri`; null when nothing is. The e2e tests ask through a command. */
  drawnOver(uri: string): DrawnInactiveCode | null {
    return this.drawn.get(uri) ?? null;
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.disposeDecorations();
  }

  // Two types: a background fills the whole line of a skipped branch, but only the characters of a dropped argument or a name.
  private makeDecorations(): { lines: TextEditorDecorationType; spans: TextEditorDecorationType } {
    const settings = workspace.getConfiguration("unityShader.inactiveCode");
    this.style = settings.get<boolean>("background", false)
      ? { backgroundColor: BACKGROUND_COLOR }
      : { opacity: String(settings.get<number>("opacity", 0.5)) };
    const look: DecorationRenderOptions = this.style.backgroundColor
      ? { backgroundColor: new ThemeColor(this.style.backgroundColor) }
      : { opacity: this.style.opacity };
    this.drawn.clear();
    return {
      lines: window.createTextEditorDecorationType({ ...look, isWholeLine: true }),
      spans: window.createTextEditorDecorationType(look),
    };
  }

  private disposeDecorations(): void {
    this.decorations.lines.dispose();
    this.decorations.spans.dispose();
  }

  private draw(editor: TextEditor): void {
    const document = editor.document;
    const uri = document.uri.toString();
    const view = this.views.get(uri);
    // A view of another version is followed by the view of this one; until
    // then the editor keeps the decorations it moved with the edits.
    if (!view || view.version !== document.version) return;
    const last = document.lineCount - 1;
    const lines = view.inactiveLines
      .filter(([first]) => first <= last)
      .map(([first, end]) => new Range(first, 0, Math.min(end, last), document.lineAt(Math.min(end, last)).range.end.character));
    const spans = [...view.inactiveSpans, ...view.disabledNames].map(({ start, end }) => new Range(start.line, start.character, end.line, end.character));
    editor.setDecorations(this.decorations.lines, lines);
    editor.setDecorations(this.decorations.spans, spans);
    this.drawn.set(uri, {
      ranges: [...lines, ...spans].map((range) => [range.start.line, range.start.character, range.end.line, range.end.character]),
      style: this.style,
    });
  }
}
