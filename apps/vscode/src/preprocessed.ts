// The preprocessed program of a pass as a read-only document, for the editor's
// own search and compare. A document never changes: the same program under
// other keywords opens another one. Go to definition in it opens the source line.
// Beside it can stand what Unity makes of the same program.
import { commands, l10n, languages, Location, Position, Range, Uri, ViewColumn, window, workspace, type Disposable, type DocumentSelector } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { PREPROCESSED_REQUEST, type PreprocessedOutput, type PreprocessedParams } from "@clerin/shader-language-server/protocol";
import { askAgain } from "./ask-again";
import { fileName } from "./labels";
import { preprocessedInUnity } from "./unity-requests";

const SCHEME = "unity-shader-preprocessed";
/** The closed ones that going back in the editor's history can still show. */
const MAX_KEPT = 10;

export class PreprocessedDocuments implements Disposable {
  /** By URI, the oldest first. */
  private readonly outputs = new Map<string, Pick<PreprocessedOutput, "text" | "files" | "sources">>();
  private readonly client: LanguageClient;
  private readonly selector: DocumentSelector;
  private readonly subscriptions: Disposable[];
  private opened = 0;

  constructor(client: LanguageClient, selector: DocumentSelector) {
    this.client = client;
    this.selector = selector;
    this.subscriptions = [
      workspace.registerTextDocumentContentProvider(SCHEME, {
        // A window that opens again shows the tab, but not what was in it.
        provideTextDocumentContent: (uri) => this.outputs.get(uri.toString())?.text ?? `// ${l10n.t("This output is no longer kept. Open it again from the shader.")}`,
      }),
      languages.registerDefinitionProvider({ scheme: SCHEME }, {
        provideDefinition: ({ uri }, { line }) => {
          const output = this.outputs.get(uri.toString());
          const [file, sourceLine, character] = output?.sources[line] ?? [];
          const source = file === undefined ? null : output!.files[file];
          return source ? new Location(Uri.parse(source), new Position(sourceLine!, character!)) : undefined;
        },
      }),
      // A hover's link names the line it is about.
      commands.registerCommand("unityShader.openPreprocessed", (uri?: unknown, line?: number) =>
        this.open(false, typeof uri === "string" ? { uri, line: line! } : undefined)),
      commands.registerCommand("unityShader.goToPreprocessedLine", () => this.open(true)),
      commands.registerCommand("unityShader.comparePreprocessed", () => this.compare()),
    ];
  }

  private async open(exact: boolean, asked?: PreprocessedParams): Promise<void> {
    const params = asked ?? this.place();
    if (!params) return;
    const output = await askAgain<PreprocessedOutput | null>(this.client, PREPROCESSED_REQUEST, params);
    if (!output) {
      void window.showInformationMessage(l10n.t("No pass of a Unity project compiles this line."));
      return;
    }
    if (exact && !output.exact) {
      void window.showInformationMessage(l10n.t("This line has no preprocessed output. It is a directive, a comment or code that is off."));
      return;
    }
    const uri = this.keep(output);
    const shown = window.visibleTextEditors.find(({ document }) => document.uri.toString() === uri.toString());
    const at = new Position(output.line ?? 0, 0);
    await window.showTextDocument(uri, { viewColumn: shown?.viewColumn ?? ViewColumn.Beside, preview: false, selection: new Range(at, at) });
  }

  /** Where the cursor is, in a shader. */
  private place(): PreprocessedParams | null {
    const editor = window.activeTextEditor;
    return editor && languages.match(this.selector, editor.document) ? { uri: editor.document.uri.toString(), line: editor.selection.active.line } : null;
  }

  private async compare(): Promise<void> {
    const place = this.place();
    const found = place && await preprocessedInUnity(this.client, place);
    if (!found) return;
    const { shader, own, unity } = found;
    if (own === unity) return void window.showInformationMessage(l10n.t("Unity's preprocessed output is the same."));
    const [left, right] = [own, unity].map((text) => this.keep({ ...found, text, files: [], sources: [] }));
    await commands.executeCommand("vscode.diff", left, right, `${fileName(shader)}: Shader IntelliSense ↔ Unity`, { preview: false });
  }

  /** The document of the output, the one there is when nothing changed since. */
  private keep(output: Pick<PreprocessedOutput, "shader" | "pass" | "text" | "files" | "sources">): Uri {
    const known = [...this.outputs].find(([, { text }]) => text === output.text);
    if (known) return Uri.parse(known[0]);
    const name = [fileName(output.shader), output.pass, String(++this.opened)].filter(Boolean).join(" · ").replace(/[\\/]/g, "-");
    const uri = Uri.from({ scheme: SCHEME, path: `/${name}.hlsl` });
    this.outputs.set(uri.toString(), output);
    const open = new Set(workspace.textDocuments.map((document) => document.uri.toString()));
    for (const key of [...this.outputs.keys()].slice(0, -MAX_KEPT)) if (!open.has(key)) this.outputs.delete(key);
    return uri;
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }
}
