// Dims the code the server reports inactive in `unityShader/fileView`: `#if`
// branches the preprocessor skips and macro arguments an expansion drops, and
// with them the macro names a directive tests that the current keywords leave
// undefined. A decoration rather than a diagnostic or a token color, so that
// its look has settings of its own (unityShader.inactiveCode.*), whatever the
// theme, and it stays out of the Problems panel.
import {
  ConfigurationTarget,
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
import { FILE_VIEW_CAPABILITY } from "@clerin/shader-language-server/protocol";
import type { FileViews } from "./file-views";

const ENABLED = "unityShader.inactiveCode.enabled";
const BACKGROUND_COLOR = "unityShader.inactiveCodeBackground";

/** What the extension drew over a document: ranges as [line, character, end line, end character], and the look. */
export type DrawnInactiveCode = { ranges: [number, number, number, number][]; style: { opacity?: string; backgroundColor?: string } };

export const dimsInactiveCode = () => workspace.getConfiguration().get<boolean>(ENABLED, true);

/** Set where it already has a value, or else for every window. */
export async function dimInactiveCode(on: boolean): Promise<void> {
  const settings = workspace.getConfiguration();
  await settings.update(ENABLED, on, settings.inspect(ENABLED)?.workspaceValue === undefined ? ConfigurationTarget.Global : ConfigurationTarget.Workspace);
}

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
  private readonly views: FileViews;
  private readonly drawn = new Map<string, DrawnInactiveCode>();
  private style: DrawnInactiveCode["style"] = {};
  private decorations = this.makeDecorations();
  private readonly subscriptions: Disposable[];

  /** Call before the client starts: it declares the capability at initialization. */
  constructor(client: LanguageClient, views: FileViews) {
    this.views = views;
    client.registerFeature(fileViewCapability);
    this.subscriptions = [
      // An editor that comes back into view has lost its decorations.
      window.onDidChangeVisibleTextEditors((editors) => editors.forEach((editor) => this.draw(editor))),
      views.onDidChange((uri) => window.visibleTextEditors.filter(({ document }) => document.uri.toString() === uri).forEach((editor) => this.draw(editor))),
      workspace.onDidCloseTextDocument((document) => this.drawn.delete(document.uri.toString())),
      workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration("unityShader.inactiveCode")) return;
        this.disposeDecorations();
        this.decorations = this.makeDecorations();
        window.visibleTextEditors.forEach((editor) => this.draw(editor));
      }),
    ];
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
    const view = this.views.of(document);
    // Until the view of this text comes, the editor keeps the decorations it moved with the edits.
    if (!view) return;
    if (!dimsInactiveCode()) return void this.drawn.delete(uri);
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
