import { setImmediate } from "node:timers/promises";
import { includeEditSite, includedDeclaration, isUndeclared, keepsIncludeBehavior, offeredDeclarations, type IncludeDeclaration } from "@clerin/shader-engine/language-service/include-trial";
import { dialectNames } from "@clerin/shader-engine/language-service/dialect-names";
import { completionsAt, nameFit } from "@clerin/shader-engine/language-service/completion";
import type { QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { isDeprecatedFile } from "@clerin/shader-engine/preprocess/include-resolver";
import { TEXTURE_HELPERS } from "@clerin/shader-engine/shaderlab/material-properties";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { Position } from "@clerin/shader-engine/text/source-file";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isShaderHeader, type UnityProject } from "../protocol";
import type { ProjectIndex } from "./project-index";
import { TrialSources } from "./trial-sources";

export type AutoIncludeQuery = {
  kind: "autoInclude";
  fileId: string;
  positions: readonly Position[];
  profile: QueryProfile;
  openDocuments: ReadonlyMap<string, string>;
  completion: boolean;
  currentIndex: boolean;
};

export type IncludeSuggestion = {
  name: string;
  kind: string;
  line: number;
  startCol: number;
  endCol: number;
  insert: Position;
  text: string;
  headers: string[];
};

const catalogs = new WeakMap<ProjectIndex, Map<string, IncludeDeclaration[]>>();
const packageOf = (id: string) => /^Packages\/[^/]+/.exec(id)?.[0];
const publicLibrary = (id: string) => /^Packages\/[^/]+\/ShaderLibrary\//.test(id);
/** Whether a package's shader declares it for itself, such as the `_MainTex` of the terrain. */
const isShadersVariable = ({ fileId, kind }: IncludeDeclaration) => kind === "variable" && fileId.startsWith("Packages/") && !publicLibrary(fileId);
/** The headers that declare the material of a shader. */
const materialHeadersOf = (known: ReadonlyMap<string, readonly IncludeDeclaration[]>) => new Set(known.get("UnityPerMaterial")?.map(({ fileId }) => fileId));

/** Populate the worker's derived lookup before publishing a snapshot, without serializing it. */
export async function includeCatalog(index: ProjectIndex, current: () => boolean, yieldAnalysis: () => Promise<void> = setImmediate): Promise<Map<string, IncludeDeclaration[]> | null> {
  const cached = catalogs.get(index);
  if (cached) return cached;
  const names = new Map<string, Map<string, IncludeDeclaration>>();
  for (const [i, unit] of index.units.entries()) {
    if (i && i % 4 === 0) await yieldAnalysis();
    if (!current()) return null;
    for (const [fileId, rows] of unit.files) {
      if (!isShaderHeader(fileId)) continue;
      for (const { name, kind } of rows) {
        if (kind === "keyword") continue;
        const declarations = names.get(name) ?? new Map<string, IncludeDeclaration>();
        const key = `${fileId}:${kind}`;
        if (declarations.has(key)) continue;
        declarations.set(key, { fileId, kind });
        names.set(name, declarations);
      }
    }
  }
  const result = new Map([...names].map(([name, declarations]) => [name, [...declarations.values()]]));
  catalogs.set(index, result);
  return result;
}

const plansOf = new WeakMap<ProjectIndex, Map<string, string[][]>>();

/** The headers to include for a name of the `declarations`, the likeliest first. Names of the same files share them. */
function entryPlans(index: ProjectIndex, declarations: readonly IncludeDeclaration[], materialHeaders: ReadonlySet<string>): string[][] {
  const known = plansOf.get(index) ?? new Map<string, string[][]>();
  plansOf.set(index, known);
  const origins = new Set(declarations.map(({ fileId }) => fileId));
  const key = [...origins].sort().join("\n");
  const plans = known.get(key) ?? findPlans(index, origins, materialHeaders);
  known.set(key, plans);
  return plans;
}

function findPlans(index: ProjectIndex, origins: ReadonlySet<string>, materialHeaders: ReadonlySet<string>): string[][] {
  // By pass, not by shader: a header of one special pass must not weigh as much as one that every pass reads.
  type Users = Set<ProjectIndex["units"][number]>;
  const entries = new Map<string, { users: Users; earlier: Map<string, Users> }>();
  for (const unit of index.units) {
    // Any package's passes: URP's show that the names of Core come with URP's own Core.hlsl.
    if (!isShaderFile(unit.fileId) || !unit.fileId.startsWith("Packages/") || ![...origins].some((id) => unit.files.has(id))) continue;
    // Follow actual edges in this pass, including imports made by its implementation headers.
    const routes = new Set([...origins].filter((id) => unit.files.has(id)));
    for (let i = unit.includes.length - 1; i >= 0; i--) {
      const edge = unit.includes[i];
      if (edge.targetFileId && routes.has(edge.targetFileId)) routes.add(edge.fromFileId);
    }
    const earlier = new Set<string>();
    for (const { fromFileId, targetFileId, skippedByGuard } of unit.includes) {
      if (!targetFileId || skippedByGuard || !isShaderHeader(targetFileId)) continue;
      const entry = fromFileId === unit.fileId || (publicLibrary(targetFileId) && !publicLibrary(fromFileId));
      if (!entry) continue;
      if (routes.has(targetFileId)) {
        const fact = entries.get(targetFileId) ?? { users: new Set(), earlier: new Map<string, Users>() };
        fact.users.add(unit);
        for (const header of earlier) {
          if (header === targetFileId || routes.has(header) || !publicLibrary(header) || packageOf(header) !== packageOf(targetFileId)) continue;
          const users = fact.earlier.get(header) ?? new Set();
          users.add(unit);
          fact.earlier.set(header, users);
        }
        entries.set(targetFileId, fact);
      }
      earlier.add(targetFileId);
    }
  }
  const usersOf = (header: string) => [...entries.get(header)?.users ?? []];
  // A public header that one shader alone enters is that shader's: SSAO.hlsl also brings the normals texture. The header with the declaration goes before it.
  const place = (header: string) => {
    if (!publicLibrary(header)) return entries.has(header) ? 3 : 4;
    if (new Set(usersOf(header).map(({ fileId }) => fileId)).size > 1) return 0;
    return origins.has(header) ? 1 : 2;
  };
  // Of two headers that about as many passes read, the one with the declaration.
  const weight = (header: string) => usersOf(header).length * (origins.has(header) ? 2 : 1);
  const plans: string[][] = [];
  // Never a deprecated header, or one that brings the UnityPerMaterial of another shader.
  const offered = [...new Set([...entries.keys(), ...origins])].filter((header) => !isDeprecatedFile(header) && (origins.has(header) || !materialHeaders.has(header)));
  // Where the likeliest kind of header is refused, a less likely one that works would be a guess. The project's own headers are no guess.
  const best = Math.min(...offered.map(place));
  const ranked = offered.filter((header) => place(header) === best || !packageOf(header)).sort((a, b) => place(a) - place(b) || weight(b) - weight(a) ||
    (index.files.get(a)?.length ?? 0) - (index.files.get(b)?.length ?? 0) || a.localeCompare(b));
  for (const header of ranked) {
    plans.push([header]);
    const previous = [...entries.get(header)?.earlier ?? []].sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b))[0]?.[0];
    if (previous) plans.push([previous, header]);
  }
  return plans;
}

/**
 * The headers that bring a name, each set in the order to include them, the
 * likeliest first. None for one that only shaders declare, or that is a
 * variable of a package's shader.
 */
export async function includesOf(index: ProjectIndex, name: string, current: () => boolean): Promise<string[][]> {
  const known = await includeCatalog(index, current);
  const declarations = (known?.get(name) ?? []).filter((declared) => !isShadersVariable(declared));
  return known && declarations.length ? entryPlans(index, declarations, materialHeadersOf(known)) : [];
}

/** Headers tried for one request. */
const MAX_TRIALS = 16;
/** A completion list is waited for at each key: after this time it tries no other header, and the next key goes on with them. */
const COMPLETION_TRIAL_MS = 30;
/** With this many names, or the one typed to its end, a list is worth no more waiting: further letters make room for the others. */
const ENOUGH_NAMES = 20;
/** Names of a completion list, and how many of them may fit only from a later word on. */
const MAX_NAMES = 200;
const MAX_INNER_NAMES = 20;

// Only the project whose shader is being typed in needs its trials fast.
let sources: TrialSources | undefined;

/** The names that including some headers offers, with where they are declared; null when they cannot be included. */
type Offers = ReadonlyMap<string, readonly IncludeDeclaration[]> | null;
/** What was tried for the word being typed, by the include lines. It holds while nothing but the word changes. */
let typing: { fileId: string; around: string; tried: Map<string, Offers> } | undefined;
let lastTrials: Promise<unknown> = Promise.resolve();

/** A file changed on disk: trials read it again. */
export function trialSourceChanged(root: string, fileId: string): void {
  if (sources?.project.root === root) sources.diskChanged(fileId);
}

/**
 * The declarations of a name whose header can be what is missing. Unity's own
 * headers are not, for the variables a shader declares itself: of its
 * properties, and those a package's shader has in its own header. Nor for
 * what HLSL writes otherwise.
 */
function declarationsOf(file: SourceFile, known: ReadonlyMap<string, readonly IncludeDeclaration[]>, readOnly: (fileId: string) => boolean) {
  const properties = isShaderFile(file.fileId) ? parseShaderLab(file).properties : [];
  const own = new Set(properties.flatMap(({ name }) => [name, `sampler${name}`, ...TEXTURE_HELPERS.map((end) => name + end)]));
  const found = new Map<string, readonly IncludeDeclaration[]>();
  return (name: string): readonly IncludeDeclaration[] => {
    let rows = found.get(name);
    if (!rows) {
      const ofShader = own.has(name) || dialectNames(name) !== undefined;
      rows = (known.get(name) ?? []).filter((declared) => !readOnly(declared.fileId) || !(ofShader || isShadersVariable(declared)));
      found.set(name, rows);
    }
    return rows;
  };
}

/** Trials share their sources, so they run one after another. */
export function autoInclude(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: AutoIncludeQuery,
  current: () => boolean,
): Promise<IncludeSuggestion[]> {
  const run = lastTrials.then(() => tryIncludes(index, project, platform, query, current));
  lastTrials = run.catch(() => undefined);
  return run;
}

async function tryIncludes(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: AutoIncludeQuery,
  current: () => boolean,
): Promise<IncludeSuggestion[]> {
  const { fileId, profile, openDocuments } = query;
  const overlay = openDocuments.get(fileId);
  // A .shader's own pass can be its host. A header's belongs to others.
  if (overlay === undefined || !current() || (profile.host && profile.host.shader !== fileId)) return [];
  // Changing a shared header would require validating its other consumers.
  if (isShaderHeader(fileId) && (!query.currentIndex || index.unreadableFiles.length || index.includedBy.has(fileId) || index.unmodeledIncludes.size ||
    [...index.files.values()].some((edges) => edges.some((edge) => edge.targetFileId === fileId)))) return [];
  if (sources?.project.root !== project.root) {
    typing = undefined;
    sources = new TrialSources(project, platform, { changed: (id) => {
      if (id !== typing?.fileId) typing = undefined;
    } });
  }
  const { files, analyzer } = sources;
  if (files.readOnly(fileId)) return [];
  sources.open(openDocuments);
  const file = new SourceFile(fileId, overlay);
  const known = await includeCatalog(index, current);
  if (!known || !current()) return [];
  const declarations = declarationsOf(file, known, (id) => files.readOnly(id));
  const materialHeaders = materialHeadersOf(known);
  let trials = 0;
  const answers: IncludeSuggestion[] = [];
  for (const at of query.positions) {
    if (!current() || trials >= MAX_TRIALS) break;
    const site = includeEditSite(file, at);
    if (!site || (query.completion && site.prefix.length < 2)) continue;
    const original = file.text.slice(site.start, site.end);
    const fits = query.completion ? [...known.keys()].flatMap((name) => {
      const fit = nameFit(name, site.prefix);
      return fit === null || !declarations(name).length ? [] : [{ name, fit }];
    }) : declarations(original).length ? [{ name: original, fit: 0 }] : [];
    if (!fits.length) continue;
    const options = { keywords: [...profile.keywords], pass: site.pass ?? undefined, cancelled: () => !current() };
    const base = (await analyzer.analyze(fileId, at.line, options))?.services;
    if (!base || !current()) continue;
    const pp = base.unit.result;
    const written = pp.tokens.findIndex((token) => token.fileId === fileId && token.start === site.start && !token.expansion);
    if (written < 0 || (!query.completion && !isUndeclared(base, written))) continue;
    const visible = new Set(query.completion ? completionsAt(base, fileId, at.line, at.col).map(({ label }) => label) : []);
    const included = new Set([...pp.files.keys(), ...pp.includes.flatMap((edge) => edge.targetFileId ? [edge.targetFileId] : [])]);
    // Few headers are tried, so those that the project's passes read most go first.
    const readers = (name: string) => Math.max(...declarations(name).map((declared) => index.includedBy.get(declared.fileId)?.size ?? 0));
    const typed = site.prefix.toLowerCase();
    const names = fits.filter(({ name }) => !visible.has(name) && !declarations(name).some((declared) => included.has(declared.fileId)))
      .map((entry) => ({ ...entry, whole: entry.name.toLowerCase() === typed, readers: readers(entry.name) }))
      .sort((a, b) => Number(b.whole) - Number(a.whole) || a.fit - b.fit || b.readers - a.readers || a.name.length - b.name.length || a.name.localeCompare(b.name));
    const around = JSON.stringify([file.text.slice(0, site.start), file.text.slice(site.end), profile]);
    if (query.completion && (typing?.fileId !== fileId || typing.around !== around)) typing = { fileId, around, tried: new Map() };
    const tried = query.completion ? typing!.tried : new Map<string, Offers>();
    const include = async (headers: readonly string[], text: string): Promise<Offers> => {
      sources!.set(fileId, file.text.slice(0, site.insert) + text + file.text.slice(site.insert));
      const trial = (await analyzer.analyze(fileId, at.line + headers.length, options))?.services;
      sources!.set(fileId, overlay);
      const edited = trial?.unit.result.files.get(fileId);
      if (!trial || !edited || headers.some((id) => !trial.unit.result.files.has(id)) || !keepsIncludeBehavior(base, trial, fileId, site, text.length)) return null;
      const start = site.start + text.length;
      if (query.completion) return offeredDeclarations(trial, edited, start);
      const bound = includedDeclaration(trial, edited, start, original, declarations(original));
      return new Map(bound ? [[original, [bound]]] : []);
    };
    const edits = new Map<string[][], { headers: string[]; text: string }[]>();
    const editsFor = (name: string) => {
      const plans = entryPlans(index, declarations(name), materialHeaders);
      const ready = edits.get(plans) ?? plans.flatMap((plan) => {
        const headers = plan.filter((id) => !included.has(id));
        if (!headers.length || headers.at(-1) !== plan.at(-1) || headers.some((id) => /[\r\n"\\]/.test(id))) return [];
        return [{ headers, text: headers.map((id) => `${site.indent}#include "${id}"\n`).join("") }];
      });
      edits.set(plans, ready);
      return ready;
    };
    const boundBy = (text: string, name: string) => {
      const offered = tried.get(text)?.get(name);
      return declarations(name).find(({ fileId: declared, kind }) => offered?.some((one) => one.fileId === declared && one.kind === kind));
    };
    // The likeliest edit that was not refused: a later one that is known to work must not take the place of one not tried yet.
    const editOf = (name: string) => {
      for (const edit of editsFor(name)) {
        const bound = boundBy(edit.text, name);
        if (bound || !tried.has(edit.text)) return { ...edit, bound };
      }
      return null;
    };
    const works = (name: string) => [...tried.keys()].some((text) => boundBy(text, name)) && !!editOf(name)?.bound;
    const hasEnough = () => {
      let count = 0;
      return names.some(({ name }) => works(name) && ++count >= ENOUGH_NAMES);
    };
    let enough = hasEnough();
    const started = performance.now();
    const mayTry = () => query.completion ? trials === 0 || performance.now() - started < COMPLETION_TRIAL_MS : trials < MAX_TRIALS;
    let found = 0;
    let inner = 0;
    for (const { name, fit, whole } of names) {
      if (!current() || found >= MAX_NAMES) break;
      if (fit === 2 && inner >= MAX_INNER_NAMES) break;
      // Finding the headers of a name takes time too, so only for one that they can still be tried for.
      const open = () => (whole || !enough) && mayTry();
      if (!open() && !works(name)) continue;
      let edit = editOf(name);
      while (edit && !edit.bound && open()) {
        trials++;
        const offers = await include(edit.headers, edit.text);
        if (!current()) return answers;
        tried.set(edit.text, offers);
        if (offers) enough ||= hasEnough();
        edit = editOf(name);
      }
      if (!edit?.bound) continue;
      if (whole) enough = true;
      answers.push({ name, kind: edit.bound.kind, line: at.line, startCol: file.positionOf(site.start).col,
        endCol: file.positionOf(site.end).col, insert: file.positionOf(site.insert), headers: edit.headers, text: edit.text });
      found++;
      if (fit === 2) inner++;
    }
  }
  return answers;
}
