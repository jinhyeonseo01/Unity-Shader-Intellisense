// How a keyword's name looks in the `#pragma` lines and conditions of a
// document, by what the keyword is now: previewed on, on, on by default, or
// turned on without being used. The name of one that is off keeps its look.
import { Range, window, type DecorationRenderOptions, type Disposable, type TextEditor } from "vscode";
import type { KeywordGroupContext } from "@clerin/shader-language-server/protocol";
import type { FileViews } from "./file-views";

export type KeywordState = "preview" | "on" | "default" | "displaced" | "off";

const LOOKS: Record<Exclude<KeywordState, "off">, DecorationRenderOptions> = {
  preview: { fontWeight: "bold", textDecoration: "underline" },
  on: { fontWeight: "bold" },
  default: { fontStyle: "italic" },
  displaced: { textDecoration: "line-through" },
};

export function keywordState({ applied }: KeywordGroupContext, name: string): KeywordState {
  if (applied.displaced.includes(name)) return "displaced";
  if (applied.value !== name) return "off";
  return applied.source === "preview" || applied.source === "default" ? applied.source : "on";
}

export class KeywordNames implements Disposable {
  private readonly views: FileViews;
  private readonly looks = Object.entries(LOOKS).map(([state, look]) => ({ state, decoration: window.createTextEditorDecorationType(look) }));
  private readonly subscriptions: Disposable[];

  constructor(views: FileViews) {
    this.views = views;
    this.subscriptions = [
      ...this.looks.map(({ decoration }) => decoration),
      window.onDidChangeVisibleTextEditors((editors) => editors.forEach((editor) => this.draw(editor))),
      views.onDidChange((uri) => window.visibleTextEditors.filter(({ document }) => document.uri.toString() === uri).forEach((editor) => this.draw(editor))),
    ];
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  private draw(editor: TextEditor): void {
    const view = this.views.of(editor.document);
    if (!view) return;
    const { groups = [], names = [] } = view.keywords ?? {};
    for (const { state, decoration } of this.looks) {
      editor.setDecorations(decoration, names.filter(({ name, group }) => keywordState(groups[group], name) === state)
        .map(({ range: { start, end } }) => new Range(start.line, start.character, end.line, end.character)));
    }
  }
}
