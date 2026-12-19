// The engine's entry point for an editor: documents go in, answers to
// position and file queries come out, in 1-based lines and columns. The
// site's analysis worker is an adapter over it (messages in, calls out); the
// VS Code language server will be another. What a query needs beyond the
// documents (package sources, whether a file exists, the index's analysis
// context of a package file) comes from the host.
//
// Documents are the editable files (`setDocument`). Every other file is a
// package file, analyzed in the context its index unit names
// (package-units.ts), so a package file's answers under the default profile
// match the index's.

import type { Location } from "../preprocess/preprocessor";
import type { MacroDeclarationTable } from "../profile/macro-declarations";
import { parseKeywordGroups, type KeywordGroup } from "../profile/build-profile";
import type { HoverInfo, UnitServices } from "../services/services";
import { fileViewFromUnits, type FileView } from "../services/file-view";
import { signatureHelp, type SignatureHelp } from "../services/signature-help";
import { parseShaderLab } from "../shaderlab/shaderlab-parser";
import { SourceFile } from "../text/source-file";
import { PackageUnits, autoHostAmong, lineOwner, shaderViewPass, type AnalysisHost, type PackageContext } from "../unit/package-units";
import { passKey, type PassId } from "../unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "../unit/workspace-analyzer";
import { completionsAt, type CompletionItem } from "./completion";
import { addUnitDiagnostics, type Diagnostic } from "./diagnostics";
import { addShaderStructure, addTopLevelSymbols, sortedRows, type OutlineRow } from "./document-symbols";
import type { ProjectHost } from "../project/project-host";

/** 1-based line and column (UTF-16 code units), as everywhere in the engine. */
export type Position = { line: number; col: number };
/** Where an answer points: a 1-based start and a length on that line. */
export type FileLocation = { fileId: string; line: number; col: number; length: number };
/** The profile a query is answered under: selected keywords, and the host pass of a header (for a .shader: the pass its shared code shows as). */
export type QueryProfile = { keywords: readonly string[]; host: AnalysisHost | null };

export type HoverAnswer = Omit<HoverInfo, "location"> & { location: FileLocation | null };
export type ReferencesAnswer = { locations: FileLocation[]; unitFiles: string[] };
export type FileViewAnswer = FileView & { diagnostics?: Diagnostic[] };
/**
 * `injected`: the macros the analysis defines before the first line (platform,
 * stage, shader target, Unity version, declared keywords), by name, with the
 * values the end of the unit has.
 */
export type UnitFiles = { files: string[]; unresolved: string[]; injected: [string, string][] };
export type KeywordContextGroup = Pick<KeywordGroup, "kind" | "directive" | "options" | "fileId" | "line">;
export type KeywordContext = { keywords: string[]; sourceFileIds: string[]; groups: KeywordContextGroup[] };
export type HostChoice = PassId & { label: string };
/** The host passes a file can be analyzed in, the one the index rule picks and the one in use. */
export type AnalysisHostAnswer = { indexShader: string; shader: string; choices: HostChoice[]; auto: PassId | null; active: PassId | null };

/** The project's files (documents always exist), and what the index knows of its packages. */
export type LanguageServiceHost = ProjectHost & {
  /** The project's editor version. The site uses the version of its source packages. */
  editorVersion?: string;
  /** Macro declaration sites of the package sources, the table the index was built with. Read at each analysis. */
  declarations(): MacroDeclarationTable | null;
  /** The analysis context of a package file's index unit; null for a file the index does not know. */
  packageContext(fileId: string): Promise<PackageContext | null>;
  /** Resolves once `exists` and `declarations` answer from loaded data. */
  ready(): Promise<void>;
};

type PassProgram = { key: string; startLine: number };

export class LanguageService {
  private readonly host: LanguageServiceHost;
  private readonly analyzer: WorkspaceAnalyzer;
  private readonly packageUnits: PackageUnits;
  // Which passes of a shader include a header document, read from the
  // documents: emptied when any document changes.
  private readonly documentHosts: PackageUnits;
  private readonly documents = new Map<string, { text: string; version: number }>();
  // Analyses of document units by `fileId[@pass program start line]|keywords`,
  // and of the host passes headers are analyzed in by `shader#pass|keywords`.
  // Emptied when any document changes, since any unit may include it.
  private readonly units = new Map<string, UnitServices>();
  // Program passes of each .shader document, for the version they were read from.
  private readonly programs = new Map<string, { version: number; passes: PassProgram[] }>();
  private declarationSites: { table: MacroDeclarationTable; positions: Map<string, Position> } | null = null;

  constructor(host: LanguageServiceHost) {
    this.host = host;
    this.analyzer = new WorkspaceAnalyzer({
      editorVersion: host.editorVersion,
      declarations: () => host.declarations(),
      exists: (fileId) => this.documents.has(fileId) || host.exists(fileId),
      fetchSource: (fileId) => host.fetchSource(fileId),
    });
    this.packageUnits = new PackageUnits(this.analyzer);
    this.documentHosts = new PackageUnits(this.analyzer);
  }

  // ---- documents ----

  /** Open or change a document. A call with the version the document already has changes nothing. */
  setDocument(fileId: string, text: string, version: number): void {
    if (this.documents.get(fileId)?.version === version) return;
    this.documents.set(fileId, { text, version });
    this.analyzer.setDocument(fileId, text);
    this.units.clear();
    this.documentHosts.clear();
  }

  /** Close a document. The next analysis reads the file from the host, if it is still there. */
  removeDocument(fileId: string): void {
    if (!this.documents.delete(fileId)) return;
    this.analyzer.removeDocument(fileId);
    this.programs.delete(fileId);
    this.units.clear();
    this.documentHosts.clear();
  }

  /**
   * A file the host serves changed, appeared or went away: analyses read it
   * again, and an include that found no file looks again. A document keeps
   * its text: the editor's buffer stands over the file.
   */
  hostFileChanged(fileId: string): void {
    if (this.documents.has(fileId)) return;
    this.analyzer.removeDocument(fileId);
    this.units.clear();
    this.packageUnits.clear();
    this.documentHosts.clear();
  }

  // ---- position queries ----

  async definition(fileId: string, at: Position, profile: QueryProfile): Promise<FileLocation[]> {
    const unit = await this.unitAt(fileId, at.line, profile);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return [];
    return this.positions(unit, unit.definition(fileId, offset));
  }

  /** Every declaration of the name, also in branches the profile skips (`UnitServices.declarations`). */
  async declarations(fileId: string, at: Position, profile: QueryProfile): Promise<FileLocation[]> {
    const unit = await this.unitAt(fileId, at.line, profile);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return [];
    return this.positions(unit, unit.declarations(fileId, offset));
  }

  /** References in the units that answer; `unitFiles` are the files those units read (outside them only an index can answer). */
  async references(fileId: string, at: Position, profile: QueryProfile): Promise<ReferencesAnswer> {
    const unit = await this.unitAt(fileId, at.line, profile);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return { locations: [], unitFiles: [] };
    return { locations: this.positions(unit, unit.references(fileId, offset)), unitFiles: [...unit.unit.result.files.keys()] };
  }

  async hover(fileId: string, at: Position, profile: QueryProfile): Promise<HoverAnswer | null> {
    const unit = await this.unitAt(fileId, at.line, profile);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return null;
    const h = unit.hover(fileId, offset);
    return h ? { ...h, location: h.location ? this.position(unit, h.location) : null } : null;
  }

  async signatureHelp(fileId: string, at: Position, profile: QueryProfile): Promise<SignatureHelp | null> {
    const unit = await this.unitAt(fileId, at.line, profile);
    const offset = unit && this.offsetOf(unit, fileId, at);
    return unit && offset !== null ? signatureHelp(unit, fileId, offset) : null;
  }

  async completion(fileId: string, at: Position, profile: QueryProfile): Promise<CompletionItem[]> {
    const unit = await this.unitAt(fileId, at.line, profile);
    return unit ? completionsAt(unit, fileId, at.line, at.col) : [];
  }

  // ---- whole-file queries ----

  /** Top-level declarations of every unit of the file; a .shader adds its SubShader / Pass rows. */
  async documentSymbols(fileId: string, profile: QueryProfile): Promise<OutlineRow[]> {
    const units = await this.unitsOf(fileId, profile);
    const out = new Map<string, OutlineRow>();
    if (fileId.endsWith(".shader")) {
      const text = await this.analyzer.sourceText(fileId);
      if (text !== null) addShaderStructure(new SourceFile(fileId, text), out);
    }
    for (const unit of units ?? []) addTopLevelSymbols(unit, fileId, out);
    return sortedRows(out);
  }

  /**
   * One profile's semantic tokens and inactive ranges from every unit of the
   * file. A document also carries its diagnostics, so that markers come from
   * the same analysis, version and profile as the tokens. Null: a package
   * file the index does not know.
   */
  async fileView(fileId: string, profile: QueryProfile): Promise<FileViewAnswer | null> {
    const units = await this.unitsOf(fileId, profile);
    if (!units) return null;
    const view = fileViewFromUnits(units, fileId, viewOf(fileId, profile));
    if (!this.documents.has(fileId)) return view;
    const diagnostics: Diagnostic[] = [];
    const seen = new Set<string>();
    for (const unit of units) addUnitDiagnostics(unit, fileId, diagnostics, seen);
    return { ...view, diagnostics };
  }

  /** What the file's units read: their files, the file first, the include literals that found no file, and the macros they start with. Null: a package file the index does not know. */
  async unitFiles(fileId: string, profile: QueryProfile): Promise<UnitFiles | null> {
    const units = await this.unitsOf(fileId, profile);
    if (!units) return null;
    const files = new Set([fileId]);
    const unresolved = new Set<string>();
    const injected = new Map<string, string>();
    for (const { unit } of units) {
      for (const id of unit.result.files.keys()) files.add(id);
      for (const include of unit.result.includes) if (include.targetFileId === null) unresolved.add(include.literal);
      for (const macro of unit.result.finalMacros.values()) {
        if (macro.predefined && !injected.has(macro.name)) injected.set(macro.name, macro.body.map((token) => token.text).join(" "));
      }
    }
    return { files: [...files], unresolved: [...unresolved], injected: [...injected].sort(([a], [b]) => a.localeCompare(b)) };
  }

  // Keywords the file's units declare (`#pragma multi_compile*`,
  // `shader_feature*`, `dynamic_branch*`) and the files declaring them.
  // `groups` keeps each declaration (one choice per group); passes that
  // repeat a declaration give it once.
  async keywordContext(fileId: string, profile: QueryProfile): Promise<KeywordContext> {
    const units = (await this.unitsOf(fileId, profile)) ?? [];
    const names = new Set<string>();
    const sources = new Set<string>();
    const groups = new Map<string, KeywordContextGroup>();
    for (const unit of units) {
      for (const group of parseKeywordGroups(unit.unit.result.pragmas)) {
        const options = group.options.filter((o) => o !== "_");
        if (options.length === 0) continue;
        options.forEach((o) => names.add(o));
        sources.add(group.fileId);
        const key = `${group.directive} ${group.options.join(" ")}`;
        if (!groups.has(key)) groups.set(key, { kind: group.kind, directive: group.directive, options: group.options, fileId: group.fileId, line: group.line });
      }
    }
    return { keywords: [...names].sort(), sourceFileIds: [...sources].sort(), groups: [...groups.values()] };
  }

  /**
   * The host choice of a file. A package header analyzed in a host pass: its
   * index host shader unless the profile names another, that shader's passes
   * that include it, the pass the index rule picks and the pass in use. A
   * .shader is its own host: its passes with a program, the one its shared
   * code shows as by default and the one in use. False for a file no host
   * pass analyzes.
   */
  async analysisHost(fileId: string, profile: QueryProfile): Promise<AnalysisHostAnswer | false> {
    await this.host.ready();
    if (fileId.endsWith(".shader")) {
      const text = await this.analyzer.sourceText(fileId);
      if (text === null) return false;
      const { choices, auto, active } = shaderViewPass(new SourceFile(fileId, text), viewOf(fileId, profile));
      return choices.length ? { indexShader: fileId, shader: fileId, choices, auto, active } : false;
    }
    if (this.documents.has(fileId)) return false;
    const context = await this.host.packageContext(fileId);
    if (context?.kind !== "host" || context.shader === undefined) return false;
    const shader = profile.host?.shader ?? context.shader;
    const { choices, auto, active } = await this.packageUnits.hostPass(fileId, { shader, pass: profile.host?.pass ?? null });
    const id = (c: PassId | null) => (c ? { subShader: c.subShader, pass: c.pass } : null);
    return {
      indexShader: context.shader,
      shader,
      choices: choices.map((c) => ({ subShader: c.subShader, pass: c.pass, label: c.label })),
      auto: id(auto),
      active: id(active),
    };
  }

  /**
   * The pass that answers for `line` of a .shader: the pass whose program
   * holds the line, else the one its shared code shows as. Null for any other
   * file, and for a shader with no program pass.
   */
  async passAt(fileId: string, line: number, profile: QueryProfile): Promise<HostChoice | null> {
    if (!fileId.endsWith(".shader")) return null;
    await this.host.ready();
    const text = await this.analyzer.sourceText(fileId);
    if (text === null) return null;
    const file = new SourceFile(fileId, text);
    const owner = lineOwner(file, line, viewOf(fileId, profile));
    return shaderViewPass(file, null).choices.find((choice) => passKey(choice) === owner) ?? null;
  }

  /**
   * The host pass of a header among the passes of `shaders` that include it
   * (read under no keywords), by the index's rule (`autoHostPass`); null when
   * none does. An editor without an index picks among the shaders it has open.
   */
  async autoHost(fileId: string, shaders: readonly string[]): Promise<AnalysisHost | null> {
    await this.host.ready();
    const candidates = [];
    for (const shader of shaders) candidates.push({ shader, choices: await this.documentHosts.hostPasses(fileId, shader) });
    const picked = autoHostAmong(candidates);
    return picked ? { shader: picked.shader, pass: { subShader: picked.choice.subShader, pass: picked.choice.pass } } : null;
  }

  // ---- units ----

  /** The unit that answers for `line` of the file. */
  private async unitAt(fileId: string, line: number, profile: QueryProfile): Promise<UnitServices | null> {
    await this.host.ready();
    const keywords = normalized(profile.keywords);
    if (this.documents.has(fileId)) {
      return (await this.hostedUnit(fileId, profile.host, keywords)) ?? this.documentUnit(fileId, this.unitLineOf(fileId, line, viewOf(fileId, profile)), keywords);
    }
    return (await this.packageUnitsOf(fileId, keywords, profile.host, line))?.[0] ?? null;
  }

  /** Every unit of the file: one per program pass of a .shader, else the file's. Null: a package file the index does not know. */
  private async unitsOf(fileId: string, profile: QueryProfile): Promise<UnitServices[] | null> {
    await this.host.ready();
    const keywords = normalized(profile.keywords);
    if (!this.documents.has(fileId)) return this.packageUnitsOf(fileId, keywords, profile.host);
    const hosted = await this.hostedUnit(fileId, profile.host, keywords);
    if (hosted) return [hosted];
    const lines = fileId.endsWith(".shader") ? this.shaderPasses(fileId).map((p) => p.startLine) : [1];
    const out: UnitServices[] = [];
    for (const line of lines) {
      const unit = await this.documentUnit(fileId, line, keywords);
      if (unit) out.push(unit);
    }
    return out;
  }

  private async documentUnit(fileId: string, unitLine: number, keywords: string[]): Promise<UnitServices | null> {
    const key = `${fileId.endsWith(".shader") ? `${fileId}@${unitLine}` : fileId}|${keywords.join(",")}`;
    const cached = this.units.get(key);
    if (cached) return cached;
    const analyzed = await this.analyzer.analyze(fileId, unitLine, { keywords });
    if (!analyzed) return null;
    this.units.set(key, analyzed.services);
    return analyzed.services;
  }

  /**
   * A header document analyzed in a pass of the profile's host shader (its
   * auto pass when the profile names none). Null when that pass does not
   * include the header: it is then analyzed alone.
   */
  private async hostedUnit(fileId: string, host: AnalysisHost | null, keywords: string[]): Promise<UnitServices | null> {
    if (!host || fileId.endsWith(".shader")) return null;
    const pass = host.pass ?? (await this.documentHosts.hostPass(fileId, host)).active;
    if (!pass) return null;
    // A host shader open as a document shares the analyses of its own passes.
    const program = this.documents.has(host.shader) ? this.shaderPasses(host.shader).find((p) => p.key === passKey(pass)) : undefined;
    let unit: UnitServices | null | undefined;
    if (program) {
      unit = await this.documentUnit(host.shader, program.startLine, keywords);
    } else {
      const key = `${host.shader}#${passKey(pass)}|${keywords.join(",")}`;
      unit = this.units.get(key) ?? (await this.analyzer.analyze(host.shader, 1, { keywords, pass }))?.services;
      if (unit) this.units.set(key, unit);
    }
    return unit?.unit.result.files.has(fileId) ? unit : null;
  }

  // Units of a package file in the context the index used (shared with check:file-view).
  private async packageUnitsOf(fileId: string, keywords: string[], host: AnalysisHost | null, line?: number): Promise<UnitServices[] | null> {
    const context = await this.host.packageContext(fileId);
    return context ? this.packageUnits.unitsFor(fileId, context, keywords, line, host) : null;
  }

  // Program passes of a .shader document (each is its own translation unit).
  private shaderPasses(fileId: string): PassProgram[] {
    const document = this.documents.get(fileId)!;
    const cached = this.programs.get(fileId);
    if (cached?.version === document.version) return cached.passes;
    const passes = parseShaderLab(new SourceFile(fileId, document.text)).subShaders
      .flatMap((sub) => sub.passes.flatMap((pass) => (pass.program ? [{ key: passKey({ subShader: sub.index, pass: pass.index }), startLine: pass.program.startLine }] : [])));
    this.programs.set(fileId, { version: document.version, passes });
    return passes;
  }

  // The pass of a .shader document that owns `line` under the view pass (`lineOwner`), as its program start line.
  private unitLineOf(fileId: string, line: number, view: PassId | null): number {
    if (!fileId.endsWith(".shader")) return line;
    const owner = lineOwner(new SourceFile(fileId, this.documents.get(fileId)!.text), line, view);
    return this.shaderPasses(fileId).find((p) => p.key === owner)?.startLine ?? line;
  }

  // ---- positions ----

  private offsetOf(unit: UnitServices, fileId: string, at: Position): number | null {
    const file = unit.unit.result.files.get(fileId);
    return file ? file.offsetOf(at) : null;
  }

  private positions(unit: UnitServices, locations: Location[]): FileLocation[] {
    return locations.map((l) => this.position(unit, l)).filter((l): l is FileLocation => l !== null);
  }

  private position(unit: UnitServices, loc: Location): FileLocation | null {
    const length = Math.max(1, loc.end - loc.start);
    const file = unit.unit.result.files.get(loc.fileId);
    if (file) return { fileId: loc.fileId, ...file.positionOf(loc.start), length };
    // A macro declaration site in a file the unit did not load.
    const site = this.declarationSite(loc);
    if (site) return { fileId: loc.fileId, ...site, length };
    // Include targets the unit did not load open at their top.
    return loc.start === 0 && loc.end === 0 ? { fileId: loc.fileId, line: 1, col: 1, length: 1 } : null;
  }

  private declarationSite(loc: Location): Position | null {
    const table = this.host.declarations();
    if (!table) return null;
    if (this.declarationSites?.table !== table) {
      const positions = new Map<string, Position>();
      for (const sites of table.values()) for (const d of sites) positions.set(`${d.fileId}:${d.start}`, { line: d.line, col: d.col });
      this.declarationSites = { table, positions };
    }
    return this.declarationSites.positions.get(`${loc.fileId}:${loc.start}`) ?? null;
  }
}

// The pass a .shader's shared code shows as: the host the profile names for the file itself.
const viewOf = (fileId: string, profile: QueryProfile): PassId | null => (profile.host?.shader === fileId ? profile.host.pass : null);

const normalized = (keywords: readonly string[]) => [...new Set(keywords)].sort();
