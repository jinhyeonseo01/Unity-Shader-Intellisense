// Whether the errors and warnings of this extension are shown. The setting says
// so for good, and a switch for this window until it is reloaded, to type
// without them for a while. The server goes on finding them, so they are back
// at once.
import { EventEmitter, Uri, workspace, type Diagnostic, type Disposable } from "vscode";
import type { HandleDiagnosticsSignature, LanguageClient } from "vscode-languageclient/node";

const ENABLED = "unityShader.diagnostics.enabled";

export class Problems implements Disposable {
  private readonly changed = new EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  /** What the switch says; null: what the setting does. */
  private switched: boolean | null = null;
  /** By document, what the server found last, shown or not. */
  private readonly found = new Map<string, Diagnostic[]>();
  private readonly client: () => LanguageClient;
  private readonly subscription: Disposable;

  /** The client takes `received` when it is made, so it is asked for later. */
  constructor(client: () => LanguageClient) {
    this.client = client;
    this.subscription = workspace.onDidChangeConfiguration((event) => event.affectsConfiguration(ENABLED) && this.show(null));
  }

  get shown(): boolean {
    return this.switched ?? workspace.getConfiguration().get<boolean>(ENABLED, true);
  }

  /** For this window; null: as the setting says. */
  show(on: boolean | null): void {
    this.switched = on;
    const { shown } = this;
    for (const [uri, diagnostics] of this.found) this.client().diagnostics?.set(Uri.parse(uri), shown ? diagnostics : []);
    this.changed.fire();
  }

  received(uri: Uri, diagnostics: Diagnostic[], next: HandleDiagnosticsSignature): void {
    if (diagnostics.length) this.found.set(uri.toString(), diagnostics);
    else this.found.delete(uri.toString());
    next(uri, this.shown ? diagnostics : []);
  }

  /** The server stopped, and the client dropped what it showed. */
  clear(): void {
    this.found.clear();
  }

  dispose(): void {
    this.subscription.dispose();
    this.changed.dispose();
  }
}
