import { parseKeywordGroups } from "@clerin/shader-engine/profile/build-profile";
import { effectiveKeywords, readPragmaFacts, splitProfileKeywords } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { WorkspaceAnalyzer } from "@clerin/shader-engine/unit/workspace-analyzer";
import { projectKeywords } from "../project/project-keywords";
import type { UnityProject } from "../protocol";
import type { ProjectIndex, ProjectIndexUnit } from "./project-index";

export function referenceUnits(index: ProjectIndex, fileIds: Iterable<string>): ProjectIndexUnit[] {
  const incoming = new Map<string, Set<string>>();
  const unknown = new Set(index.unmodeledIncludes);
  for (const [fileId, includes] of index.files) {
    for (const { targetFileId } of includes) {
      if (targetFileId === null || !index.files.has(targetFileId)) {
        unknown.add(fileId);
        continue;
      }
      const users = incoming.get(targetFileId) ?? new Set<string>();
      users.add(fileId);
      incoming.set(targetFileId, users);
    }
  }
  const reachable = new Set(fileIds);
  for (const id of reachable) for (const user of incoming.get(id) ?? []) reachable.add(user);
  for (const id of unknown) for (const user of incoming.get(id) ?? []) unknown.add(user);
  return index.units.filter((unit) => {
    // Generated or unmodeled includes can reach files outside the literal graph.
    const source = index.observations.inventory.get(unit.fileId);
    if (/\.urtshader$/i.test(unit.fileId) || (unit.pass && source && /\bcgprogram\b/i.test(source))) return true;
    for (const id of unit.files.keys()) if (reachable.has(id) || unknown.has(id)) return true;
    return reachable.has(unit.fileId) || unknown.has(unit.fileId);
  });
}

type Analysis = NonNullable<Awaited<ReturnType<WorkspaceAnalyzer["analyze"]>>>;
export type ReferenceProfile = { unit: ProjectIndexUnit; keywords: string[] };

export async function visitReferenceProfiles(
  project: UnityProject, analyzer: WorkspaceAnalyzer, units: readonly ProjectIndexUnit[], strict: boolean,
  current: () => boolean, visit: (run: Analysis, profile: ReferenceProfile) => boolean | void,
): Promise<number> {
  let checkedUnits = 0;
  let analyses = 0;
  for (const unit of units) {
    if (!current() || analyses >= 512) break;
    const profiles: string[][] = [];
    const seen = new Set<string>();
    const enqueue = (profile: string[]) => {
      const key = JSON.stringify([...profile].sort());
      if (seen.has(key)) return;
      seen.add(key);
      profiles.push(profile);
    };
    enqueue(projectKeywords(project, unit.fileId));
    let visited = 0;
    let fullyChecked = true;
    let originalGroups: string | undefined;
    for (const keywords of profiles) {
      if (!current() || visited >= 64 || analyses >= 512) break;
      visited++;
      analyses++;
      const run = await analyzer.analyze(unit.fileId, 1, { keywords, pass: unit.pass ?? undefined, cancelled: () => !current() });
      if (!run || !current()) {
        fullyChecked = false;
        continue;
      }
      const result = run.services.unit.result;
      const profile = splitProfileKeywords(keywords, run.passName);
      const groups = parseKeywordGroups(result.pragmas).filter(({ kind }) => kind !== "dynamic_branch");
      if (strict) {
        const shape = JSON.stringify(groups.map(({ id, options }) => [id, options]).sort());
        originalGroups ??= shape;
        const options = groups.flatMap((group) => group.options.filter((option) => option !== "_"));
        // A single-group transition need not reach every legal profile when
        // groups overlap or declarations change under another profile.
        if (shape !== originalGroups || new Set(options).size !== options.length) return checkedUnits;
      }
      const exclusive = (chosen: ReadonlySet<string>) => groups.every(({ options }) =>
        options.filter((name) => chosen.has(name)).length <= 1);
      const unityProgram = unit.pass || /\.(?:raytrace|urtshader)$/i.test(unit.fileId);
      const effective = unityProgram ? effectiveKeywords(readPragmaFacts(result, undefined, profile.platform), profile.keywords) : new Set(profile.keywords);
      const missing = result.includes.some(({ targetFileId, skippedByGuard }) => !targetFileId || (!skippedByGuard && !result.files.has(targetFileId)));
      if (missing) fullyChecked = false;
      if (exclusive(effective)) {
        if ((strict && missing) || visit(run, { unit, keywords }) === false) return checkedUnits;
      } else {
        fullyChecked = false;
      }
      const selected = new Set(profile.keywords);
      for (const { options } of groups) {
        const rest = keywords.filter((keyword) => !options.includes(keyword.split("@")[0]));
        for (const option of options) {
          const chosen = new Set([...selected].filter((keyword) => !options.includes(keyword)));
          if (option !== "_") chosen.add(option);
          if (exclusive(chosen)) enqueue(option === "_" ? rest : [...rest, option]);
        }
      }
    }
    if (fullyChecked && visited === profiles.length) checkedUnits++;
    else if (strict) break;
  }
  return checkedUnits;
}
