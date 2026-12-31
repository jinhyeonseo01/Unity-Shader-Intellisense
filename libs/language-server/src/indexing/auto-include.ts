// Includes to add to a file for the names it lacks. Each is tried: the file is
// analyzed with the line in it before anyone is given the edit. A completion
// list does not wait for that: it has the names that the index knows, and the
// one that is picked is tried.
import { beforeIncludeSite, includeEditSite, includedDeclaration, includeEffect, offeredDeclarations, type IncludeDeclaration, type IncludeEditSite } from "@clerin/shader-engine/language-service/include-trial";
import { headerNeeds, undeclaredNames } from "@clerin/shader-engine/language-service/undeclared-names";
import { dialectNames } from "@clerin/shader-engine/language-service/dialect-names";
import { completionsAt, nameFit, nameKindsAt } from "@clerin/shader-engine/language-service/completion";
import type { QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { TEXTURE_HELPERS } from "@clerin/shader-engine/shaderlab/material-properties";
import { isShaderFile, parseShaderLab } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { Position } from "@clerin/shader-engine/text/source-file";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { isShaderHeader, type UnityProject } from "../protocol";
import { projectKeywords } from "../project/project-keywords";
import { entryPlans, includeCatalog, isPublicHeader, isShadersVariable, materialHeadersOf } from "./include-plans";
import type { ProjectIndex } from "./project-index";
import { TrialSources } from "./trial-sources";

export type AutoIncludeQuery = {
  kind: "autoInclude";
  fileId: string;
  positions: readonly Position[];
  profile: QueryProfile;
  openDocuments: ReadonlyMap<string, string>;
  completion: boolean;
  /** Whether a completion list may have names whose include was not tried. One of them is asked for again as `picked`. */
  untried?: boolean;
  /** The one name of the completion list to find an include for. */
  picked?: string;
  currentIndex: boolean;
};

export type IncludeSuggestion = {
  /** What the include is for. */
  name: string;
  kind: string;
  line: number;
  startCol: number;
  endCol: number;
  insert: Position;
  text: string;
  headers: string[];
  /** The code was analyzed with the include. Otherwise it is the likeliest one, and no edit to make yet. */
  tried: boolean;
};

/**
 * What to include to use a name. `needs`: names that the headers use and that
 * the shader has to declare before them. `verified`: a pass that has nothing
 * but these lines knows the name, and all of its code reads.
 */
export type IncludeSet = { headers: string[]; needs: string[]; verified: boolean };

const includeLines = (headers: readonly string[], indent = "") => headers.map((id) => `${indent}#include "${id}"\n`).join("");

/** Header sets tried in a pass of their own for one name. */
const MAX_SETS = 8;
const EMPTY_SHADER = "Assets/Include trial.shader";

/**
 * The first headers that work in a pass without other code, and otherwise
 * those that need the least before them. Null for a name that only shaders
 * declare, or that is a variable of a package's shader.
 */
export function includeSetOf(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, name: string, current: () => boolean): Promise<IncludeSet | null> {
  return inTurn(async () => {
    const known = await includeCatalog(index, current);
    const declarations = (known?.get(name) ?? []).filter((declared) => !isShadersVariable(declared));
    if (!known || !declarations.length) return null;
    const held = trialSources(project, platform);
    const plans = entryPlans(index, declarations, materialHeadersOf(known));
    let best: IncludeSet | null = null;
    for (const headers of plans.slice(0, MAX_SETS)) {
      const text = `Shader "Trial" { SubShader { Pass {\nHLSLPROGRAM\n${includeLines(headers)}ENDHLSL\n} } }`;
      held.open(new Map([[EMPTY_SHADER, text]]));
      const services = (await held.analyzer.analyze(EMPTY_SHADER, 3, { keywords: projectKeywords(project, EMPTY_SHADER), cancelled: () => !current() }))?.services;
      if (!current()) return null;
      if (!services) continue;
      const { bound, macros, ast, result } = services.unit;
      const declared = [...bound.symbols.values(), ...macros.symbols.values()].some((symbol) => symbol.name === name && declarations.some(({ fileId }) => fileId === symbol.location.fileId));
      if (!declared) continue;
      const needs = [...new Set(undeclaredNames(services).map((undeclared) => undeclared.name))];
      const verified = !needs.length && !ast.errors.length && result.includes.every(({ targetFileId }) => targetFileId !== null);
      if (verified) return { headers, needs, verified };
      if (!best || needs.length < best.needs.length) best = { headers, needs, verified };
    }
    // Declared with other keywords, or in a header that nothing here can read.
    return best ?? (plans.length ? { headers: plans[0], needs: [], verified: false } : null);
  });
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
function inTurn<T>(trial: () => Promise<T>): Promise<T> {
  const run = lastTrials.then(trial);
  lastTrials = run.catch(() => undefined);
  return run;
}

function trialSources(project: UnityProject, platform: NodeJS.Platform): TrialSources {
  if (sources?.project.root === project.root) return sources;
  typing = undefined;
  return sources = new TrialSources(project, platform, { changed: (id) => {
    if (id !== typing?.fileId) typing = undefined;
  } });
}

export const autoInclude = (index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: AutoIncludeQuery, current: () => boolean): Promise<IncludeSuggestion[]> =>
  inTurn(() => tryIncludes(index, project, platform, query, current));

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
  const held = trialSources(project, platform);
  const { files, analyzer } = held;
  if (files.readOnly(fileId)) return [];
  held.open(openDocuments);
  const file = new SourceFile(fileId, overlay);
  const known = await includeCatalog(index, current);
  if (!known || !current()) return [];
  const declarations = declarationsOf(file, known, (id) => files.readOnly(id));
  const materialHeaders = materialHeadersOf(known);
  let trials = 0;
  const analyzed = async (site: IncludeEditSite, line: number) =>
    (await analyzer.analyze(fileId, line, { keywords: [...profile.keywords], pass: site.pass ?? undefined, cancelled: () => !current() }))?.services;
  /** The program with the lines of the headers in it. */
  const including = async (site: IncludeEditSite, line: number, headers: readonly string[], text: string) => {
    held.set(fileId, file.text.slice(0, site.insert) + text + file.text.slice(site.insert));
    const trial = await analyzed(site, line + headers.length);
    held.set(fileId, overlay);
    return trial;
  };
  /** What to include before a header, for a name that it uses. */
  const beforeHeader = async (at: Position, site: IncludeEditSite): Promise<IncludeSuggestion[]> => {
    const base = await analyzed(site, at.line);
    if (!base || !current()) return [];
    const [include, needs] = [...headerNeeds(base, fileId)].find(([{ line }]) => line === at.line) ?? [];
    const name = needs?.[0].name;
    if (!include || name === undefined || !declarations(name).length) return [];
    for (const headers of entryPlans(index, declarations(name), materialHeaders)) {
      if (trials >= MAX_TRIALS) break;
      if (headers.includes(include.targetFileId!)) continue;
      trials++;
      const text = includeLines(headers, site.indent);
      const trial = await including(site, at.line, headers, text);
      if (!current()) return [];
      // The code of the header reads otherwise with the macros it lacked: only a new problem speaks against it.
      if (!trial || undeclaredNames(trial).some((undeclared) => undeclared.name === name) || includeEffect(base, trial, fileId, site, text.length).newProblem) continue;
      return [{ name, kind: "header", line: at.line, startCol: at.col, endCol: at.col, insert: file.positionOf(site.insert), headers, text, tried: true }];
    }
    return [];
  };
  /** What to include for the word at the position: the name it is, or those it may become. */
  const forWord = async (at: Position, site: IncludeEditSite): Promise<IncludeSuggestion[]> => {
    if (query.completion && site.prefix.length < 2) return [];
    const original = file.text.slice(site.start, site.end);
    const { picked } = query;
    const one = picked ?? (query.completion ? null : original);
    const fits = one === null ? [...known.keys()].flatMap((name) => {
      const fit = nameFit(name, site.prefix);
      return fit === null || !declarations(name).length ? [] : [{ name, fit }];
    }) : declarations(one).length ? [{ name: one, fit: 0 }] : [];
    if (!fits.length) return [];
    const base = await analyzed(site, at.line);
    if (!base || !current()) return [];
    const pp = base.unit.result;
    const written = pp.tokens.findIndex((token) => token.fileId === fileId && token.start === site.start && !token.expansion);
    if (written < 0 || (!query.completion && !undeclaredNames(base).some(({ token }) => token === written))) return [];
    const visible = new Set(query.completion ? completionsAt(base, fileId, at.line, at.col).map(({ label }) => label) : []);
    const kinds = query.completion ? nameKindsAt(base, fileId, at.line, at.col) : [];
    if (query.completion && !kinds.length) return [];
    const included = new Set([...pp.files.keys(), ...pp.includes.flatMap((edge) => edge.targetFileId ? [edge.targetFileId] : [])]);
    const isOwn = (declared: IncludeDeclaration) => !files.readOnly(declared.fileId);
    // A name of the project's own header or of a package's public one is no guess, so the list has it before its include is tried.
    const sure = (name: string) => query.untried ? declarations(name).find((declared) => kinds.includes(declared.kind) && (isOwn(declared) || isPublicHeader(declared.fileId))) : undefined;
    // The project's own names go first, then those that its passes read most.
    const readers = (name: string) => Math.max(...declarations(name).map((declared) => index.includedBy.get(declared.fileId)?.size ?? 0));
    const typed = site.prefix.toLowerCase();
    // A macro may stand for a type, which only its definition shows.
    const suits = (name: string) => !query.completion || declarations(name).some(({ kind }) => kind === "macro" || kinds.includes(kind));
    const names = fits.filter(({ name }) => !visible.has(name) && suits(name) && !declarations(name).some((declared) => included.has(declared.fileId)))
      .map((entry) => ({ ...entry, whole: entry.name.toLowerCase() === typed, own: declarations(entry.name).some(isOwn), readers: readers(entry.name) }))
      .sort((a, b) => Number(b.whole) - Number(a.whole) || a.fit - b.fit || Number(b.own) - Number(a.own) || b.readers - a.readers || a.name.length - b.name.length || a.name.localeCompare(b.name));
    const around = JSON.stringify([file.text.slice(0, site.start), file.text.slice(site.end), profile]);
    if (query.completion && (typing?.fileId !== fileId || typing.around !== around)) typing = { fileId, around, tried: new Map() };
    const tried = query.completion ? typing!.tried : new Map<string, Offers>();
    const include = async (headers: readonly string[], text: string): Promise<Offers> => {
      const trial = await including(site, at.line, headers, text);
      const edited = trial?.unit.result.files.get(fileId);
      if (!trial || !edited || headers.some((id) => !trial.unit.result.files.has(id))) return null;
      const { newProblem, sameCode } = includeEffect(base, trial, fileId, site, text.length);
      if (newProblem || !sameCode) return null;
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
        return [{ headers, text: includeLines(headers, site.indent) }];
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
    const listed = (name: string) => sure(name) !== undefined || works(name);
    const hasEnough = () => {
      let count = 0;
      return names.some(({ name, whole }) => listed(name) && (whole || ++count >= ENOUGH_NAMES));
    };
    const refused = (name: string) => editsFor(name).filter(({ text }) => tried.get(text) === null).length;
    const started = performance.now();
    const mayTry = () => query.completion && picked === undefined ? trials === 0 || performance.now() - started < COMPLETION_TRIAL_MS : trials < MAX_TRIALS;
    let enough = hasEnough();
    // Finding the headers of a name takes time too, so only for the first ones that wait for a trial.
    const waiting = names.filter(({ name }) => !listed(name)).slice(0, ENOUGH_NAMES);
    while (current() && mayTry()) {
      // A name that many headers declare must not keep the others from their first trial.
      const [next] = waiting.filter(({ name, whole }) => (whole || !enough) && !works(name) && editOf(name))
        .map((entry) => ({ ...entry, refused: entry.whole ? 0 : refused(entry.name) })).sort((a, b) => a.refused - b.refused);
      if (!next) break;
      const { headers, text } = editOf(next.name)!;
      trials++;
      const offers = await include(headers, text);
      if (!current()) return [];
      tried.set(text, offers);
      if (offers) enough ||= hasEnough();
    }
    const answers: IncludeSuggestion[] = [];
    let inner = 0;
    for (const { name, fit } of names) {
      if (answers.length >= MAX_NAMES || (fit === 2 && inner >= MAX_INNER_NAMES)) break;
      const edit = listed(name) ? editOf(name) : null;
      const declared = edit?.bound ?? sure(name);
      if (!edit || !declared) continue;
      answers.push({ name, kind: declared.kind, line: at.line, startCol: file.positionOf(site.start).col, endCol: file.positionOf(site.end).col,
        insert: file.positionOf(site.insert), headers: edit.headers, text: edit.text, tried: !!edit.bound });
      if (fit === 2) inner++;
    }
    return answers;
  };

  const suggestions: IncludeSuggestion[] = [];
  for (const at of query.positions) {
    if (!current() || trials >= MAX_TRIALS) break;
    const header = query.completion ? null : beforeIncludeSite(file, at);
    const word = header ? null : includeEditSite(file, at);
    if (header) suggestions.push(...await beforeHeader(at, header));
    else if (word) suggestions.push(...await forWord(at, word));
  }
  return suggestions;
}
