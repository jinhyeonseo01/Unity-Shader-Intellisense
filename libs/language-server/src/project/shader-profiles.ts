// What a project's shaders are analyzed under: its rendering environment with
// the previewed values, then the shader's material, then its previewed
// keywords (`KeywordLayers`). A shader's headers take the shader's profile.
import { layeredKeywords, type KeywordLayers } from "@clerin/shader-engine/profile/keyword-layers";
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { RenderingEnvironment } from "@clerin/shader-engine/profile/rendering-environment";
import type {
  DroppedMaterial, EnvironmentChange, EnvironmentItem, MaterialContext, MaterialSlot, ProjectMaterialResult, ProjectPlatform, ProjectRendering, UnityConnection,
  UnityProject,
} from "../protocol";
import { materialPresets, newMaterial, presetMaterial, type MaterialDefaults } from "./material-defaults";
import { environmentItems, type FoundMaterial, type PreviewStore } from "./preview-store";
import { projectKeywords } from "./project-keywords";
import { environmentTokens, readProjectRendering, readQualityLevel, type QualityLevelEnvironment } from "./rendering-settings";
import { presetLevel } from "./standalone-folder";
import type { SelectedMaterial, UnityBridge } from "./unity-bridge";

export type AppliedEnvironment = {
  platform: ProjectPlatform;
  quality: string | null;
  pipelineAsset: string | null;
  environment: RenderingEnvironment | null;
  items: EnvironmentItem[];
  tokens: string[];
};

/** What the project's Unity editor tells. */
export type UnityState = Pick<UnityBridge, "state" | "environment" | "selectedMaterials">;

/** Finds a material in the project's current index; null while no index can answer. */
export type FindMaterial = (guid: string, fileId: string) => Promise<ProjectMaterialResult | null>;
type ProjectSlot = Extract<MaterialSlot, { kind: "project" }>;

const PENDING: FoundMaterial = { status: "pending", path: null, keywords: [] };
const slotKey = ({ guid, fileId }: ProjectSlot) => `${guid}:${fileId}`;

export class ShaderProfiles {
  private readonly project: UnityProject;
  private readonly preview: PreviewStore;
  // A level another than the editor's is read when it is first previewed;
  // null: its files cannot be read.
  private readonly levels = new Map<number, QualityLevelEnvironment | null>();
  private readonly environments = new Map<string, AppliedEnvironment>();
  private revision = -1;
  private readonly read: (shader: string) => string | null;
  // By shader, until its file changes.
  private readonly newMaterials = new Map<string, MaterialDefaults>();
  private readonly platform: NodeJS.Platform;
  private readonly unity: UnityState | undefined;
  // Made when first asked for, and again when Unity tells of other settings.
  private inUnity: { rendering: ProjectRendering; saved: RenderingEnvironment | null } | undefined;
  // By shader that follows Unity's selection, what it last was given.
  private followed = new Map<string, string>();

  /** `read`: the text of a shader now. */
  constructor(project: UnityProject, preview: PreviewStore, read: (shader: string) => string | null, platform: NodeJS.Platform, unity?: UnityState) {
    this.platform = platform;
    this.unity = unity;
    this.project = project;
    this.preview = preview;
    this.read = read;
  }

  /** The text of a file changed. */
  fileChanged(fileId: string): void {
    this.newMaterials.delete(fileId);
  }

  /**
   * The project's rendering as its Unity editor has it now, or as the files
   * say while none is connected. The index keeps to the files.
   */
  get rendering(): ProjectRendering {
    return this.now().rendering;
  }

  /** Whether an editor tells the values, which can differ from the files. */
  get connected(): boolean {
    return this.rendering !== this.project.rendering;
  }

  get connection(): UnityConnection["state"] {
    return this.unity?.state(this.project.root) ?? "absent";
  }

  /** The value of a setting in the files, where the editor has another that is not saved; else undefined. By `EnvironmentItem.key`. */
  savedValue(key: string): string | number | boolean | undefined {
    const { rendering, saved } = this.now();
    const [now, before] = [environmentValue(rendering.environment, key), environmentValue(saved, key)];
    return now === null || before === null || now === before ? undefined : before;
  }

  /** Unity's editor told again of itself. Returns whether its settings are others than before. */
  editorChanged(): boolean {
    const told = () => {
      const { rendering: { files, ...rendering }, saved } = this.now();
      return JSON.stringify([this.connected, rendering, saved ?? rendering.environment]);
    };
    const before = told();
    this.inUnity = undefined;
    this.levels.clear();
    this.environments.clear();
    return told() !== before;
  }

  private now(): NonNullable<ShaderProfiles["inUnity"]> {
    return this.inUnity ??= this.readNow();
  }

  private readNow(): NonNullable<ShaderProfiles["inUnity"]> {
    const { root, packages, rendering: inFiles } = this.project;
    const told = this.unity?.environment(root);
    if (!told) return { rendering: inFiles, saved: null };
    const setting = inFiles.platform.source === "setting" ? inFiles.platform.id : "auto";
    const rendering = readProjectRendering(root, packages, { setting, os: this.platform }, told);
    this.follow(rendering.files);
    if (!told.assets.length || rendering.source !== "project") return { rendering, saved: null };
    try {
      return { rendering, saved: readQualityLevel(root, rendering.quality).environment };
    } catch {
      return { rendering, saved: null };
    }
  }

  /** A change to these files changes the project too. */
  private follow(files: readonly string[]): void {
    const { rendering } = this.project;
    rendering.files.push(...files.filter((file) => !rendering.files.includes(file)));
  }

  /** The environment of a shader, or with null the one the whole project has. */
  environment(shader: string | null): AppliedEnvironment {
    if (this.revision !== this.preview.revision) {
      this.environments.clear();
      this.revision = this.preview.revision;
    }
    const key = shader ?? "";
    let applied = this.environments.get(key);
    if (!applied) this.environments.set(key, applied = this.apply(shader));
    return applied;
  }

  /** The layers a shader's keywords come from; without a shader, the project's environment. */
  layers(shader: string | null): KeywordLayers {
    const material = this.material(shader);
    return {
      environment: this.environment(shader).tokens,
      material: material?.keywords ?? [],
      materialSelections: material?.slot.kind === "saved" ? material.slot.selections : [],
      selections: shader === null ? [] : this.preview.project(this.project.root).shaders[shader]?.keywords ?? [],
    };
  }

  /** The profile tokens of a file: a .shader under its own preview, any other under the project's environment. */
  keywords(fileId: string): string[] {
    const tokens = layeredKeywords(this.layers(/\.shader$/i.test(fileId) ? fileId : null));
    return projectKeywords(this.project, fileId, tokens);
  }

  /** The profile tokens of a file under other materials, without its previewed keywords: a new one's, and none's. */
  otherKeywords(fileId: string): { initial: string[]; environment: string[] } {
    const isShader = /\.shader$/i.test(fileId);
    const environment = projectKeywords(this.project, fileId, this.environment(isShader ? fileId : null).tokens);
    const material = isShader ? this.newMaterial(fileId).keywords : [];
    return { initial: layeredKeywords({ environment, material, selections: [] }), environment };
  }

  material(shader: string | null): MaterialContext | null {
    if (shader === null) return null;
    const { follow, material } = this.selected(shader);
    if (!material) return { ...this.chosenMaterial(shader), follow, unsaved: false };
    const { guid, fileId, name, path, keywords, unsaved } = material;
    return { slot: { kind: "project", guid, fileId, name }, status: "resolved", path, keywords, origin: null, presets: materialPresets(this.project, shader), follow, unsaved };
  }

  /** The shaders whose material is another since Unity's selection changed. */
  selectionChanged(): string[] {
    const following = Object.entries(this.preview.project(this.project.root).shaders).filter(([, { follow }]) => follow);
    const before = this.followed;
    this.followed = new Map(following.map(([shader]) => [shader, JSON.stringify(this.selected(shader))]));
    return [...this.followed].flatMap(([shader, now]) => (before.get(shader) === now ? [] : [shader]));
  }

  private selected(shader: string): { follow: MaterialContext["follow"]; material?: SelectedMaterial } {
    if (!this.preview.project(this.project.root).shaders[shader]?.follow) return { follow: null };
    const selected = this.unity?.selectedMaterials(this.project.root);
    if (!selected) return { follow: "disconnected" };
    const using = selected.filter((material) => material.shader === shader);
    return using.length === 1 ? { follow: "applied", material: using[0] } : { follow: using.length ? "many" : "none" };
  }

  private chosenMaterial(shader: string): Omit<MaterialContext, "follow" | "unsaved"> {
    const slot = this.slot(shader);
    const presets = materialPresets(this.project, shader);
    if (slot.kind === "project") {
      const found = this.preview.foundMaterial(this.project.root, shader, slotKey(slot)) ?? PENDING;
      return { slot, ...found, origin: null, presets };
    }
    if (slot.kind === "saved") return { slot, status: "resolved", path: null, keywords: slot.keywords, origin: null, presets };
    const preset = slot.kind === "preset" ? presetMaterial(this.project, shader, slot.id) : null;
    // A preset the shader has no more is as good as none.
    return { slot: preset ? slot : NEW_MATERIAL, status: "resolved", path: null, ...(preset ?? this.newMaterial(shader)), presets };
  }

  private newMaterial(shader: string): MaterialDefaults {
    let known = this.newMaterials.get(shader);
    if (!known) this.newMaterials.set(shader, known = newMaterial(this.project, new SourceFile(shader, this.read(shader) ?? "")));
    return known;
  }

  /**
   * Look the previewed materials up again. Tells which ones the project no
   * longer has for their shader, and whether any keyword set changed. An
   * unfinished answer (null) leaves what is known.
   */
  async refreshMaterials(find: FindMaterial): Promise<{ changed: boolean; dropped: DroppedMaterial[] }> {
    const dropped: DroppedMaterial[] = [];
    let changed = false;
    for (const shader of Object.keys(this.preview.project(this.project.root).shaders)) {
      const slot = this.slot(shader);
      if (slot.kind !== "project") continue;
      const answer = await this.find(shader, slot, find);
      // The user can pick another one meanwhile, which has its own lookup.
      if (!answer || this.slot(shader) !== slot) continue;
      if (typeof answer === "string") dropped.push({ projectRoot: this.project.root, shader, name: slot.name, reason: answer });
      else changed = this.preview.keepMaterial(this.project.root, shader, slotKey(slot), answer) || changed;
    }
    return { changed, dropped };
  }

  /** Look one material up before it is chosen. False: the project has no such material for the shader. */
  async findMaterial(shader: string, slot: MaterialSlot, find: FindMaterial): Promise<(() => void) | false> {
    if (slot.kind === "preset" && !presetMaterial(this.project, shader, slot.id)) return false;
    if (slot.kind !== "project") return () => undefined;
    const answer = await this.find(shader, slot, find);
    return typeof answer !== "string" && (() => { this.preview.keepMaterial(this.project.root, shader, slotKey(slot), answer ?? PENDING); });
  }

  private async find(shader: string, { guid, fileId }: ProjectSlot, find: FindMaterial): Promise<FoundMaterial | DroppedMaterial["reason"] | null> {
    const result = await find(guid, fileId);
    if (!result) return null;
    const [material] = result.chain;
    if (!material && result.status === "missing") return "missing";
    if (material?.shaderPath && material.shaderPath !== shader) return "otherShader";
    return { status: result.status, path: material?.path ?? null, keywords: result.status === "resolved" ? result.keywords : [] };
  }

  private slot(shader: string): MaterialSlot {
    return this.preview.project(this.project.root).shaders[shader]?.material ?? NEW_MATERIAL;
  }

  private apply(shader: string | null): AppliedEnvironment {
    const { rendering } = this;
    const previewed = this.preview.project(this.project.root);
    const own = (shader !== null && previewed.shaders[shader]?.environment) || undefined;
    const change: EnvironmentChange = fromBoth(previewed.environment, own);
    const editorLevel = rendering.quality === null ? null : rendering.qualityLevels[rendering.quality] ?? null;
    const level = change.quality === undefined ? null : this.level(change.quality);
    const base = level ?? rendering;
    const platform: ProjectPlatform = change.platform === undefined ? rendering.platform : { id: change.platform, source: "preview" };
    const environment = base.environment && {
      settings: { ...base.environment.settings, ...change.settings },
      scene: { ...base.environment.scene, ...change.scene },
    };
    const quality = level ? change.quality! : editorLevel;
    const baseValue = (key: string) => {
      if (key === "platform") return rendering.platform.id;
      if (key === "quality") return editorLevel;
      return environmentValue(base.environment, key);
    };
    const ownItems = environmentItems(own);
    const items = [...environmentItems(change)].flatMap(([key, applied]): EnvironmentItem[] => {
      // Without URP there are no settings to change, and a level that is gone changes nothing.
      const applies = key === "platform" || (key === "quality" ? level !== null : environment !== null);
      return applies ? [{ key, base: baseValue(key), applied, scope: ownItems.has(key) ? "shader" : "project" }] : [];
    });
    return { platform, quality, pipelineAsset: base.pipelineAsset, environment, items, tokens: environmentTokens(environment, platform.id, rendering.lightmapEncodings) };
  }

  /** The environment of a quality level; null when its files cannot be read. */
  level(name: string): QualityLevelEnvironment | null {
    const { root } = this.project;
    const { rendering } = this;
    const index = rendering.qualityLevels.indexOf(name);
    if (index < 0) return null;
    if (index === rendering.quality && rendering.source !== "preset") return rendering;
    if (this.project.standalone) return presetLevel(name);
    if (!this.levels.has(index)) {
      try {
        const { files, ...level } = readQualityLevel(root, index, this.unity?.environment(root));
        this.follow(files);
        this.levels.set(index, level);
      } catch {
        this.levels.set(index, null);
      }
    }
    return this.levels.get(index) ?? null;
  }
}

const NEW_MATERIAL: MaterialSlot = { kind: "new" };

/** `key`: `settings.<name>` or `scene.<name>`. */
function environmentValue(environment: RenderingEnvironment | null, key: string): string | number | boolean | null {
  const [group, name] = key.split(".") as ["settings" | "scene", string];
  return (environment?.[group] as Record<string, string | number | boolean> | undefined)?.[name] ?? null;
}

function fromBoth(project: EnvironmentChange | undefined, shader: EnvironmentChange | undefined): EnvironmentChange {
  return { ...project, ...shader, settings: { ...project?.settings, ...shader?.settings }, scene: { ...project?.scene, ...shader?.scene } };
}
