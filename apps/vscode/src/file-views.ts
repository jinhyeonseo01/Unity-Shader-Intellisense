// The last view the server sent of each open document (`unityShader/fileView`),
// for what the editor shows over it: inactive code, keywords and passes.
import { EventEmitter, workspace, type CancellationToken, type Disposable, type TextDocument } from "vscode";
import type { FileViewParams } from "@clerin/shader-language-server/protocol";

export class FileViews implements Disposable {
  private readonly views = new Map<string, FileViewParams>();
  private readonly changed = new EventEmitter<string>();
  /** The URI of a document that got a view. */
  readonly onDidChange = this.changed.event;
  private readonly closing = workspace.onDidCloseTextDocument((document) => this.views.delete(document.uri.toString()));

  set(view: FileViewParams): void {
    this.views.set(view.uri, view);
    this.changed.fire(view.uri);
  }

  /** The view of the document's current text; null until it comes. */
  of(document: TextDocument): FileViewParams | null {
    const view = this.views.get(document.uri.toString());
    return view?.version === document.version ? view : null;
  }

  /**
   * The same, once it comes. VS Code keeps what it shows while it waits, and
   * cancels when the text changes again.
   */
  wait(document: TextDocument, token: CancellationToken): Promise<FileViewParams | null> {
    const view = this.of(document);
    if (view || token.isCancellationRequested) return Promise.resolve(view);
    return new Promise((resolve) => {
      const finish = (found: FileViewParams | null) => {
        listening.dispose();
        cancelling.dispose();
        resolve(found);
      };
      const listening = this.onDidChange(() => {
        const found = this.of(document);
        if (found) finish(found);
      });
      const cancelling = token.onCancellationRequested(() => finish(null));
    });
  }

  dispose(): void {
    this.closing.dispose();
    this.changed.dispose();
  }
}
