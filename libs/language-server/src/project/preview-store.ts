// What the user previews over the projects' own values. The server holds it
// outside the analyses, which are rebuilt when a project changes, and apart
// from the indexes, which never read it. Every change makes new objects, so a
// reader that kept one sees the state it started with.
import { environmentFieldAccepts } from "@clerin/shader-engine/profile/environment-fields";
import { withoutSelection, withSelection } from "@clerin/shader-engine/profile/keyword-layers";
import { URP_PRESET_IDS } from "@clerin/shader-engine/profile/urp-presets";
import { UNITY_PLATFORM_IDS } from "@clerin/shader-engine/unit/unity-pass-unit";
import type {
  DroppedMaterial, EnvironmentChange, HostPass, KeywordSelection, MaterialContext, MaterialSlot, PreviewChange, PreviewState, ProjectPreview, ShaderPreview,
} from "../protocol";
import { isUnityFileId, unityGuid } from "./unity-yaml";

/** What is known of a chosen material. */
export type FoundMaterial = Pick<MaterialContext, "status" | "path" | "keywords">;

/** What a change reaches: one shader (its headers with it), a header's or shader's pass, or a whole project; null for every project. */
export type PreviewReach = { projectRoot: string; file: string | null } | null;

type Change = Exclude<PreviewChange, { kind: "resetAll" }>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isName = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) && !/^_+$/.test(value);
const isFileId = (value: unknown): value is string => typeof value === "string" && /^(?:Assets|Packages)\/./.test(value);
const isShaderId = (value: unknown): value is string => isFileId(value) && /\.shader$/i.test(value);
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
  const fields = (group: "settings" | "scene") => {
    const given = value[group];
    const known = isRecord(given) ? Object.entries(given).filter(([key, field]) => environmentFieldAccepts(group, key, field)) : [];
    return known.length ? { [group]: Object.fromEntries(known) } : {};
  };
  return {
    ...(typeof value.platform === "string" && UNITY_PLATFORM_IDS.includes(value.platform) ? { platform: value.platform } : {}),
    ...(typeof value.quality === "string" ? { quality: value.quality } : {}),
    ...fields("settings"),
    ...fields("scene"),
  };
}

function hostOf(value: unknown): HostPass | null {
  if (!isRecord(value) || !isShaderId(value.shader)) return null;
  const { shader, subShader, pass, name } = value;
  return Number.isInteger(subShader) && Number.isInteger(pass) && (name === null || typeof name === "string")
    ? { shader, subShader: subShader as number, pass: pass as number, name } : null;
}

/** The items of an environment change, by `EnvironmentItem.key`. */
export function environmentItems(change: EnvironmentChange | undefined): Map<string, string | number | boolean> {
  const { platform, quality, settings, scene } = change ?? {};
  return new Map<string, string | number | boolean>([
    ...(platform === undefined ? [] : [["platform", platform] as const]),
    ...(quality === undefined ? [] : [["quality", quality] as const]),
    ...Object.entries(settings ?? {}).map(([key, value]) => [`settings.${key}`, value] as const),
    ...Object.entries(scene ?? {}).map(([key, value]) => [`scene.${key}`, value] as const),
  ]);
}

function fromItems(items: ReadonlyMap<string, unknown>): EnvironmentChange {
  const group = (name: string) => Object.fromEntries([...items].filter(([key]) => key.startsWith(`${name}.`)).map(([key, value]) => [key.slice(name.length + 1), value]));
  return environmentOf({ platform: items.get("platform"), quality: items.get("quality"), settings: group("settings"), scene: group("scene") });
}

/** A shader's preview without the parts that say nothing; undefined when none is left. */
function tidyShader({ material, keywords, environment }: ShaderPreview): ShaderPreview | undefined {
  const tidy: ShaderPreview = {
    ...(material && material.kind !== "new" ? { material } : {}),
    ...(keywords?.length ? { keywords } : {}),
    ...(environment && !isEmpty(environment) ? { environment } : {}),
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
  private readonly changed: (reach: PreviewReach, dropped: DroppedMaterial[]) => void;
  private readonly platform: NodeJS.Platform;

  constructor(platform: NodeJS.Platform, changed: (reach: PreviewReach, dropped: DroppedMaterial[]) => void = () => undefined) {
    this.platform = platform;
    this.changed = changed;
  }

  /** Take over a state the client kept, without what this server does not know. */
  restore(state: unknown): void {
    const projects = isRecord(state) && Array.isArray(state.projects) ? state.projects.filter(isRecord) : [];
    for (const { root, environment, shaders, hosts } of projects) {
      if (typeof root !== "string") continue;
      const kept: ProjectPreview = { root, shaders: {}, hosts: {}, environment: environmentOf(environment) };
      for (const [shader, value] of Object.entries(isRecord(shaders) ? shaders : {})) {
        if (!isShaderId(shader) || !isRecord(value)) continue;
        let keywords: KeywordSelection[] = [];
        for (const found of Array.isArray(value.keywords) ? value.keywords : []) {
          const selection = selectionOf(found);
          if (selection) keywords = withSelection(keywords, selection);
        }
        const preview = tidyShader({ keywords, environment: environmentOf(value.environment), material: materialOf(value.material) ?? undefined });
        if (preview) kept.shaders[shader] = preview;
      }
      for (const [file, value] of Object.entries(isRecord(hosts) ? hosts : {})) {
        const host = hostOf(value);
        if (isFileId(file) && host) kept.hosts[file] = host;
      }
      this.put(root, kept);
    }
  }

  state(): PreviewState {
    return { projects: [...this.projects.values()] };
  }

  project(root: string): ProjectPreview {
    return this.projects.get(this.key(root)) ?? { root, shaders: {}, hosts: {} };
  }

  foundMaterial(root: string, shader: string, slot: string): FoundMaterial | undefined {
    const kept = this.materials.get(this.materialKey(root, shader));
    return kept?.slot === slot ? kept.found : undefined;
  }

  /** Returns whether it differs from what was known. */
  keepMaterial(root: string, shader: string, slot: string, found: FoundMaterial): boolean {
    const before = this.foundMaterial(root, shader, slot);
    this.materials.set(this.materialKey(root, shader), { slot, found });
    return JSON.stringify(before) !== JSON.stringify(found);
  }

  /** Make the change; false when it does not name something a preview can have. */
  apply(change: PreviewChange): boolean {
    if (change.kind === "resetAll") {
      for (const project of this.projects.values()) {
        this.put(project.root, { ...project, environment: undefined,
          shaders: Object.fromEntries(Object.entries(project.shaders).flatMap(([shader, { material }]) => (material ? [[shader, { material }]] : []))) });
      }
      this.commit(null, []);
      return true;
    }
    const next = this.next(change);
    if (!next) return false;
    this.put(change.projectRoot, next);
    this.commit({ projectRoot: change.projectRoot, file: change.kind === "host" ? change.file : change.shader }, []);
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

  private next(change: Change): ProjectPreview | null {
    const project = this.project(change.projectRoot);
    if (change.kind === "host") {
      const host = change.host && hostOf(change.host);
      if (!isFileId(change.file) || (change.host && !host)) return null;
      return { ...project, hosts: withEntry(project.hosts, change.file, host ?? undefined) };
    }
    const { shader } = change;
    if (shader !== null && !isShaderId(shader)) return null;
    const before: ShaderPreview = shader === null ? { environment: project.environment } : project.shaders[shader] ?? {};
    const edited = this.edited(before, change);
    if (!edited) return null;
    return shader === null ? { ...project, environment: edited.environment }
      : { ...project, shaders: withEntry(project.shaders, shader, tidyShader(edited)) };
  }

  private edited(before: ShaderPreview, change: Exclude<Change, { kind: "host" }>): ShaderPreview | null {
    switch (change.kind) {
      case "keywords": {
        const selections = change.selections.map(selectionOf);
        if (!selections.length || !selections.every((selection) => selection !== null)) return null;
        return { ...before, keywords: selections.reduce(withSelection, before.keywords ?? []) };
      }
      case "material": {
        const material = materialOf(change.material);
        return material && { ...before, material };
      }
      case "environment": {
        const set = environmentItems(change.set);
        const known = environmentItems(environmentOf(change.set));
        if (!set.size || set.size !== known.size) return null;
        return { ...before, environment: fromItems(new Map([...environmentItems(before.environment), ...known])) };
      }
      case "revert": {
        const items = environmentItems(before.environment);
        for (const key of change.environment ?? []) items.delete(key);
        return { ...before, keywords: withoutSelection(before.keywords ?? [], change.keywords ?? []), environment: fromItems(items) };
      }
      case "resetShader":
        return { material: before.material };
    }
  }

  private commit(reach: PreviewReach, dropped: DroppedMaterial[]): void {
    this.revision += 1;
    this.changed(reach, dropped);
  }

  private put(root: string, project: ProjectPreview): void {
    const { environment, ...rest } = project;
    const tidy = { ...rest, ...(environment && !isEmpty(environment) ? { environment } : {}) };
    if (isEmpty(tidy.shaders) && isEmpty(tidy.hosts) && !tidy.environment) this.projects.delete(this.key(root));
    else this.projects.set(this.key(root), tidy);
  }

  private materialKey(root: string, shader: string): string {
    return `${this.key(root)}|${shader}`;
  }

  private key(root: string): string {
    return this.platform === "win32" ? root.toLowerCase() : root;
  }
}
