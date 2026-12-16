// Publishes the diagnostics and the inactive code of open documents after
// changes. A change (an edit, a file changed on disk, a document opened or
// closed) reaches the open documents whose analysis read the file, and only
// those are analyzed again: one at a time, after the changes stop for a
// moment, since an analysis can take a second and typing changes the file
// at every key.
import type { Diagnostic, PublishDiagnosticsParams } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import { documentDiagnostics, inactiveCode, inactiveDiagnostics, type UnresolvedSeverity } from "./features/file-view";
import type { ProjectAnalyses } from "./project/project-analyses";
import type { FileViewParams } from "./protocol";

export type ViewSink = {
  diagnostics(params: PublishDiagnosticsParams): void;
  fileView(params: FileViewParams): void;
  /** Asks the client for the semantic tokens of its documents again. */
  refreshSemanticTokens(): void;
  error(message: string): void;
};

export type ViewOptions = {
  /** The client draws inactive code from `unityShader/fileView`; else it goes into the diagnostics. */
  fileView: boolean;
  /** How long after the last change the views are made. */
  delayMs: number;
  /** The setting `unityShader.diagnostics.unresolved` for a document. */
  unresolved(uri: string): Promise<UnresolvedSeverity>;
};

type OpenDocuments = { get(uri: string): TextDocument | undefined; all(): TextDocument[] };

export class DocumentViews {
  // Files changed since the views were last made, each with whether it came
  // or went (`ProjectAnalyses.reachedBy`).
  private readonly changes = new Map<string, boolean>();
  // Every open document is to be made again: the projects were read again.
  private everyDocument = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private readonly analyses: () => Promise<ProjectAnalyses>;
  private readonly documents: OpenDocuments;
  private readonly sink: ViewSink;
  private readonly options: ViewOptions;

  constructor(analyses: () => Promise<ProjectAnalyses>, documents: OpenDocuments, sink: ViewSink, options: ViewOptions) {
    this.analyses = analyses;
    this.documents = documents;
    this.sink = sink;
    this.options = options;
  }

  /**
   * The file at `uri` changed: an open document's text or a file on disk.
   * `presence`: it came or went, created or deleted on disk or opened as a
   * document.
   */
  changed(uri: string, presence = false): void {
    this.changes.set(uri, (this.changes.get(uri) ?? false) || presence);
    this.schedule();
  }

  /** A document closed: its diagnostics go, and the documents that read it read the disk again. */
  closed(uri: string): void {
    this.sink.diagnostics({ uri, diagnostics: [] });
    this.changed(uri, true);
  }

  /** The projects were read again: every open document's view can change. */
  projectsChanged(): void {
    this.everyDocument = true;
    this.schedule();
  }

  /** Resolves when every change so far has its views sent. */
  async settled(): Promise<void> {
    while (this.timer !== undefined || this.running) {
      if (this.timer !== undefined) await new Promise((resolve) => setTimeout(resolve, this.options.delayMs));
      else await this.running;
    }
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      // A pass that runs takes these changes when it ends.
      this.running ??= this.makeViews().finally(() => (this.running = null));
    }, this.options.delayMs);
  }

  private async makeViews(): Promise<void> {
    while (this.changes.size > 0 || this.everyDocument) {
      const changes = [...this.changes];
      const every = this.everyDocument;
      this.changes.clear();
      this.everyDocument = false;
      try {
        const analyses = await this.analyses();
        const targets = new Set<string>(every ? this.documents.all().map((document) => document.uri) : []);
        for (const [uri, presence] of changes) {
          if (this.documents.get(uri)) targets.add(uri);
          for (const reached of analyses.reachedBy(uri, presence)) targets.add(reached);
        }
        // A Set visits what is added while it is iterated: the documents a
        // new view reaches are made in this round.
        for (const uri of targets) for (const reached of await this.send(analyses, uri)) targets.add(reached);
        // The editor asks again for the tokens of a document it changed, not
        // of the others a change reached.
        if ([...targets].some((uri) => !changes.some(([changed]) => changed === uri))) this.sink.refreshSemanticTokens();
      } catch (error) {
        this.sink.error(`Analysis failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      }
    }
  }

  // Sends the view of an open document. Returns the other open documents it
  // reaches (`ProjectAnalyses.documentView`).
  private async send(analyses: ProjectAnalyses, uri: string): Promise<string[]> {
    // Changed again meanwhile: the next round sends it.
    if (this.changes.has(uri)) return [];
    const document = this.documents.get(uri);
    if (!document) return [];
    const version = document.version;
    const unresolved = await this.options.unresolved(uri);
    const found = await analyses.documentView(uri);
    const reaches = found?.reaches ?? [];
    if (this.changes.has(uri) || this.documents.get(uri)?.version !== version) return reaches;
    const view = found?.view ?? null;
    const diagnostics: Diagnostic[] = found ? documentDiagnostics(found.context, view, unresolved) : [];
    if (this.options.fileView) this.sink.fileView({ uri, version, ...inactiveCode(view) });
    else diagnostics.push(...inactiveDiagnostics(view, document));
    this.sink.diagnostics({ uri, version, diagnostics });
    return reaches;
  }
}
