// Publishes the diagnostics and the inactive code of open documents after
// changes. A change (an edit, a file changed on disk, a document opened or
// closed) reaches the open documents whose analysis read the file, and only
// those are analyzed again: one at a time, after the changes stop for a
// moment, since an analysis can take a second and typing changes the file
// at every key.
import path from "node:path";
import type { Diagnostic, PublishDiagnosticsParams } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { documentDiagnostics, inactiveCode, inactiveDiagnostics, NOT_DECLARED, type UnresolvedSeverity } from "./features/file-view";
import { documentKeywords } from "./features/keywords";
import { diagnosticKey } from "./indexing/variant-check";
import { csharpNameDiagnostics } from "./features/csharp-names";
import { graphFunctionDiagnostics } from "./features/graph-functions";
import { passSummaries } from "./features/pass-summaries";
import { shaderNameDiagnostics } from "./features/shader-names";
import { isCSharpFile, isUnityAssetInput } from "./project/project-files";
import { documentPath } from "./project/graph-shaders";
import type { ProjectAnalyses } from "./project/project-analyses";
import type { FileViewParams } from "./protocol";

export type ViewSink = {
  diagnostics(params: PublishDiagnosticsParams): void;
  fileView(params: FileViewParams): void;
  /** Asks the client to ask for the semantic tokens and inlay hints of its documents again. */
  refresh(): void;
  error(message: string): void;
};

export type ViewOptions = {
  /** The client draws inactive code from `unityShader/fileView`; else it goes into the diagnostics. */
  fileView: boolean;
  /** How long after the last change the views are made. */
  delayMs: number;
  /** The setting `unityShader.diagnostics.unresolved` for a document. */
  unresolved(uri: string): Promise<UnresolvedSeverity>;
  /**
   * What the checks under other keywords found in a file (`VariantChecks`).
   * `shown`: the `diagnosticKey`s of its own view; `open`: whether it has one.
   */
  variants?(uri: string, shown: ReadonlySet<string>, unresolved: UnresolvedSeverity, open: boolean): Diagnostic[];
  /** These with what Unity's compiler said (`UnityMessages`). `text`: the open document's, or null. */
  unity?(uri: string, diagnostics: Diagnostic[], text: string | null): Diagnostic[];
};

/** Whether two URIs are of one document. */
function samePath(a: string, b: string): boolean {
  const [one, other] = [documentPath(a), documentPath(b)];
  return one !== null && other !== null && path.relative(one, other) === "";
}

type OpenDocuments = { get(uri: string): TextDocument | undefined; all(): TextDocument[] };

export class DocumentViews {
  // Files changed since the views were last made, each with whether it came
  // or went (`ProjectAnalyses.reachedBy`).
  private readonly changes = new Map<string, boolean>();
  private readonly contextChanges = new Set<string>();
  // Every open document is to be made again: the projects were read again.
  private everyDocument = false;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  // The diagnostics each open document's last view gave, without those of other variants.
  private readonly published = new Map<string, { version: number; diagnostics: Diagnostic[]; shown: ReadonlySet<string>; unresolved: UnresolvedSeverity }>();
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
    this.generation++;
    this.changes.set(uri, (this.changes.get(uri) ?? false) || presence);
    this.schedule();
  }

  /** A document closed: its diagnostics go, and the documents that read it read the disk again. */
  closed(uri: string): void {
    this.published.delete(uri);
    this.sink.diagnostics({ uri, diagnostics: [] });
    void this.foundElsewhere([uri]);
    this.changed(uri, true);
  }

  /** The projects were read again: every open document's view can change. */
  projectsChanged(): void {
    this.generation++;
    this.everyDocument = true;
    this.schedule();
  }

  /** What these documents are analyzed with changed: a preview, or an index that knows their hosts and includes. */
  contextChanged(uris: readonly string[]): void {
    if (!uris.length) return;
    this.generation++;
    for (const uri of uris) this.contextChanges.add(uri);
    this.schedule();
  }

  /** What the checks under other keywords or Unity's compiler found in these files changed. */
  async foundElsewhere(uris: readonly string[]): Promise<void> {
    for (const uri of uris) {
      // The editor can write the URI of an open document in another way.
      const document = this.documents.get(uri) ?? this.documents.all().find((open) => samePath(open.uri, uri));
      if (document) {
        // A view on its way brings them itself.
        if (this.published.get(document.uri)?.version === document.version) this.publish(document.uri);
        continue;
      }
      const unresolved = await this.options.unresolved(uri);
      if (!this.documents.get(uri)) this.sink.diagnostics({ uri, diagnostics: this.all(uri, [], new Set(), unresolved, null) });
    }
  }

  private publish(uri: string): void {
    const { version, diagnostics, shown, unresolved } = this.published.get(uri)!;
    this.sink.diagnostics({ uri, version, diagnostics: this.all(uri, diagnostics, shown, unresolved, this.documents.get(uri)?.getText() ?? null) });
  }

  private all(uri: string, own: Diagnostic[], shown: ReadonlySet<string>, unresolved: UnresolvedSeverity, text: string | null): Diagnostic[] {
    const { variants, unity } = this.options;
    const found = [...own, ...variants?.(uri, shown, unresolved, text !== null) ?? []];
    return unity?.(uri, found, text) ?? found;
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
    const pending = new Set<string>();
    while (this.changes.size > 0 || this.contextChanges.size > 0 || this.everyDocument || pending.size > 0) {
      const generation = this.generation;
      const changes = [...this.changes];
      const recontexted = [...this.contextChanges];
      const every = this.everyDocument;
      this.changes.clear();
      this.contextChanges.clear();
      this.everyDocument = false;
      try {
        const analyses = await this.analyses();
        const targets = new Set([...pending, ...recontexted]);
        pending.clear();
        if (every) for (const { uri } of this.documents.all()) targets.add(uri);
        for (const [uri, presence] of changes) {
          if (this.documents.get(uri)) targets.add(uri);
          for (const reached of analyses.reachedBy(uri, presence)) targets.add(reached);
        }
        // A Set visits what is added while it is iterated: the documents a
        // new view reaches are made in this round.
        const current = () => this.generation === generation;
        const sent = new Set<string>();
        for (const uri of targets) {
          const reaches = current() ? await this.send(analyses, uri, current) : [];
          for (const reached of reaches) targets.add(reached);
          if (!current()) {
            for (const target of targets) if (!sent.has(target)) pending.add(target);
            break;
          }
          sent.add(uri);
        }
        // The editor asks again for the tokens and hints of a document it changed, not
        // of the others a change reached.
        if ([...sent].some((uri) => !changes.some(([changed]) => changed === uri))) this.sink.refresh();
      } catch (error) {
        this.sink.error(`Analysis failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      }
    }
  }

  // Sends the view of an open document. Returns the other open documents it
  // reaches (`ProjectAnalyses.documentView`).
  private async send(analyses: ProjectAnalyses, uri: string, current: () => boolean): Promise<string[]> {
    const document = this.documents.get(uri);
    if (!document) return [];
    const version = document.version;
    const unresolved = await this.options.unresolved(uri);
    if (!current()) return [];
    const found = await analyses.documentView(uri, current);
    // The view may have recorded new readers just before an edit arrived.
    // Carry those readers into the retry even when this view cannot be sent.
    if (!current() || this.documents.get(uri)?.version !== version) return found?.reaches ?? [];
    const view = found?.view ?? null;
    const names = unresolved === "off" ? [] : (view?.diagnostics ?? []).filter(({ code }) => NOT_DECLARED.has(code)).slice(0, 6);
    const includes = found && names.length ? await analyses.suggestIncludes(found.context, {
      positions: names.map(({ line, col }) => ({ line, col })), completion: false,
    }, current) : [];
    if (!current() || this.documents.get(uri)?.version !== version) return found?.reaches ?? [];
    const diagnostics: Diagnostic[] = found ? documentDiagnostics(found.context, view, unresolved, includes, found.incomplete) : [];
    if (found && unresolved !== "off") diagnostics.push(...await graphFunctionDiagnostics(analyses, found.context, current));
    const namesContext = unresolved !== "off" ? analyses.nameContext(uri) : null;
    const script = isCSharpFile(uri);
    if (namesContext && (!script || namesContext.scope.csharp)) {
      diagnostics.push(...await shaderNameDiagnostics(analyses, namesContext, current));
      if (script) diagnostics.push(...await csharpNameDiagnostics(analyses, namesContext, current));
    }
    if (!current() || this.documents.get(uri)?.version !== version) return found?.reaches ?? [];
    if (!isUnityAssetInput(uri)) {
      if (this.options.fileView) {
        const keywords = found && await documentKeywords(found.context, current);
        const passes = found && isShaderFile(uri) ? await passSummaries(found.context, current) : [];
        if (!current() || this.documents.get(uri)?.version !== version) return found?.reaches ?? [];
        this.sink.fileView({ uri, version, ...inactiveCode(view), keywords, passes });
      }
      else diagnostics.push(...inactiveDiagnostics(view, document));
    }
    this.published.set(uri, { version, diagnostics, shown: new Set(view?.diagnostics?.map(diagnosticKey)), unresolved });
    this.publish(uri);
    return found?.reaches ?? [];
  }
}
