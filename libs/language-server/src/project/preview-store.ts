// What the user previews over the projects' own values. The server holds it
// outside the analyses, which are rebuilt when a project changes, and apart
// from the indexes, which never read it. Every change makes new objects, so a
// reader that kept one sees the state it started with.
import { environmentFieldAccepts, withSetting, type SettingValue } from "@clerin/shader-engine/profile/environment-fields";
import { withoutSelection, withSelection } from "@clerin/shader-engine/profile/keyword-layers";
import { URP_PRESET_IDS } from "@clerin/shader-engine/profile/urp-presets";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import { isProgram } from "@clerin/shader-engine/unit/file-kind";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type {
  DroppedMaterial, EnvironmentChange, HostPass, KeywordSelection, MaterialContext, MaterialSlot, PreviewChange, PreviewState, ProjectPreview, ShaderPreview,
} from "../protocol";
import { isRecord } from "./files";
import { isUnityFileId, unityGuid } from "./unity-yaml";
import { pathKey } from "./path-key";

/** What is known of a chosen material. */
export type FoundMaterial = Pick<MaterialContext, "status" | "path" | "keywords">;

/** The shader and pass a header was entered from; no pass for a program without passes. */
export type EnteredPass = { shader: string; pass: { subShader: number; pass: number } | null; name: string | null };

/** What a change reaches: one shader (its headers with it), a file's pass or values, or a whole project; null for every project. */
export type PreviewReach = { projectRoot: string; file: string | null } | null;

type Change = Exclude<PreviewChange, { kind: "resetAll" }>;

const isName = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) && !/^_+$/.test(value);
const isFileId = (value: unknown): value is string => typeof value === "string" && /^(?:Assets|Packages)\/./.test(value);
const isShaderId = (value: unknown): value is string => isFileId(value) && isShaderFile(value);
/** What can stand after `#define NAME`: one line, not the start of another. */
const isMacroValue = (value: unknown): value is string => typeof value === "string" && value.length <= 200 && value.trim() === value && !/[\p{C}\\]/u.test(value);
const isEmpty = (value: object) => Object.keys(value).length === 0;

function selectionOf(value: unknown): KeywordSelection | null {
  if (!isRecord(value) || !Array.isArray(value.options) || !value.options.length || !value.options.every(isName)) return null;
  if (value.value !== null && !(isName(value.value) && value.options.includes(value.value))) return null;
  return { options: [...value.options], value: value.value };
}

function materialOf(value: unknown): MaterialSlot | null {
  if (!isRecord(value)) return null;
  if (value.kind === "new") return { kind: "new" };
  if (value.kind === "preset") {
    const id = URP_PRESET_IDS.find((known) => known === value.id);
    return id && id !== "default" ? { kind: "preset", id } : null;
  }
  if (value.kind === "saved") {
    const { id, name, keywords, selections } = value;
    if (typeof id !== "string" || typeof name !== "string" || !Array.isArray(keywords) || !keywords.every(isName) || !Array.isArray(selections)) return null;
    const picks = selections.map(selectionOf);
    return picks.every((pick) => pick !== null) ? { kind: "saved", id, name, keywords: [...keywords], selections: picks.reduce(withSelection, []) } : null;
  }
  if (value.kind !== "project" || typeof value.name !== "string" || !isUnityFileId(value.fileId)) return null;
  const guid = unityGuid(value.guid);
  return guid ? { kind: "project", guid, fileId: value.fileId, name: value.name } : null;
}

/** The parts of a value that an environment can have. */
function environmentOf(value: unknown): EnvironmentChange {
  if (!isRecord(value)) return {};
  const fields = (group: "settings" | "scene" | "engine") => {
    const given = value[group];
    const known = isRecord(given) ? Object.entries(given).filter(([key, field]) => environmentFieldAccepts(`${group}.${key}`, field)) : [];
    return known.length ? { [group]: Object.fromEntries(known) } : {};
  };
  return {
    ...(typeof value.platform === "string" && UNITY_PLATFORM_IDS.includes(value.platform) ? { platform: value.platform } : {}),
    ...(typeof value.quality === "string" ? { quality: value.quality } : {}),
    ...(isFileId(value.volumeProfile) && /\.asset$/i.test(value.volumeProfile) ? { volumeProfile: value.volumeProfile } : {}),
    ...fields("settings"),
    ...fields("scene"),
    ...fields("engine"),
  };
}

function hostOf(value: unknown): HostPass | null {
  if (!isRecord(value) || !isFileId(value.shader) || !isProgram(value.shader)) return null;
  const { shader, subShader, pass, name, assumed } = value;
  return Number.isInteger(subShader) && Number.isInteger(pass) && (name === null || typeof name === "string")
    ? { shader, subShader: subShader as number, pass: pass as number, name, ...(assumed === true ? { assumed } : {}) } : null;
}

/** The items of an environment change, by `EnvironmentItem.key`. */
export function environmentItems({ platform, quality, volumeProfile, ...groups }: EnvironmentChange = {}): Map<string, SettingValue> {
  return new Map<string, SettingValue>([
    ...(platform === undefined ? [] : [["platform", platform] as const]),
    ...(quality === undefined ? [] : [["quality", quality] as const]),
    ...(volumeProfile === undefined ? [] : [["volumeProfile", volumeProfile] as const]),
    ...Object.entries(groups).flatMap(([group, values]) => Object.entries(values ?? {}).map(([name, value]) => [`${group}.${name}`, value] as const)),
  ]);
}

const fromItems = (items: ReadonlyMap<string, SettingValue>): EnvironmentChange => environmentOf([...items].reduce<EnvironmentChange>(
  (change, [key, value]) => (key.includes(".") ? withSetting(change, key, value) : { ...change, [key]: value }), {}));

/** An environment change without the items that `keep` refuses. */
export const keptItems = (change: EnvironmentChange, keep: (key: string, value: SettingValue) => boolean): EnvironmentChange =>
  fromItems(new Map([...environmentItems(change)].filter(([key, value]) => keep(key, value))));

/** A shader's preview without the parts that say nothing; undefined when none is left. */
function tidyShader({ material, follow, keywords }: ShaderPreview): ShaderPreview | undefined {
  const tidy: ShaderPreview = {
    ...(material && material.kind !== "new" ? { material } : {}),
    ...(follow ? { follow } : {}),
    ...(keywords?.length ? { keywords } : {}),
  };
  return isEmpty(tidy) ? undefined : tidy;
}

function withEntry<T>(entries: Record<string, T>, key: string, value: T | undefined): Record<string, T> {
  const { [key]: _, ...rest } = entries;
  return value === undefined ? rest : { ...rest, [key]: value };
}

export class PreviewStore {
  /** Counts the changes. The project index has its own revisions. */
  revision = 0;
  /**
   * What the chosen materials resolved to, by project and shader. They outlive
   * the analyses, so that indexing again does not take their keywords away.
   */
  private readonly materials = new Map<string, { slot: string; found: FoundMaterial }>();
  private readonly projects = new Map<string, ProjectPreview>();
  /** By project and header. The client does not keep it: it is where the user is, not what they set. */
  private readonly entered = new Map<string, EnteredPass>();
  private readonly changed: (reach: PreviewReach, dropped: DroppedMaterial[]) => void;
  private readonly platform: NodeJS.Platform;

  constructor(platform: NodeJS.Platform, changed: (reach: PreviewReach, dropped: DroppedMaterial[]) => void = () => undefined) {
    this.platform = platform;
    this.changed = changed;
  }

  /** Take over a state the client kept, without what this server does not know. */
  restore(state: unknown): void {
    const projects = isRecord(state) && Array.isArray(state.projects) ? state.projects.filter(isRecord) : [];
    for (const { root, environment, shaders, hosts, defines } of projects) {
      if (typeof root !== "string") continue;
      const kept: ProjectPreview = { root, shaders: {}, hosts: {}, defines: {}, environment: environmentOf(environment) };
      for (const [shader, value] of Object.entries(isRecord(shaders) ? shaders : {})) {
        if (!isShaderId(shader) || !isRecord(value)) continue;
        let keywords: KeywordSelection[] = [];
        for (const found of Array.isArray(value.keywords) ? value.keywords : []) {
          const selection = selectionOf(found);
          if (selection) keywords = withSelection(keywords, selection);
        }
        const preview = tidyShader({ keywords, material: materialOf(value.material) ?? undefined,
          ...(value.follow === true ? { follow: true } : {}) });
        if (preview) kept.shaders[shader] = preview;
      }
      for (const [file, value] of Object.entries(isRecord(hosts) ? hosts : {})) {
        const host = hostOf(value);
        if (isFileId(file) && host) kept.hosts[file] = host;
      }
      for (const [file, value] of Object.entries(isRecord(defines) ? defines : {})) {
        const known = Object.entries(isRecord(value) ? value : {}).filter((entry): entry is [string, string] => isName(entry[0]) && isMacroValue(entry[1]));
        if (isFileId(file) && known.length) kept.defines[file] = Object.fromEntries(known);
      }
      this.put(root, kept);
    }
  }

  state(): PreviewState {
    return { projects: [...this.projects.values()] };
  }

  project(root: string): ProjectPreview {
    return this.projects.get(pathKey(root, this.platform)) ?? { root, shaders: {}, hosts: {}, defines: {} };
  }

  enteredPass(root: string, header: string): EnteredPass | undefined {
    return this.entered.get(this.fileKey(root, header));
  }

  /** The header was entered from the pass, or from a place that has none. */
  enter(root: string, header: string, pass: EnteredPass | null): void {
    const key = this.fileKey(root, header);
    if (JSON.stringify(this.entered.get(key) ?? null) === JSON.stringify(pass)) return;
    if (pass) this.entered.set(key, pass);
    else this.entered.delete(key);
    this.commit({ projectRoot: root, file: header }, []);
  }

  foundMaterial(root: string, shader: string, slot: string): FoundMaterial | undefined {
    const kept = this.materials.get(this.fileKey(root, shader));
    return kept?.slot === slot ? kept.found : undefined;
  }

  /** Returns whether it differs from what was known. */
  keepMaterial(root: string, shader: string, slot: string, found: FoundMaterial): boolean {
    const before = this.foundMaterial(root, shader, slot);
    this.materials.set(this.fileKey(root, shader), { slot, found });
    return JSON.stringify(before) !== JSON.stringify(found);
  }

  /** Make the change; false when it does not name something a preview can have. */
  apply(change: PreviewChange): boolean {
    if (change.kind === "resetAll") {
      for (const project of this.projects.values()) {
        this.put(project.root, { ...project, environment: undefined, defines: {},
          shaders: Object.fromEntries(Object.entries(project.shaders).flatMap(([shader, { material, follow }]) => {
            const kept = tidyShader({ material, follow });
            return kept ? [[shader, kept]] : [];
          })) });
      }
      this.commit(null, []);
      return true;
    }
    const next = this.next(change);
    if (!next) return false;
    this.put(change.projectRoot, next);
    this.commit({ projectRoot: change.projectRoot, file: "file" in change ? change.file : "shader" in change ? change.shader : null }, []);
    return true;
  }

  /** What the materials resolved to changed; those in `dropped` go back to a new material. */
  materialsChanged(projectRoot: string, dropped: DroppedMaterial[]): void {
    let project = this.project(projectRoot);
    for (const { shader } of dropped) {
      project = { ...project, shaders: withEntry(project.shaders, shader, tidyShader({ ...project.shaders[shader], material: undefined })) };
    }
    if (dropped.length) this.put(projectRoot, project);
    this.commit({ projectRoot, file: null }, dropped);
  }

  /** What the project's Unity editor tells changed: for one shader, or with null for the whole project. */
  unityChanged(projectRoot: string, shader: string | null): void {
    this.commit({ projectRoot, file: shader }, []);
  }

  private next(change: Change): ProjectPreview | null {
    const project = this.project(change.projectRoot);
    if (change.kind === "host") {
      const host = change.host && hostOf(change.host);
      if (!isFileId(change.file) || (change.host && !host)) return null;
      return { ...project, hosts: withEntry(project.hosts, change.file, host ?? undefined) };
    }
    if (change.kind === "defines") {
      const set = Object.entries(change.set);
      if (!isFileId(change.file) || !set.length || !set.every(([name, value]) => isName(name) && (value === null || isMacroValue(value)))) return null;
      const values = set.reduce((all, [name, value]) => withEntry(all, name, value ?? undefined), project.defines[change.file] ?? {});
      return { ...project, defines: withEntry(project.defines, change.file, isEmpty(values) ? undefined : values) };
    }
    if (change.kind === "environment") {
      const set = environmentItems(change.set);
      const known = environmentItems(environmentOf(change.set));
      if (!set.size || set.size !== known.size) return null;
      return { ...project, environment: fromItems(new Map([...environmentItems(project.environment), ...known])) };
    }
    if (change.kind === "revert") {
      const items = environmentItems(project.environment);
      for (const key of change.environment) items.delete(key);
      return { ...project, environment: fromItems(items) };
    }
    const { shader } = change;
    if (!isShaderId(shader)) return null;
    const edited = this.edited(project.shaders[shader] ?? {}, change);
    return edited && { ...project, shaders: withEntry(project.shaders, shader, tidyShader(edited)) };
  }

  private edited(before: ShaderPreview, change: Exclude<Change, { kind: "host" | "defines" | "environment" | "revert" }>): ShaderPreview | null {
    switch (change.kind) {
      case "keywords": {
        const selections = change.selections.map(selectionOf);
        if (!(selections.length || change.follow.length) || !selections.every((selection) => selection !== null)) return null;
        return { ...before, keywords: selections.reduce(withSelection, withoutSelection(before.keywords ?? [], change.follow)) };
      }
      case "material": {
        const material = materialOf(change.material);
        return material && { ...before, material, follow: undefined };
      }
      case "follow":
        return { ...before, follow: change.on === true || undefined };
      case "resetShader":
        return { material: before.material, follow: before.follow };
    }
  }

  private commit(reach: PreviewReach, dropped: DroppedMaterial[]): void {
    this.revision += 1;
    this.changed(reach, dropped);
  }

  private put(root: string, project: ProjectPreview): void {
    const { environment, ...rest } = project;
    const tidy = { ...rest, ...(environment && !isEmpty(environment) ? { environment } : {}) };
    if (isEmpty(tidy.shaders) && isEmpty(tidy.hosts) && isEmpty(tidy.defines) && !tidy.environment) this.projects.delete(pathKey(root, this.platform));
    else this.projects.set(pathKey(root, this.platform), tidy);
  }

  private fileKey(root: string, file: string): string {
    return `${pathKey(root, this.platform)}|${file}`;
  }
}
