// The engine's entry point for an editor: documents go in, answers to
// position and file queries come out, in 1-based lines and columns. The
// site's analysis worker is an adapter over it (messages in, calls out); the
// VS Code language server is another. What a query needs beyond the
// documents (package sources, whether a file exists, the index's analysis
// context of a package file) comes from the host.
//
// Documents are the editable files (`setDocument`). Every other file is a
// package file, analyzed in the context its index unit names
// (package-units.ts), so a package file's answers under the default profile
// match the index's.

import type { BoundSymbol } from "../bind/binder";
import { collectUnitDeclarations } from "../index/unit-index";
import type { Location } from "../preprocess/preprocessor";
import type { MacroDeclarationTable } from "../profile/macro-declarations";
import { parseKeywordGroups, type KeywordGroup } from "../profile/build-profile";
import { programStages, variantStages } from "../profile/variant-count";
import type { HoverInfo, ReferenceTarget, UnitServices } from "../services/services";
import { symbolTitle } from "../services/symbol-title";
import { typeToString } from "../types/type";
import { fileViewFromUnits, unitLineFilter, type FileView } from "../services/file-view";
import { keywordNames, type KeywordName } from "../services/keyword-names";
import { signatureHelp, type SignatureHelp } from "../services/signature-help";
import { builtinHover } from "../services/builtin-hover";
import { propertySiteAt, propertySites, propertyTitle, type PropertySite } from "../shaderlab/material-properties";
import { isShaderFile, parseShaderLab } from "../shaderlab/shaderlab-parser";
import { message, type Message } from "../text/message";
import { SourceFile, type Position } from "../text/source-file";
import { isWholeFileProgram, wholeFilePasses } from "../unit/file-unit";
import { PackageUnits, autoHostAmong, lineOwner, shaderViewPass, type AnalysisHost, type HostPassChoice, type PackageContext, type ViewPassChoice } from "../unit/package-units";
import { passKey, shaderLineOwners, splitProfileKeywords, withDefines, type PassId } from "../unit/unity-pass-unit";
import { WorkspaceAnalyzer } from "../unit/workspace-analyzer";
import { createIncludeResolver } from "../preprocess/include-resolver";
import { unifiedRayTracingBackend, unifiedRayTracingEpilogueId } from "../unit/unified-ray-tracing";
import { addUsage, workspaceCacheBudget, type CacheUsage } from "../unit/analysis-cache";
import { completionsAt, describeCompletion, type CompletionItem } from "./completion";
import { addUnitDiagnostics, rewriteFixes, type Diagnostic } from "./diagnostics";
import { addShaderStructure, addTopLevelSymbols, sortedRows, type OutlineRow } from "./document-symbols";
import type { ProjectHost } from "../project/project-host";
import {
  branchAt, branchCondition, branchKeywords, conditionNameAt, conditionalBranches, definitionExcerpt, directiveOutline, hasBody, lineIsInactive, macroDefinitions, macroSources,
  enclosing, skippedIncludes, undefinedNames, unitPassName, unitShader, withKeywords,
  type Branch, type MacroDefinition, type ReachableFile,
} from "./cursor-profile";
import { conditionNames, otherValues, type ConditionName } from "./condition-names";
import { directiveAt, directiveCompletions } from "./directive-completion";
import { hlslSnippets, semanticCompletions } from "./hlsl-context-completion";
import { includeCompletions, includeDirectoryEntries, type IncludeDirectoryEntry } from "./include-completion";
import { shaderLabCompletions } from "./shaderlab-completion";
import { callHierarchy } from "./call-hierarchy";
import { entryFunctionAt, projectRenameSelection, propertyRenameSelection, renameLocations, type ProjectRenameTarget } from "./rename";
import { addPropertyDiagnostics, propertyReferences, uniformNamed } from "./shader-properties";
import { includeTrace, type IncludeTrace } from "./include-trace";
import { locationIn, type FileLocation, type FileSpan } from "./locations";
import { preprocessedText, type Preprocessed } from "./preprocessed";
import { similarNames } from "./similar-names";
import { addUnusedLocals } from "./unused-locals";
import { endifHints, macroTypeHints, type InlayHint } from "./inlay-hints";
import { directiveHover, hlslWordHover, shaderLabHover } from "./language-hover";
import { macroExpansion } from "./macro-expansion";
import { skippedNames } from "./skipped-names";
import { writtenName } from "./written-name";
import { hlslFolds, regionFolds, type Fold } from "./source-structure";

export type { ConditionName } from "./condition-names";
export type { ReferenceTarget } from "../services/services";

/** The profile a query is answered under: selected keywords, and the host pass of a header (for a .shader: the pass its shared code shows as). */
export type QueryProfile = { keywords: readonly string[]; host: AnalysisHost | null };

/** The keywords a shader is analyzed under. */
export type KeywordsOf = (shader: string) => readonly string[] | Promise<readonly string[]>;

/**
 * `linked`: the other side of a name in both Properties and HLSL, as it is
 * declared there. `expansion`: what the macro becomes there (`macroExpansion`).
 * `page`: the URL of what describes a builtin function. `activation`: what a
 * skipped line was compiled with to answer, as `+KEYWORD`, `NAME = value` or `!NAME`.
 */
export type HoverAnswer = Omit<HoverInfo, "location"> & { location: FileLocation | null; activation?: string[]; manualPage?: string; linked?: string; expansion?: string; page?: string };
export type ReferencesAnswer = { locations: FileLocation[]; unitFiles: string[] };
export type FileViewAnswer = FileView & { diagnostics?: Diagnostic[] };
/**
 * `injected`: the macros the analysis defines before the first line (platform,
 * stage, shader target, Unity version, declared keywords), by name, with the
 * values the end of the unit has.
 */
export type UnitFiles = { files: string[]; candidates: string[]; unresolved: string[]; injected: [string, string][] };
export type KeywordContextGroup = Pick<KeywordGroup, "kind" | "directive" | "options" | "fileId" | "line">;
export type KeywordContext = { keywords: string[]; sourceFileIds: string[]; groups: KeywordContextGroup[] };
/** A name of the file's conditions with the place of the #define that decides it, if one does. */
export type FileCondition = Omit<ConditionName, "defined"> & { defined: { value: string; location: FileLocation } | null };
/** One unit's keyword groups, those the asked file declares in the unit's lines, and the names there. */
export type UnitKeywords = { passName: string | null; groups: KeywordGroup[]; declared: KeywordGroup[]; names: KeywordName[]; conditions: FileCondition[] };
/**
 * `line`: of its directive. `keywords`: what the pass can turn on to compile
 * it; null when no such keywords were found. `defines`: then the values of
 * other names that do, null for one that has to go.
 */
export type SkippedBranch = { line: number; condition: string; keywords: string[] | null; defines?: Record<string, string | null> };
export type HostChoice = PassId & { label: string };
/** A name that a file of the unit declares under a condition that does not hold; `condition`: the directives of its branch. */
export type SkippedNameAnswer = { name: string; kind: "function" | "struct" | "macro"; condition: string; fileId: string; line: number };
/** The host passes a file can be analyzed in, the one the index rule picks and the one in use. */
export type AnalysisHostAnswer = { indexShader: string; shader: string; choices: HostChoice[]; auto: PassId | null; active: PassId | null };

/** The project's files (documents always exist), and what the index knows of its packages. */
export type LanguageServiceHost = ProjectHost & {
  /** Lets incoming edits and cancellations run between analysis phases. */
  yieldAnalysis?: () => Promise<void>;
  /** The project's editor version. The site uses the version of its source packages. */
  editorVersion?: string;
  /** Macro declaration sites of the package sources, the table the index was built with. Read at each analysis. */
  declarations(): MacroDeclarationTable | null;
  /** The analysis context of a package file's index unit; null for a file the index does not know. */
  packageContext(fileId: string): Promise<PackageContext | null>;
  /** Immediate children of a Unity logical directory. Open buffers are added by the service. */
  listDirectory?(directory: string): Promise<readonly IncludeDirectoryEntry[]>;
  /** Resolves once `exists` and `declarations` answer from loaded data. */
  ready(): Promise<void>;
};

const MAX_SKIPPED_NAMES = 8;
// What the skipped includes of a pass lead to, read to find a macro's #define.
const MAX_SKIPPED_FILES = 64;

const unitFiles = ({ unit }: UnitServices): ReachableFile[] => [...unit.result.files.values()].map((file) => ({ file, gates: [] }));

export class LanguageService {
  private readonly host: LanguageServiceHost;
  private readonly analyzer: WorkspaceAnalyzer;
  private readonly packageUnits: PackageUnits;
  private pruneAfterView = false;
  private readonly documents = new Map<string, { text: string; version: number }>();
  // Program passes of each .shader document, for the version they were read from.
  private readonly programs = new Map<string, { version: number; passes: PassId[] }>();
  // Which branches of a file each tried keyword set compiles. They hold until
  // another file changes, or a directive or the profile does (`basis`).
  private readonly trials = new Map<string, { basis: string; compiled: Map<string, boolean[]> }>();
  private declarationSites: { table: MacroDeclarationTable; positions: Map<string, Position> } | null = null;

  constructor(host: LanguageServiceHost, cacheBudgetBytes?: number) {
    this.host = host;
    const budget = workspaceCacheBudget(cacheBudgetBytes);
    this.analyzer = new WorkspaceAnalyzer({
      yieldAnalysis: host.yieldAnalysis,
      prefixBytes: budget.prefixBytes,
      editorVersion: host.editorVersion,
      declarations: () => host.declarations(),
      exists: (fileId) => this.documents.has(fileId) || host.exists(fileId),
      fetchSource: (fileId) => host.fetchSource(fileId),
    });
    this.packageUnits = new PackageUnits(this.analyzer, budget);
  }

  // ---- documents ----

  /** A snapshot of the current buffers, keyed by the host's logical file ids. */
  snapshotOpenDocuments(): ReadonlyMap<string, string> {
    return new Map([...this.documents].map(([fileId, { text }]) => [fileId, text]));
  }

  /** Open or change a document. A call with the version the document already has changes nothing. */
  setDocument(fileId: string, text: string, version: number): void {
    if (this.documents.get(fileId)?.version === version) return;
    if (this.documents.has(fileId)) this.pruneAfterView = true;
    this.documents.set(fileId, { text, version });
    this.analyzer.setDocument(fileId, text);
    this.packageUnits.invalidate(fileId);
    this.forgetTrials(fileId);
  }

  /** Close a document. The next analysis reads the file from the host, if it is still there. */
  removeDocument(fileId: string): void {
    if (!this.documents.delete(fileId)) return;
    this.analyzer.removeDocument(fileId);
    this.programs.delete(fileId);
    this.packageUnits.invalidate(fileId);
    this.trials.clear();
    this.packageUnits.releaseUnusedFiles(this.documents.keys());
  }

  /**
   * A file the host serves changed, appeared or went away: analyses read it
   * again, and an include that found no file looks again. A document keeps
   * its text: the editor's buffer stands over the file.
   */
  hostFileChanged(fileId: string): void {
    if (this.documents.has(fileId)) return;
    this.analyzer.removeDocument(fileId);
    this.packageUnits.invalidate(fileId);
    this.trials.clear();
    this.pruneAfterView = true;
  }

  private forgetTrials(changed: string): void {
    for (const key of this.trials.keys()) if (!key.startsWith(`${changed}|`)) this.trials.delete(key);
  }

  // ---- position queries ----

  /**
   * The definition the name uses; in a branch the profile skips, under what
   * compiles it (`cursorUnit`). From the declaration of a
   * material property, the variables it sets, and back.
   */
  async definition(fileId: string, at: Position, profile: QueryProfile, current = () => true): Promise<FileLocation[]> {
    const property = await this.propertyAt(fileId, at);
    if (property) return property.site.declaration ? this.propertyVariables(property, profile, current) : this.propertyEntry(property.file, property.site.name);
    const { unit } = await this.cursorUnit(fileId, at.line, profile, current);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return [];
    const entered = this.enteredFunction(unit, fileId, offset);
    if (entered.length) return entered;
    const found = unit.definition(fileId, offset);
    if (found.length === 1 && found[0].fileId === fileId && found[0].start <= offset && offset <= found[0].end) {
      const entry = this.entryOf(unit, fileId, offset);
      if (entry.length) return entry;
    }
    if (found.length) return this.positions(unit, found);
    return (await this.skippedDefinitions(unit, fileId, offset, current)).map((definition) => this.definedAt(definition));
  }

  /** Where the macro a conditional names at the offset would be defined, for one that is not: the nearest file with a #define of it. */
  private async skippedDefinitions(unit: UnitServices, fileId: string, offset: number, current: () => boolean): Promise<MacroDefinition[]> {
    const name = conditionNameAt(unit.unit.result.files.get(fileId)!, offset);
    if (name === null || unit.unit.result.finalMacros.has(name)) return [];
    const read = unitFiles(unit);
    const found = macroDefinitions(name, read);
    const all = found.length ? found : macroDefinitions(name, await this.withSkippedFiles(unit, read, current));
    return current() ? all.filter(({ file }) => file === all[0].file) : [];
  }

  private definedAt({ file, start }: MacroDefinition): FileLocation {
    const name = /^\w+/.exec(file.text.slice(start))?.[0] ?? "";
    return locationIn(file, start, start + name.length);
  }

  private includeResolver() {
    return createIncludeResolver({ exists: (id) => this.documents.has(id) || this.host.exists(id) });
  }

  /** The unit's files and, nearest first, those its skipped includes would add. */
  private async withSkippedFiles(unit: UnitServices, read: readonly ReachableFile[], current: () => boolean): Promise<ReachableFile[]> {
    await this.host.ready();
    const resolve = this.includeResolver();
    const files = [...read];
    const known = new Set(read.map(({ file }) => file.fileId));
    // The loop visits the files it adds.
    for (const from of files) {
      for (const { literal, gates } of skippedIncludes(unit, from)) {
        const target = resolve(literal, from.file.fileId);
        if (target === null || known.has(target)) continue;
        if (known.size >= read.length + MAX_SKIPPED_FILES) return files;
        known.add(target);
        const file = await this.analyzer.sourceFile(target);
        if (!current()) return files;
        if (file) files.push({ file, gates });
      }
    }
    return files;
  }

  /** Every declaration of the name, also in branches the profile skips (`UnitServices.declarations`). */
  async declarations(fileId: string, at: Position, profile: QueryProfile, current = () => true): Promise<FileLocation[]> {
    const property = await this.propertyAt(fileId, at);
    if (property) return [...this.propertyEntry(property.file, property.site.name), ...await this.propertyVariables(property, profile, current)];
    const { unit } = await this.cursorUnit(fileId, at.line, profile, current);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return [];
    const entered = this.enteredFunction(unit, fileId, offset);
    if (entered.length) return entered;
    return [...this.positions(unit, unit.declarations(fileId, offset)), ...this.entryOf(unit, fileId, offset)];
  }

  /** The function an entry pragma names at the position. */
  private enteredFunction(unit: UnitServices, fileId: string, offset: number): FileLocation[] {
    const symbol = entryFunctionAt(unit, unit.unit.result.files.get(fileId)!, offset);
    return symbol ? this.positions(unit, [unit.nameLocation(symbol.declToken)]) : [];
  }

  /** The name of a material property ShaderLab writes at the position. */
  private async propertyAt(fileId: string, at: Position): Promise<{ file: SourceFile; site: PropertySite } | null> {
    if (!isShaderFile(fileId)) return null;
    await this.host.ready();
    const file = await this.analyzer.sourceFile(fileId);
    const site = file && propertySiteAt(parseShaderLab(file), file.offsetOf(at));
    return site ? { file, site } : null;
  }

  private propertyEntry(file: SourceFile, name: string): FileLocation[] {
    const found = propertySites(parseShaderLab(file)).find((site) => site.name === name && site.declaration);
    return found ? [locationIn(file, found.start, found.start + name.length)] : [];
  }

  /** The Properties entry that sets the variable at the position. */
  private entryOf(unit: UnitServices, fileId: string, offset: number): FileLocation[] {
    const symbol = unit.boundNameAt(fileId, offset)?.symbol;
    const shader = symbol && uniformNamed(unit, symbol.name) === symbol ? unitShader(unit) : null;
    return shader ? this.propertyEntry(shader, symbol!.name) : [];
  }

  /** Where the shader's passes declare the property's variable, each place once. */
  private async propertyVariables({ file, site }: { file: SourceFile; site: PropertySite }, profile: QueryProfile, current?: () => boolean): Promise<FileLocation[]> {
    const found = new Map<string, FileLocation>();
    for (const unit of await this.unitsOf(file.fileId, profile, current) ?? []) {
      const symbol = uniformNamed(unit, site.name);
      for (const at of symbol ? this.positions(unit, [unit.nameLocation(symbol.declToken)]) : []) found.set(JSON.stringify(at), at);
    }
    return [...found.values()];
  }

  /** References in the units that answer; `unitFiles` are the files those units read (outside them only an index can answer). */
  async references(fileId: string, at: Position, profile: QueryProfile): Promise<ReferencesAnswer> {
    const unit = await this.unitAt(fileId, at.line, profile);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null) return { locations: [], unitFiles: [] };
    return { locations: this.positions(unit, unit.references(fileId, offset)), unitFiles: [...unit.unit.result.files.keys()] };
  }

  /** Find a project search target in the cursor's active context and confirm the local results. */
  async referenceSearch(fileId: string, at: Position, profile: QueryProfile, includeDeclaration: boolean, current = () => true):
    Promise<{ target: ReferenceTarget | null; locations: FileLocation[] } | null> {
    const property = await this.propertyAt(fileId, at);
    if (property) {
      const { file, site: { name } } = property;
      const units = (await this.unitsOf(fileId, profile, current) ?? []).filter((unit) => uniformNamed(unit, name));
      if (!current()) return null;
      const target = units.length ? units[0].boundReferenceTarget(uniformNamed(units[0], name)!) : null;
      if (target) return { target: { ...target, property: true }, locations: units.flatMap((unit) => this.referencesOf(unit, target, includeDeclaration)) };
      return { target, locations: propertySites(parseShaderLab(file)).filter((site) => site.name === name && (includeDeclaration || !site.declaration))
        .map(({ start }) => locationIn(file, start, start + name.length)) };
    }
    const { unit } = await this.cursorUnit(fileId, at.line, profile, current);
    const offset = unit && this.offsetOf(unit, fileId, at);
    if (!unit || offset === null || !current()) return null;
    const target = unit.referenceTargetAt(fileId, offset);
    if (!target) return null;
    const symbol = unit.boundNameAt(fileId, offset)?.symbol;
    return { target: symbol && uniformNamed(unit, symbol.name) === symbol ? { ...target, property: true } : target,
      locations: this.referencesOf(unit, target, includeDeclaration) };
  }

  private referencesOf(unit: UnitServices, target: ReferenceTarget, includeDeclaration: boolean): FileLocation[] {
    return this.positions(unit, [...unit.confirmedReferences(target, includeDeclaration), ...propertyReferences(unit, target, includeDeclaration)]);
  }

  async hover(fileId: string, at: Position, profile: QueryProfile, current = () => true): Promise<HoverAnswer | null> {
    const file = await this.analyzer.sourceFile(fileId);
    if (!file || !current()) return null;
    const offset = file.offsetOf(at);
    const directive = directiveHover(file, offset);
    if (directive) return directive;
    if (isShaderFile(fileId)) {
      const doc = parseShaderLab(file);
      const site = propertySiteAt(doc, offset);
      const entry = site && doc.properties.find((property) => property.name === site.name);
      if (site) {
        if (!entry) return null;
        const units = await this.unitsOf(fileId, profile, current) ?? [];
        const unit = units.find((candidate) => uniformNamed(candidate, site.name));
        const symbol = unit && uniformNamed(unit, site.name);
        const linked = symbol && symbolTitle(symbol.kind, symbol.name, typeToString(symbol.type), null).text;
        const [location = null] = site.declaration ? unit ? this.positions(unit, [unit.nameLocation(symbol!.declToken)]) : [] : this.propertyEntry(file, site.name);
        return { title: propertyTitle(file, entry), titleTypes: [], kind: "property", type: null, location, ...(linked ? { linked } : {}) };
      }
      const word = shaderLabHover(doc, offset);
      if (word) return word;
    }
    const { unit, condition, keywords, defines } = await this.cursorUnit(fileId, at.line, profile, current);
    if (!current()) return null;
    const activation = [...(keywords ?? []).map((keyword) => `+${keyword}`),
      ...Object.entries(defines ?? {}).map(([name, value]) => (value === null ? `!${name}` : `${name} = ${value}`))];
    const activated = activation.length ? { activation } : {};
    if (!unit?.unit.result.files.has(fileId)) return hlslWordHover(file, offset);
    const h = unit.hover(fileId, offset);
    const builtin = !h || h.kind === "expression" ? builtinHover(unit, fileId, offset) : null;
    if (builtin) return { ...builtin, ...activated };
    const expansion = h?.kind === "macro" ? macroExpansion(unit, fileId, offset) : null;
    if (h) return { ...this.described(unit, h, unit.boundNameAt(fileId, offset)?.symbol), ...(expansion ? { expansion } : {}), ...activated };
    const word = hlslWordHover(file, offset);
    if (word) return word;
    const definitions = await this.skippedDefinitions(unit, fileId, offset, current);
    if (definitions.length) return { title: definitionExcerpt(definitions), titleTypes: [], kind: "macro", type: null, location: this.definedAt(definitions[0]) };
    return condition ? { title: condition, titleTypes: [], kind: "condition", location: null, type: null } : null;
  }

  /** What the unit says about a name, with where that is and the ShaderLab property that gives a variable its value. */
  private described(unit: UnitServices, info: HoverInfo, symbol: BoundSymbol | undefined): HoverAnswer {
    const shader = info.kind === "variable" ? unitShader(unit) : null;
    const entry = shader && symbol && uniformNamed(unit, symbol.name) === symbol
      ? parseShaderLab(shader).properties.find(({ name }) => name === symbol.name) : undefined;
    return { ...info, location: info.location ? this.position(unit, info.location) : null,
      ...(shader && entry ? { linked: propertyTitle(shader, entry) } : {}) };
  }

  async signatureHelp(fileId: string, at: Position, profile: QueryProfile, current = () => true): Promise<SignatureHelp | null> {
    const { unit, compiled } = await this.cursorUnit(fileId, at.line, profile, current);
    const offset = unit && this.offsetOf(unit, fileId, at);
    return unit && offset !== null && compiled && current() ? signatureHelp(unit, fileId, offset) : null;
  }

  async completion(fileId: string, at: Position, profile: QueryProfile, current = () => true,
    trigger?: string): Promise<CompletionItem[]> {
    const document = this.documents.get(fileId);
    const valid = () => current() && document === this.documents.get(fileId);
    const file = await this.analyzer.sourceFile(fileId);
    if (!file || !valid() || at.line < 1 || at.line > file.lineCount || at.col < 1 || at.col > file.lineText(at.line).length + 1) return [];
    const exists = (id: string) => this.documents.has(id) || this.host.exists(id);
    if (isShaderFile(fileId)) {
      await this.host.ready();
      if (!valid()) return [];
      const shaderLab = shaderLabCompletions(file, at.line, at.col, exists);
      if (shaderLab !== undefined) return shaderLab;
    }
    const directive = directiveAt(file, at.line, at.col);
    if (directive && (directive.name === "include" || directive.name === "include_with_pragmas")) {
      const path = /^\s*([<"])(.*)$/.exec(directive.rest);
      if (path && !path[2].includes(path[1] === '"' ? '"' : ">")) {
        const items = await includeCompletions(file, at.line, at.col, path[2], path[1], async (directory) => [
          ...includeDirectoryEntries(this.documents.keys(), directory),
          ...(await this.host.listDirectory?.(directory) ?? []),
        ], exists);
        return valid() ? items : [];
      }
    }
    if (directive && (!directive.rest || (directive.name === "pragma" && /^\s+\w*$/.test(directive.rest)))) {
      return directiveCompletions(file, at.line, at.col, directive.name, directive.rest);
    }
    const contextualOnly = !!trigger && trigger !== "." && trigger !== "_" && trigger !== "#";
    if (contextualOnly && !directive && trigger !== ":") return [];
    const base = await this.unitAt(fileId, at.line, profile, valid);
    if (!valid()) return [];
    if (directive && directive.name !== "pragma") {
      return directiveCompletions(file, at.line, at.col, directive.name, directive.rest, base);
    }
    const { unit, compiled } = base ? await this.cursorUnit(fileId, at.line, profile, valid, base) : { unit: null, compiled: false };
    if (!valid()) return [];
    if (directive) return directiveCompletions(file, at.line, at.col, directive.name, directive.rest, unit);
    if (!unit || !compiled) return [];
    return semanticCompletions(unit, file, at.line, at.col) ?? (contextualOnly ? []
      : [...completionsAt(unit, fileId, at.line, at.col), ...hlslSnippets(unit, file, at.line, at.col)]);
  }

  /** What a hover would say about a `described` item of the completion at the position; null when it is not offered there any more. */
  async describeCompletion(fileId: string, at: Position, label: string, profile: QueryProfile, current = () => true): Promise<HoverAnswer | null> {
    const { unit, compiled } = await this.cursorUnit(fileId, at.line, profile, current);
    const found = unit && compiled && current() ? describeCompletion(unit, fileId, at.line, at.col, label) : null;
    return found && this.described(unit!, found.info, found.symbol);
  }

  /** Names for a completion at the position that its unit reads but skips, none of those in `visible`. */
  async skippedNames(fileId: string, at: Position, prefix: string, visible: ReadonlySet<string>, profile: QueryProfile, current = () => true): Promise<SkippedNameAnswer[]> {
    const unit = await this.unitAt(fileId, at.line, profile, current);
    if (!unit || !current() || lineIsInactive(unit, fileId, at.line)) return [];
    return skippedNames(unit, prefix, visible, MAX_SKIPPED_NAMES)
      .map(({ name, kind, line, file, branch }) => ({ name, kind, condition: branch.tests.join("\n"), fileId: file.fileId, line }));
  }

  /** The keywords under which the program of the position's unit has what a file declares at a line it skips; null when none were found. */
  async keywordsOfSkipped(fileId: string, at: Position, declared: { fileId: string; line: number }, profile: QueryProfile, current = () => true): Promise<string[] | null> {
    const unit = await this.unitAt(fileId, at.line, profile, current);
    const file = unit?.unit.result.files.get(declared.fileId);
    const branch = file && lineIsInactive(unit!, declared.fileId, declared.line) ? branchAt(file, declared.line) : null;
    return branch && current() ? this.keywordsFor(branch, unit!, file!, profile, current, fileId) : null;
  }

  /** Additional keywords for the current line, or null when the search did not activate it. */
  async requiredKeywords(fileId: string, at: Position, profile: QueryProfile, current = () => true): Promise<string[] | null> {
    return (await this.cursorUnit(fileId, at.line, profile, current)).keywords;
  }

  /**
   * A unit that compiles the line. A line the profile skips gets one under a
   * few keywords of the pass or, when they do not do it, under values for the
   * names its conditions test: a header read without the shader that declares
   * its keywords has no others. `compiled` is false when neither was found.
   */
  private async cursorUnit(fileId: string, line: number, profile: QueryProfile, current: () => boolean, base?: UnitServices):
    Promise<{ unit: UnitServices | null; compiled: boolean; condition: string | null; keywords: string[] | null; defines?: Record<string, string | null> }> {
    const unit = base ?? await this.unitAt(fileId, line, profile, current);
    const file = unit?.unit.result.files.get(fileId);
    if (!unit || !file || !current()) return { unit: null, compiled: false, condition: null, keywords: null };
    if (!lineIsInactive(unit, fileId, line)) return { unit, compiled: true, condition: null, keywords: [] };
    const branch = branchAt(file, line);
    const { keywords = null, defines = null } = branch ? await this.activation(branch, unit, file, profile, current) : {};
    if ((keywords || defines) && current()) {
      const chosen = keywords ? withKeywords(unit, profile.keywords, keywords) : withDefines(profile.keywords, defines!);
      const alternate = await this.unitAt(fileId, line, { ...profile, keywords: chosen }, current);
      if (alternate?.unit.result.files.get(fileId) === file) {
        return { unit: alternate, compiled: true, condition: branchCondition(branch), keywords, ...(defines ? { defines } : {}) };
      }
    }
    return { unit, compiled: false, condition: branchCondition(branch) || unit.inactiveCondition(fileId, line, file), keywords: null };
  }

  /** What compiles the branch: keywords of the pass, or else values of the names it tests. */
  private async activation(branch: Branch, unit: UnitServices, file: SourceFile, profile: QueryProfile, current: () => boolean):
    Promise<{ keywords: string[] | null; defines: Record<string, string | null> | null }> {
    const keywords = await this.keywordsFor(branch, unit, file, profile, current);
    return { keywords, defines: keywords || !current() ? null : await this.definesFor(branch, unit, file, profile, current) };
  }

  /**
   * A name at the position that nothing the analysis reads explains, for a
   * search of the project by name; `called`: it is written as a call. Null
   * for a member and for a name the file declares as a variable, where a
   * declaration that only shares the name would be another thing.
   */
  async unresolvedName(fileId: string, at: Position, profile: QueryProfile, current = () => true): Promise<{ name: string; called: boolean } | null> {
    const file = await this.analyzer.sourceFile(fileId);
    if (!file || !current()) return null;
    const written = writtenName(file, file.offsetOf(at));
    if (!written) return null;
    const known = await this.hover(fileId, at, profile, current);
    return current() && (!known || known.kind === "condition") ? written : null;
  }

  /** Few of the unit's keywords that compile the branch, found by trying them; null when none did (`branchKeywords`). */
  private async keywordsFor(branch: Branch, unit: UnitServices, file: SourceFile, profile: QueryProfile, current: () => boolean, askedFrom = file.fileId): Promise<string[] | null> {
    const compiles = this.trial(branch, unit, file, profile, current, askedFrom);
    const outer = async () => {
      const { parent } = branch;
      return parent && lineIsInactive(unit, file.fileId, parent.line + 1) ? this.keywordsFor(parent, unit, file, profile, current, askedFrom) : null;
    };
    const read = unitFiles(unit);
    const files = undefinedNames(unit, branch, read).length ? await this.withSkippedFiles(unit, read, current) : read;
    if (!current()) return null;
    for await (const keywords of branchKeywords(unit, branch, files, profile.keywords, outer)) {
      if (await compiles(keywords.join(" "), withKeywords(unit, normalized(profile.keywords), keywords))) return keywords;
      if (!current()) return null;
    }
    return null;
  }

  /** Values that compile the branch for the names that it and the skipped branches around it test, found by trying them (`otherValues`). */
  private async definesFor(branch: Branch, unit: UnitServices, file: SourceFile, profile: QueryProfile, current: () => boolean): Promise<Record<string, string | null> | null> {
    const compiles = this.trial(branch, unit, file, profile, current);
    const lines = new Set(enclosing(branch).filter(({ line }) => lineIsInactive(unit, file.fileId, line + 1)).flatMap(({ testLines }) => testLines));
    for (const choice of otherValues(conditionNames(unit, file, (line) => lines.has(line), definesOf(profile)))) {
      if (await compiles(JSON.stringify(choice), withDefines(profile.keywords, choice))) return choice;
      if (!current()) return null;
    }
    return null;
  }

  /** Whether the branch is compiled under other keywords (`tried` names them), which one preprocessing answers for every branch of the file. `askedFrom`: the file whose unit it is. */
  private trial(branch: Branch, unit: UnitServices, file: SourceFile, profile: QueryProfile, current: () => boolean, askedFrom = file.fileId): (tried: string, keywords: readonly string[]) => Promise<boolean> {
    const { program } = unit.unit;
    const { fileId: root, pass } = program ?? { fileId: askedFrom, pass: null };
    const selected = normalized(profile.keywords);
    const assumed = profile.host?.assumed && askedFrom;
    const key = `${file.fileId}|${root}|${pass ? passKey(pass) : ""}|${assumed ?? ""}`;
    const basis = `${selected.join(" ")}\n${directiveOutline(file)}`;
    let trials = this.trials.get(key);
    if (trials?.basis !== basis) this.trials.set(key, trials = { basis, compiled: new Map() });
    const known = trials.compiled;
    const at = conditionalBranches(file).indexOf(branch);
    return async (tried, keywords) => {
      let compiled = known.get(tried);
      if (!compiled) {
        const inactive = await this.packageUnits.inactiveLines(root, file, normalized(keywords), pass ?? null, current, assumed);
        // The unit does not read the file under these, or the text changed meanwhile.
        if (!current() || !inactive) return false;
        compiled = conditionalBranches(file).map(({ line }) => !inactive.some(({ startLine, endLine }) => line + 1 >= startLine && line + 1 <= endLine));
        known.set(tried, compiled);
      }
      return compiled[at];
    };
  }

  /**
   * The branches that start in the lines and are skipped although the code
   * around them is compiled, each with the keywords that turn it on
   * (`requiredKeywords`).
   */
  async skippedBranches(fileId: string, first: number, last: number, profile: QueryProfile, current = () => true): Promise<SkippedBranch[]> {
    const file = await this.analyzer.sourceFile(fileId);
    const skipped: SkippedBranch[] = [];
    for (const branch of file ? conditionalBranches(file) : []) {
      if (branch.line < first || branch.line > last || !hasBody(branch)) continue;
      const unit = await this.unitAt(fileId, branch.line, profile, current);
      if (!current()) return [];
      if (!unit || unit.unit.result.files.get(fileId) !== file) continue;
      if (!lineIsInactive(unit, fileId, branch.line + 1) || (branch.parent && lineIsInactive(unit, fileId, branch.parent.line + 1))) continue;
      skipped.push(await this.skippedBranch(branch, unit, file!, profile, current));
    }
    return current() ? skipped : [];
  }

  /** The skipped branch the line starts or is in; null for a line that is compiled. */
  async skippedBranchAt(fileId: string, line: number, profile: QueryProfile, current = () => true): Promise<SkippedBranch | null> {
    const unit = await this.unitAt(fileId, line, profile, current);
    const file = unit?.unit.result.files.get(fileId);
    if (!unit || !file || !current()) return null;
    const starts = conditionalBranches(file).find((branch) => branch.line === line);
    const branch = starts && hasBody(starts) && lineIsInactive(unit, fileId, line + 1) ? starts
      : lineIsInactive(unit, fileId, line) ? branchAt(file, line) : null;
    return branch && this.skippedBranch(branch, unit, file, profile, current);
  }

  private async skippedBranch(branch: Branch, unit: UnitServices, file: SourceFile, profile: QueryProfile, current: () => boolean): Promise<SkippedBranch> {
    const { keywords, defines } = await this.activation(branch, unit, file, profile, current);
    return { line: branch.line, condition: branchCondition(branch), keywords, ...(defines ? { defines } : {}) };
  }

  // ---- whole-file queries ----

  /** Top-level declarations of every unit of the file; a .shader adds its SubShader / Pass rows. */
  async documentSymbols(fileId: string, profile: QueryProfile, current?: () => boolean): Promise<OutlineRow[]> {
    const units = await this.unitsOf(fileId, profile, current);
    const out = new Map<string, OutlineRow>();
    if (isShaderFile(fileId)) {
      const text = await this.analyzer.sourceText(fileId);
      if (text !== null) addShaderStructure(new SourceFile(fileId, text), out);
    }
    for (const unit of units ?? []) addTopLevelSymbols(unit, fileId, out);
    return sortedRows(out);
  }

  async foldingRanges(fileId: string, current = () => true): Promise<Fold[]> {
    const file = await this.analyzer.sourceFile(fileId);
    if (!file || !current()) return [];
    const shaderLab = isShaderFile(fileId) ? parseShaderLab(file).folds : [];
    const ranges = [...shaderLab, ...hlslFolds(file), ...regionFolds(file)];
    return [...new Map(ranges.map((range) => [range.startLine + ":" + range.endLine, range])).values()]
      .sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
  }

  async rename(fileId: string, at: Position, profile: QueryProfile, newName?: string, current = () => true):
    Promise<{ name: string; selection: FileSpan; locations: FileSpan[] } | { refused: Message } | null> {
    const document = this.documents.get(fileId);
    if (!document) return null;
    const primary = await this.unitAt(fileId, at.line, profile, current);
    const file = primary?.unit.result.files.get(fileId);
    if (!primary || !file || !current()) return null;
    const units = isShaderFile(fileId) ? await this.unitsOf(fileId, profile, current) : [];
    const read = new Map([primary, ...units ?? []].flatMap((unit) => [...unit.unit.result.files]));
    const reachable = await this.withSkippedFiles(primary, [...read.values()].map((each) => ({ file: each, gates: [] })), current);
    if (!units || !current() || document !== this.documents.get(fileId)) return null;
    const rename = renameLocations(file, file.offsetOf(at), primary, units, reachable.map((each) => each.file), newName);
    if (!rename || "refused" in rename) return rename;
    const span = (loc: Location): FileSpan => {
      const start = file.positionOf(loc.start);
      const end = file.positionOf(loc.end);
      return { fileId, ...start, endLine: end.line, endCol: end.col };
    };
    return { name: rename.name, selection: span(rename.selection), locations: rename.locations.map(span) };
  }

  async projectRenameTarget(fileId: string, at: Position, profile: QueryProfile, current = () => true):
    Promise<{ target: ProjectRenameTarget; selection: FileSpan } | null> {
    const document = this.documents.get(fileId);
    if (!document) return null;
    const property = await this.propertyAt(fileId, at);
    const unit = property ? (await this.unitsOf(fileId, profile, current))?.find((candidate) => uniformNamed(candidate, property.site.name))
      : await this.unitAt(fileId, at.line, profile, current);
    const file = unit?.unit.result.files.get(fileId);
    if (!unit || !file || !current() || document !== this.documents.get(fileId)) return null;
    const found = property ? propertyRenameSelection(unit, file, property.site) : projectRenameSelection(unit, file, file.offsetOf(at));
    if (!found) return null;
    const start = file.positionOf(found.selection.start);
    const end = file.positionOf(found.selection.end);
    return { target: found.target, selection: { fileId, ...start, endLine: end.line, endCol: end.col } };
  }

  async callHierarchy(fileId: string, at: Position, profile: QueryProfile, direction: "prepare" | "incoming" | "outgoing",
    target = { fileId, at }, current = () => true) {
    const document = this.documents.get(fileId);
    const unit = await this.unitAt(fileId, at.line, profile, current);
    const file = unit?.unit.result.files.get(target.fileId);
    if (!unit || !file || !current() || document !== this.documents.get(fileId)) return null;
    const offset = file.offsetOf(target.at);
    const graph = callHierarchy(unit, { fileId: target.fileId, start: offset, end: offset }, direction);
    if (!graph) return null;
    const span = (loc: Location): FileSpan => {
      const source = unit.unit.result.files.get(loc.fileId)!;
      const start = source.positionOf(loc.start);
      const end = source.positionOf(loc.end);
      return { fileId: loc.fileId, ...start, endLine: end.line, endCol: end.col };
    };
    const node = (item: typeof graph.node) => ({ name: item.name, selection: span(item.selection), body: span(item.body) });
    return { node: node(graph.node), edges: graph.edges.map((edge) => ({ node: node(edge.node), sites: edge.sites.map(span) })) };
  }

  /**
   * One profile's semantic tokens and inactive ranges from every unit of the
   * file. A document also carries its diagnostics, so that markers come from
   * the same analysis, version and profile as the tokens. Null: a package
   * file the index does not know.
   */
  async fileView(fileId: string, profile: QueryProfile, current?: () => boolean): Promise<FileViewAnswer | null> {
    return (await this.analyzeView(fileId, profile, false, current))?.view ?? null;
  }

  async fileViewWithDependencies(fileId: string, profile: QueryProfile, current?: () => boolean): Promise<{ view: FileViewAnswer; read: UnitFiles } | null> {
    const answer = await this.analyzeView(fileId, profile, true, current);
    return answer?.read ? { view: answer.view, read: answer.read } : null;
  }

  private async analyzeView(fileId: string, profile: QueryProfile, includeDependencies: boolean, current = () => true):
    Promise<{ view: FileViewAnswer; read?: UnitFiles } | null> {
    const document = this.documents.get(fileId);
    const units = await this.unitsOf(fileId, profile, current);
    if (!units || !current() || document !== this.documents.get(fileId)) return null;
    // Wait for all passes to rebuild their include sets before discarding
    // sources. Most headers are still needed after a one-character edit.
    const evicted = this.packageUnits.takeEvictions();
    if (evicted || (document && this.pruneAfterView)) {
      this.packageUnits.releaseUnusedFiles(this.documents.keys());
      this.pruneAfterView = false;
    }
    const view = fileViewFromUnits(units, fileId, viewOf(fileId, profile));
    const read = includeDependencies ? this.filesReadBy(fileId, units) : undefined;
    if (document) {
      const diagnostics: Diagnostic[] = [];
      const file = isShaderFile(fileId) ? await this.analyzer.sourceFile(fileId) : null;
      if (!current() || document !== this.documents.get(fileId)) return null;
      if (file) {
        for (const issue of parseShaderLab(file).errors) {
          const start = file.positionOf(issue.start);
          const end = file.positionOf(Math.min(issue.end, file.text.length));
          diagnostics.push({ code: issue.code ?? "SL_PARSE", severity: issue.code ? "error" : "warning", message: issue.message,
            line: start.line, col: start.col, endLine: end.line, endCol: end.col,
            ...rewriteFixes(file, issue, similarNames(file.text.slice(issue.start, issue.end), issue.allowed ?? [])) });
        }
      }
      const seen = new Set<string>();
      for (const unit of units) addUnitDiagnostics(unit, fileId, diagnostics, seen);
      addPropertyDiagnostics(units, fileId, diagnostics);
      addUnusedLocals(units, fileId, diagnostics);
      if (fileId.toLowerCase().endsWith(".urtshader")) {
        const backend = unifiedRayTracingBackend(profile.keywords);
        const epilogue = unifiedRayTracingEpilogueId(backend);
        if (units.some(({ unit }) => unit.result.includes.some((include) => include.fromFileId === epilogue
          && (!include.targetFileId || !unit.result.files.has(include.targetFileId))))) {
          diagnostics.push({ code: "URT_RAYGEN_HEADER", severity: "warning",
            message: message("urt.raygenHeader", { backend }),
            line: 1, col: 1, endLine: 1, endCol: 1 });
        }
      }
      return { view: { ...view, diagnostics }, read };
    }
    return { view, read };
  }

  /** Files read, other paths tried, unresolved include literals and initial macros. Null for a package file the index does not know. */
  async unitFiles(fileId: string, profile: QueryProfile): Promise<UnitFiles | null> {
    const units = await this.unitsOf(fileId, profile);
    if (!units) return null;
    return this.filesReadBy(fileId, units);
  }

  private filesReadBy(fileId: string, units: UnitServices[]): UnitFiles {
    const files = new Set([fileId]);
    const paths = new Set<string>();
    const unresolved = new Set<string>();
    const injected = new Map<string, string>();
    for (const services of units) {
      const { unit } = services;
      for (const id of this.packageUnits.dependenciesOf(services)) paths.add(id);
      for (const id of unit.result.files.keys()) files.add(id);
      for (const include of unit.result.includes) if (include.targetFileId === null) unresolved.add(include.literal);
      for (const macro of unit.result.finalMacros.values()) {
        if (macro.predefined && !injected.has(macro.name)) injected.set(macro.name, macro.body.map((token) => token.text).join(" "));
      }
    }
    const candidates = [...paths].filter((id) => !files.has(id));
    return { files: [...files], candidates, unresolved: [...unresolved], injected: [...injected].sort(([a], [b]) => a.localeCompare(b)) };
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

  /** The keyword groups the unit that answers for `line` declares, each declaration once, and the unit's pass. */
  async passKeywords(fileId: string, line: number, profile: QueryProfile, current?: () => boolean):
    Promise<{ passName: string | null; groups: KeywordGroup[] } | null> {
    const unit = await this.unitAt(fileId, line, profile, current);
    if (!unit) return null;
    const groups = new Map<string, KeywordGroup>();
    for (const group of parseKeywordGroups(unit.unit.result.pragmas)) {
      const key = group.options.join(" ");
      if (group.options.some((option) => option !== "_") && !groups.has(key)) groups.set(key, group);
    }
    return { passName: unitPassName(unit), groups: [...groups.values()] };
  }

  /** What the program that answers for `line` includes. */
  async includeTrace(fileId: string, line: number, profile: QueryProfile, current = () => true): Promise<IncludeTrace | null> {
    const unit = await this.unitAt(fileId, line, profile, current);
    return unit && current() ? includeTrace(unit, this.includeResolver()) : null;
  }

  /** The same for a program by itself, whether its file is a document or not. */
  async programIncludeTrace({ shader, pass }: AnalysisHost, keywords: readonly string[], current = () => true): Promise<IncludeTrace | null> {
    await this.host.ready();
    const unit = current() ? await this.packageUnits.analyze(shader, normalized(keywords), pass ?? undefined, current) : null;
    return unit && current() ? includeTrace(unit, this.includeResolver()) : null;
  }

  /** Where the program that answers for `line` declares the name, in any file it reads. */
  async declarationsOf(fileId: string, line: number, name: string, profile: QueryProfile, current = () => true): Promise<FileLocation[]> {
    const unit = await this.unitAt(fileId, line, profile, current);
    if (!unit || !current()) return [];
    return [...collectUnitDeclarations(unit).values()].flatMap((rows) => rows.filter((row) => row.name === name));
  }

  /** The program that answers for `line`, preprocessed, and the pass it is of; null for a program without passes. */
  async preprocessed(fileId: string, line: number, profile: QueryProfile, current = () => true, format = false): Promise<(Preprocessed & { pass: PassId | null }) | null> {
    const unit = await this.unitAt(fileId, line, profile, current);
    return unit && current() ? { ...preprocessedText(unit.unit.result, format), pass: unit.unit.program?.pass ?? null } : null;
  }

  /** The hints for lines of the file: the #if of each #endif, and the types that macros stand for. */
  async inlayHints(fileId: string, first: number, last: number, wanted: { endif: boolean; macroTypes: boolean }, profile: QueryProfile, current = () => true):
    Promise<{ endif: InlayHint[]; macroTypes: InlayHint[] }> {
    const file = await this.analyzer.sourceFile(fileId);
    if (!file || !current()) return { endif: [], macroTypes: [] };
    const units = wanted.macroTypes ? await this.unitsOf(fileId, profile, current) ?? [] : [];
    if (!current()) return { endif: [], macroTypes: [] };
    const owners = isShaderFile(fileId) ? shaderLineOwners(parseShaderLab(file), viewOf(fileId, profile)) : null;
    return {
      endif: wanted.endif ? endifHints(file).filter(({ line }) => line >= first && line <= last) : [],
      macroTypes: units.flatMap((unit) => {
        const owned = unitLineFilter(owners && (unit.unit.program?.pass ?? null), owners);
        return macroTypeHints(unit, file, (line) => line >= first && line <= last && owned(line));
      }),
    };
  }

  /** How many variants the pragmas of each pass of a .shader allow, by stage, and the pragmas whose variants are not counted. */
  async passVariants(fileId: string, profile: QueryProfile, current = () => true):
    Promise<{ pass: PassId; stages: { stage: string; count: bigint }[]; uncounted: string[] }[]> {
    const units = isShaderFile(fileId) ? await this.unitsOf(fileId, profile, current) : null;
    return (units ?? []).flatMap(({ unit: { program, result } }) => {
      const pass = program?.pass;
      if (!pass) return [];
      const { stages, uncounted } = programStages(result.pragmas);
      const counted = variantStages(parseKeywordGroups(result.pragmas), [...new Set(stages)], []);
      return [{ pass, stages: counted.map(({ stage, declared }) => ({ stage, count: declared })), uncounted }];
    });
  }

  /** Where the file names keywords, by the unit that answers for the line, with every group that unit declares. */
  async keywordNames(fileId: string, profile: QueryProfile, current = () => true): Promise<UnitKeywords[]> {
    const units = await this.unitsOf(fileId, profile, current);
    if (!units || !current()) return [];
    let owners: ReadonlyMap<number, string> | null = null;
    return units.flatMap((unit) => {
      const file = unit.unit.result.files.get(fileId);
      if (!file) return [];
      const pass = isShaderFile(fileId) ? unit.unit.program?.pass ?? null : null;
      if (pass) owners ??= shaderLineOwners(parseShaderLab(file), viewOf(fileId, profile));
      const owned = unitLineFilter(pass, owners);
      const groups = parseKeywordGroups(unit.unit.result.pragmas);
      const names = keywordNames(file, new Set(groups.flatMap(({ options }) => options.filter((option) => option !== "_")))).filter(({ line }) => owned(line));
      return [{ passName: unitPassName(unit), groups, declared: groups.filter((group) => group.fileId === fileId && owned(group.line)), names,
        conditions: this.conditionsIn(unit, file, owned, profile) }];
    });
  }

  /** The names that conditions of the file test and no keyword list has, for the unit that answers for the line, with its shared code. */
  async conditionNames(fileId: string, line: number, profile: QueryProfile, current?: () => boolean): Promise<FileCondition[]> {
    const unit = await this.unitAt(fileId, line, profile, current);
    const file = unit?.unit.result.files.get(fileId);
    if (!unit || !file) return [];
    const pass = isShaderFile(fileId) ? unit.unit.program?.pass ?? null : null;
    return this.conditionsIn(unit, file, unitLineFilter(pass, pass && shaderLineOwners(parseShaderLab(file), pass)), profile);
  }

  private conditionsIn(unit: UnitServices, file: SourceFile, owned: (line: number) => boolean, profile: QueryProfile): FileCondition[] {
    return conditionNames(unit, file, owned, definesOf(profile)).map(({ defined, ...condition }) => {
      const location = defined && this.position(unit, defined.location);
      return { ...condition, defined: location && { value: defined!.body.map(({ text, leadingSpace }, at) => (at && leadingSpace ? " " : "") + text).join(""), location } };
    });
  }

  /** The passes of a .shader with the macros that their own lines define. */
  async passDefines(shader: string): Promise<{ pass: PassId; names: string[] }[]> {
    await this.host.ready();
    const file = await this.analyzer.sourceFile(shader);
    if (!file) return [];
    return parseShaderLab(file).subShaders.flatMap((sub) => sub.passes.flatMap(({ index, program }) => (!program ? [] : [{
      pass: { subShader: sub.index, pass: index },
      names: [...macroSources(file)].filter(([, sources]) => sources.some(({ start }) => {
        const line = file.lineOf(start);
        return line >= program.startLine && line <= program.endLine;
      })).map(([name]) => name),
    }])));
  }

  /**
   * The host choice of a file. A package header analyzed in a host pass: its
   * index host shader unless the profile names another, that shader's passes
   * that include it, the pass the index rule picks and the pass in use. A
   * .shader is its own host: its passes with a program, the one its shared
   * code shows as by default and the one in use. So is a compute shader, with
   * its kernels. False for a file no host
   * pass analyzes.
   */
  async analysisHost(fileId: string, profile: QueryProfile): Promise<AnalysisHostAnswer | false> {
    await this.host.ready();
    if (isShaderFile(fileId) || isWholeFileProgram(fileId)) {
      const file = await this.analyzer.sourceFile(fileId);
      if (!file) return false;
      const { choices, auto, active } = shaderViewPass(file, viewOf(fileId, profile));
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
   * holds the line, else the one its shared code shows as. For a compute
   * shader the kernel it is read as. Null for any other file, and for a
   * shader with no program pass.
   */
  async passAt(fileId: string, line: number, profile: QueryProfile): Promise<HostChoice | null> {
    const wholeFile = isWholeFileProgram(fileId);
    if (!isShaderFile(fileId) && !wholeFile) return null;
    await this.host.ready();
    const file = await this.analyzer.sourceFile(fileId);
    if (!file) return null;
    // The chosen kernel's pragma can be in a branch that the keywords skip.
    const kernel = wholeFile ? (await this.unitAt(fileId, line, profile))?.unit.program?.pass : null;
    const owner = wholeFile ? kernel && passKey(kernel) : lineOwner(file, line, viewOf(fileId, profile));
    return shaderViewPass(file, null).choices.find((choice) => passKey(choice) === owner) ?? null;
  }

  /**
   * The host pass of a header among the passes of `shaders` that include it,
   * each under its own shader's keywords, by the index's rule (`autoHostPass`);
   * else the first program without passes that does, with its first kernel that
   * does; null when none does. An
   * editor without an index picks among the shaders it has open.
   */
  async autoHost(fileId: string, shaders: readonly string[], keywordsOf: KeywordsOf, current = () => true): Promise<AnalysisHost | null> {
    const candidates = [];
    for (const shader of shaders.filter((id) => !isWholeFileProgram(id))) {
      if (!current()) return null;
      candidates.push({ shader, choices: await this.hostPasses(fileId, shader, await keywordsOf(shader), current) });
    }
    const picked = autoHostAmong(candidates);
    if (picked) return { shader: picked.shader, pass: { subShader: picked.choice.subShader, pass: picked.choice.pass } };
    const programs: AnalysisHost[] = [];
    for (const shader of shaders.filter((id) => isWholeFileProgram(id))) {
      const file = await this.analyzer.sourceFile(shader);
      if (file) programs.push(...wholeFilePasses(file).map((pass) => ({ shader, pass })));
    }
    return this.confirmHost(fileId, programs, keywordsOf, current);
  }

  /** The first candidate that includes the header under its own shader's keywords. */
  async confirmHost(fileId: string, candidates: readonly AnalysisHost[],
    keywordsOf: KeywordsOf, current: () => boolean,
  ): Promise<AnalysisHost | null> {
    await this.host.ready();
    for (const { shader, pass } of candidates) {
      if (!current()) return null;
      const keywords = normalized(await keywordsOf(shader));
      if (await this.packageUnits.passIncludes(fileId, { shader, pass }, keywords, current) && current()) return { shader, pass };
    }
    return null;
  }

  /** The passes of a shader that include the header under the keywords, in source order. */
  async hostPasses(fileId: string, shader: string, keywords: readonly string[], current = () => true): Promise<HostPassChoice[]> {
    await this.host.ready();
    return this.packageUnits.hostPasses(fileId, shader, current, normalized(keywords));
  }

  /** The passes of a .shader that have a program, or the kernels of a compute shader. */
  async programPasses(shader: string): Promise<ViewPassChoice[]> {
    await this.host.ready();
    const file = await this.analyzer.sourceFile(shader);
    return file ? shaderViewPass(file, null).choices : [];
  }

  /** The estimated size of the analyses kept, and of what may be kept. */
  cacheUsage(): CacheUsage {
    return addUsage(this.packageUnits.usage(), this.analyzer.prefixUsage());
  }

  /** Drop the analyses kept, and the sources only they needed. The next question about a file analyzes it again. */
  clearCache(): void {
    this.packageUnits.clear();
    this.analyzer.clearPrefixes();
    this.trials.clear();
    this.packageUnits.releaseUnusedFiles(this.documents.keys());
  }

  // ---- units ----

  /** The unit that answers for `line` of the file. */
  private async unitAt(fileId: string, line: number, profile: QueryProfile, current = () => true): Promise<UnitServices | null> {
    await this.host.ready();
    if (!current()) return null;
    const keywords = normalized(profile.keywords);
    if (this.documents.has(fileId)) {
      const hosted = await this.hostedUnit(fileId, profile.host, keywords, current);
      if (hosted) return hosted;
      const document = this.documents.get(fileId);
      if (!document) return null;
      if (!isShaderFile(fileId)) return this.packageUnits.analyze(fileId, keywords, viewOf(fileId, profile) ?? undefined, current);
      const owner = lineOwner(new SourceFile(fileId, document.text), line, viewOf(fileId, profile));
      const pass = this.shaderPasses(fileId).find((p) => passKey(p) === owner);
      return pass ? this.packageUnits.analyze(fileId, keywords, pass, current) : null;
    }
    return (await this.packageUnitsOf(fileId, keywords, profile.host, line, current))?.[0] ?? null;
  }

  /** Every unit of the file: one per program pass of a .shader, else the file's. Null: a package file the index does not know. */
  private async unitsOf(fileId: string, profile: QueryProfile, current = () => true): Promise<UnitServices[] | null> {
    await this.host.ready();
    if (!current()) return null;
    const keywords = normalized(profile.keywords);
    if (!this.documents.has(fileId)) return this.packageUnitsOf(fileId, keywords, profile.host, undefined, current);
    const hosted = await this.hostedUnit(fileId, profile.host, keywords, current);
    if (hosted) return [hosted];
    if (!this.documents.has(fileId)) return null;
    const passes = isShaderFile(fileId) ? this.shaderPasses(fileId) : [viewOf(fileId, profile) ?? undefined];
    const out: UnitServices[] = [];
    for (const pass of passes) {
      if (!current()) return null;
      const unit = await this.packageUnits.analyze(fileId, keywords, pass, current);
      if (unit) out.push(unit);
    }
    return out;
  }

  /**
   * A header document analyzed in a pass of the profile's host shader (its
   * auto pass when the profile names none). Null when that pass does not
   * include the header, unless the host assumes it: it is then analyzed alone.
   */
  private async hostedUnit(fileId: string, host: AnalysisHost | null, keywords: string[], current: () => boolean): Promise<UnitServices | null> {
    if (!host || isShaderFile(fileId)) return null;
    const pass = host.pass ?? (isWholeFileProgram(host.shader) ? undefined : (await this.packageUnits.hostPass(fileId, host, current)).active);
    if (pass === null) return null;
    const unit = await this.packageUnits.analyze(host.shader, keywords, pass, current, host.assumed && fileId);
    return unit?.unit.result.files.has(fileId) ? unit : null;
  }

  // Units of a package file in the context the index used (shared with check:file-view).
  private async packageUnitsOf(fileId: string, keywords: string[], host: AnalysisHost | null, line: number | undefined, current: () => boolean): Promise<UnitServices[] | null> {
    const context = await this.host.packageContext(fileId);
    return context ? this.packageUnits.unitsFor(fileId, context, keywords, line, host, current) : null;
  }

  // Program passes of a .shader document (each is its own translation unit).
  private shaderPasses(fileId: string): PassId[] {
    const document = this.documents.get(fileId)!;
    const cached = this.programs.get(fileId);
    if (cached?.version === document.version) return cached.passes;
    const passes = parseShaderLab(new SourceFile(fileId, document.text)).subShaders
      .flatMap((sub) => sub.passes.flatMap((pass) => (pass.program ? [{ subShader: sub.index, pass: pass.index }] : [])));
    this.programs.set(fileId, { version: document.version, passes });
    return passes;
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

const definesOf = ({ keywords }: QueryProfile) => splitProfileKeywords(keywords, null).defines;

const normalized = (keywords: readonly string[]) => [...new Set(keywords)].sort();
