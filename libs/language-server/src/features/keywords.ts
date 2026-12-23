// The shader keywords of a document: the groups its passes declare with the
// value each has now, where the document names them, and what turns on the
// code they skip.
import { pathToFileURL } from "node:url";
import type { SkippedBranch as FoundBranch } from "@clerin/shader-engine/language-service/language-service";
import type { KeywordGroup } from "@clerin/shader-engine/profile/build-profile";
import { keywordOwner } from "@clerin/shader-engine/profile/keyword-catalog";
import { keywordGroupValue } from "@clerin/shader-engine/profile/keyword-layers";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { DocumentContext } from "../project/project-analyses";
import { keywordChange, keywordsOf, type DocumentKeywords, type KeywordGroupContext, type SkippedBranch } from "../protocol";
import { lspRange } from "./positions";

/** The .shader whose material and preview the document is analyzed with; only a .shader has them. */
export function previewOwner({ fileId, profile }: DocumentContext): string | null {
  const shader = isShaderFile(fileId) ? fileId : profile.host?.shader;
  return shader && isShaderFile(shader) ? shader : null;
}

/** A group with its value in the pass of that name. */
export function groupContext({ files, profiles }: DocumentContext, owner: string | null, passName: string | null) {
  const layers = profiles.layers(owner);
  return ({ directive, kind, options, fileId, line }: KeywordGroup): KeywordGroupContext => {
    const path = files.pathOf(fileId);
    return {
      directive, kind, owner: keywordOwner({ kind, options }), options, ...keywordGroupValue({ options }, layers, passName),
      declared: { uri: path && pathToFileURL(path).href, fileId, line: line - 1 },
      previewed: layers.selections.some((selection) => selection.options.some((option) => options.includes(option))),
    };
  };
}

export async function documentKeywords(context: DocumentContext, current?: () => boolean): Promise<DocumentKeywords> {
  const { service, fileId, profile, profiles, project, files } = context;
  const owner = previewOwner(context);
  const groups: KeywordGroupContext[] = [];
  const pragmas: number[] = [];
  const names: DocumentKeywords["names"] = [];
  for (const unit of await service.keywordNames(fileId, profile, current)) {
    const contextOf = groupContext(context, owner, unit.passName);
    const listed = new Map<KeywordGroup, number>();
    const list = (group: KeywordGroup) => {
      if (!listed.has(group)) listed.set(group, groups.push(contextOf(group)) - 1);
      return listed.get(group)!;
    };
    pragmas.push(...unit.declared.map(list));
    for (const { name, line, col } of unit.names) {
      // A pass can declare one keyword in two groups. A condition tests the one that is on.
      const holding = unit.groups.filter(({ options }) => options.includes(name));
      const group = holding.find((candidate) => candidate.fileId === fileId && candidate.line === line)
        ?? holding.find((candidate) => groups[list(candidate)].applied.value === name) ?? holding[0];
      names.push({ name, range: lspRange({ line, col, length: name.length }), group: list(group) });
    }
  }
  return { projectRoot: project.root, shader: owner, material: owner === null ? null : profiles.materials.material(owner), readOnly: files.readOnly(fileId), groups, pragmas, names };
}

async function skippedBranch(context: DocumentContext, { line, condition, keywords }: FoundBranch, current?: () => boolean): Promise<SkippedBranch> {
  const owner = previewOwner(context);
  const answer: SkippedBranch = { line: line - 1, condition, keywords: null, change: null };
  if (!keywords || !owner) return answer;
  const declared = await context.service.passKeywords(context.fileId, line, context.profile, current);
  const groups = (declared?.groups ?? []).map(groupContext(context, owner, declared?.passName ?? null));
  const picks = keywords.flatMap((value) => {
    const group = groups.find(({ options }) => options.includes(value));
    return group ? [{ options: keywordsOf(group), base: group.base.value, value }] : [];
  });
  return { ...answer, keywords, change: keywordChange(context.project.root, owner, picks) };
}

/** The skipped branches that start in the lines (0-based), but for those inside another. */
export async function skippedBranches(context: DocumentContext, first: number, last: number, current?: () => boolean): Promise<SkippedBranch[]> {
  const found = await context.service.skippedBranches(context.fileId, first + 1, last + 1, context.profile, current);
  return Promise.all(found.map((branch) => skippedBranch(context, branch, current)));
}

/** The skipped branch the line (0-based) starts or is in. */
export async function skippedBranchAt(context: DocumentContext, line: number, current?: () => boolean): Promise<SkippedBranch | null> {
  const found = await context.service.skippedBranchAt(context.fileId, line + 1, context.profile, current);
  return found && skippedBranch(context, found, current);
}
