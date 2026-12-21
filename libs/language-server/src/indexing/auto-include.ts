import { setImmediate } from "node:timers/promises";
import { includeEditSite, includedDeclaration, keepsIncludeBehavior, type IncludeDeclaration } from "@clerin/shader-engine/language-service/include-trial";
import type { Position, QueryProfile } from "@clerin/shader-engine/language-service/language-service";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { diskProjectHost, isShaderHeader, ProjectFiles } from "../project/project-files";
import type { UnityProject } from "../protocol";
import type { ProjectIndex } from "./project-index";

export type AutoIncludeQuery = {
  kind: "autoInclude";
  fileId: string;
  positions: readonly Position[];
  profile: QueryProfile;
  openDocuments: ReadonlyMap<string, string>;
  completion: boolean;
  visibleNames?: readonly string[];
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

/** Populate the worker's derived lookup before publishing a snapshot, without serializing it. */
export async function includeCatalog(index: ProjectIndex, current: () => boolean): Promise<Map<string, IncludeDeclaration[]> | null> {
  const cached = catalogs.get(index);
  if (cached) return cached;
  const names = new Map<string, Map<string, IncludeDeclaration>>();
  for (const [i, unit] of index.units.entries()) {
    if (i && i % 16 === 0) await setImmediate();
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

function entryPlans(index: ProjectIndex, declarations: readonly IncludeDeclaration[]): string[][] {
  const origins = new Set(declarations.map((x) => x.fileId));
  const entries = new Map<string, { users: Set<string>; earlier: Map<string, Set<string>> }>();
  for (const unit of index.units) {
    const owner = packageOf(unit.fileId);
    if (!unit.pass || !owner || ![...origins].some((id) => packageOf(id) === owner && unit.files.has(id))) continue;
    // Follow actual edges in this pass, including imports made by its implementation headers.
    const routes = new Set([...origins].filter((id) => unit.files.has(id)));
    for (const edge of [...unit.includes].reverse()) {
      if (edge.targetFileId && routes.has(edge.targetFileId)) routes.add(edge.fromFileId);
    }
    const earlier = new Set<string>();
    for (const { fromFileId, targetFileId, skippedByGuard } of unit.includes) {
      if (!targetFileId || skippedByGuard || packageOf(targetFileId) !== owner || !isShaderHeader(targetFileId)) continue;
      const entry = fromFileId === unit.fileId || (publicLibrary(targetFileId) && !publicLibrary(fromFileId));
      if (!entry) continue;
      if (routes.has(targetFileId)) {
        const fact = entries.get(targetFileId) ?? { users: new Set<string>(), earlier: new Map<string, Set<string>>() };
        fact.users.add(unit.fileId);
        for (const header of earlier) {
          if (header === targetFileId || routes.has(header) || !publicLibrary(header)) continue;
          const users = fact.earlier.get(header) ?? new Set<string>();
          users.add(unit.fileId);
          fact.earlier.set(header, users);
        }
        entries.set(targetFileId, fact);
      }
      earlier.add(targetFileId);
    }
  }
  const plans: string[][] = [];
  const ranked = [...entries].sort(([a, x], [b, y]) => Number(publicLibrary(b)) - Number(publicLibrary(a)) ||
    y.users.size - x.users.size || (index.files.get(a)?.length ?? 0) - (index.files.get(b)?.length ?? 0) || a.localeCompare(b));
  for (const [header, fact] of ranked) {
    plans.push([header]);
    const previous = [...fact.earlier].sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b))[0]?.[0];
    if (previous) plans.push([previous, header]);
  }
  for (const origin of origins) if (!entries.has(origin)) plans.push([origin]);
  return plans;
}

const MAX_TRIALS = 16;
const MAX_OPTIONS = 8;

export async function autoInclude(index: ProjectIndex, project: UnityProject, platform: NodeJS.Platform, query: AutoIncludeQuery,
  current: () => boolean,
): Promise<IncludeSuggestion[]> {
  const { fileId, profile, openDocuments } = query;
  const overlay = openDocuments.get(fileId);
  if (overlay === undefined || !current() || profile.host) return [];
  // Changing a shared header would require validating its other consumers.
  if (isShaderHeader(fileId) && (!query.currentIndex || index.unreadableFiles.length || index.includedBy.has(fileId) || index.unmodeledIncludes.size ||
    [...index.files.values()].some((edges) => edges.some((edge) => edge.targetFileId === fileId)))) return [];
  const files = new ProjectFiles(project, platform);
  if (files.readOnly(fileId)) return [];
  const host = diskProjectHost(files);
  const analyzer = new WorkspaceAnalyzer({
    editorVersion: project.editorVersion ?? undefined,
    exists: (id) => openDocuments.has(id) || host.exists(id),
    fetchSource: async (id) => openDocuments.get(id) ?? host.fetchSource(id),
    yieldAnalysis: host.yieldAnalysis,
    prefixBytes: 0,
    maxRounds: Infinity,
  });
  const file = new SourceFile(fileId, overlay);
  const known = await includeCatalog(index, current);
  if (!known || !current()) return [];
  const visible = new Set(query.visibleNames);
  let trials = 0;
  const answers: IncludeSuggestion[] = [];
  for (const at of query.positions) {
    if (!current() || trials >= MAX_TRIALS) break;
    const site = includeEditSite(file, at);
    if (!site || (query.completion && site.prefix.length < 2)) continue;
    const original = file.text.slice(site.start, site.end);
    const prefix = site.prefix.toLowerCase();
    const names = query.completion ? [...known.keys()].filter((name) => !visible.has(name) && name.toLowerCase().startsWith(prefix))
      .sort((a, b) => Number(b === original) - Number(a === original) || a.length - b.length || a.localeCompare(b)).slice(0, MAX_OPTIONS)
      : known.has(original) ? [original] : [];
    if (!names.length) continue;
    const options = { keywords: [...profile.keywords], pass: site.pass ?? undefined, cancelled: () => !current() };
    const base = (await analyzer.analyze(fileId, at.line, options))?.services;
    if (!base || !current()) continue;
    const pp = base.unit.result;
    const written = pp.tokens.findIndex((token) => token.fileId === fileId && token.start === site.start && !token.expansion);
    if (written < 0 || (!query.completion && !base.unit.bound.unresolved.includes(written))) continue;
    const included = new Set([...pp.files.keys(), ...pp.includes.flatMap((edge) => edge.targetFileId ? [edge.targetFileId] : [])]);
    for (const name of names) {
      if (!current() || trials >= MAX_TRIALS) break;
      const declarations = known.get(name)!;
      if (declarations.some((declaration) => included.has(declaration.fileId))) continue;
      const plans = entryPlans(index, declarations);
      for (const plan of plans) {
        if (!current() || trials >= MAX_TRIALS) break;
        const headers = plan.filter((id) => !included.has(id));
        if (!headers.length || headers.at(-1) !== plan.at(-1) || headers.some((id) => /[\r\n"\\]/.test(id))) continue;
        const text = headers.map((id) => `${site.indent}#include "${id}"\n`).join("");
        const edited = file.text.slice(0, site.insert) + text + file.text.slice(site.insert, site.start) +
          name + file.text.slice(site.end);
        trials++;
        analyzer.setDocument(fileId, edited);
        const trial = (await analyzer.analyze(fileId, at.line + headers.length, options))?.services;
        analyzer.removeDocument(fileId);
        const editedFile = trial?.unit.result.files.get(fileId);
        if (!trial || !editedFile || !current() || headers.some((id) => !trial.unit.result.files.has(id))) continue;
        const bound = includedDeclaration(trial, editedFile, site.start + text.length, name, declarations, query.completion);
        if (!bound || !keepsIncludeBehavior(base, trial, fileId, site, name.length, text.length)) continue;
        answers.push({ name, kind: bound.kind, line: at.line, startCol: file.positionOf(site.start).col,
          endCol: file.positionOf(site.end).col, insert: file.positionOf(site.insert), headers, text });
        break;
      }
    }
  }
  return answers;
}
