// What a project's shaders are analyzed under: its rendering environment with
// the previewed values, then the shader's material, then its previewed
// keywords (`KeywordLayers`). A shader's headers take the shader's profile.
import { layeredKeywords, type KeywordLayers } from "@clerin/shader-engine/profile/keyword-layers";
import type { RenderingEnvironment } from "@clerin/shader-engine/profile/rendering-environment";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { EnvironmentChange, EnvironmentItem, ProjectPlatform, ProjectRendering, UnityConnection, UnityProject } from "../protocol";
import { environmentItems, type PreviewStore } from "./preview-store";
import { projectKeywords } from "./project-keywords";
import { environmentTokens, readProjectRendering, readQualityLevel, type QualityLevelEnvironment } from "./rendering-settings";
import { ShaderMaterials } from "./shader-materials";
import { presetLevel } from "./standalone-folder";
import type { UnityBridge } from "./unity-bridge";

type AppliedEnvironment = {
  platform: ProjectPlatform;
  quality: string | null;
  pipelineAsset: string | null;
  environment: RenderingEnvironment | null;
  items: EnvironmentItem[];
  tokens: string[];
};

/** What the project's Unity editor tells. */
export type UnityState = Pick<UnityBridge, "state" | "environment" | "selectedMaterials" | "shaderNames">;

/** `connected`: an editor tells it. `saved`: what the files say, where the editor has changes that are not saved. */
type RenderingNow = { rendering: ProjectRendering; connected: boolean; saved: RenderingEnvironment | null };

export class ShaderProfiles {
  readonly materials: ShaderMaterials;
  private readonly project: UnityProject;
  private readonly preview: PreviewStore;
  private readonly platform: NodeJS.Platform;
  private readonly unity: UnityState | undefined;
  // By shader, or "" for the whole project; of the preview's `revision`.
  private readonly environments = new Map<string, AppliedEnvironment>();
  private revision = -1;
  // A level another than the editor's is read when it is first previewed;
  // null: its files cannot be read.
  private readonly levels = new Map<number, QualityLevelEnvironment | null>();
  // Made when first asked for, and again when Unity tells of other settings.
  private inUse: RenderingNow | undefined;

  /** `read`: the text of a shader now. */
  constructor(project: UnityProject, preview: PreviewStore, read: (shader: string) => string | null, platform: NodeJS.Platform, unity?: UnityState) {
    this.materials = new ShaderMaterials(project, preview, read, unity);
    this.project = project;
    this.preview = preview;
    this.platform = platform;
    this.unity = unity;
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
    return this.now().connected;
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
    this.inUse = undefined;
    this.levels.clear();
    this.environments.clear();
    return told() !== before;
  }

  private now(): RenderingNow {
    return this.inUse ??= this.readNow();
  }

  private readNow(): RenderingNow {
    const { root, packages, rendering: inFiles } = this.project;
    const told = this.unity?.environment(root);
    if (!told) return { rendering: inFiles, connected: false, saved: null };
    const setting = inFiles.platform.source === "setting" ? inFiles.platform.id : "auto";
    const rendering = readProjectRendering(root, packages, { setting, os: this.platform }, told);
    this.watch(rendering.files);
    if (!told.assets.length || rendering.source !== "project") return { rendering, connected: true, saved: null };
    try {
      return { rendering, connected: true, saved: readQualityLevel(root, rendering.quality).environment };
    } catch {
      return { rendering, connected: true, saved: null };
    }
  }

  /** A change to these files changes the project too. */
  private watch(files: readonly string[]): void {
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
    const material = shader === null ? null : this.materials.material(shader);
    return {
      environment: this.environment(shader).tokens,
      material: material?.keywords ?? [],
      materialSelections: material?.slot.kind === "saved" ? material.slot.selections : [],
      selections: shader === null ? [] : this.preview.project(this.project.root).shaders[shader]?.keywords ?? [],
    };
  }

  /** The profile tokens of a file: a .shader under its own preview, any other under the project's environment. */
  keywords(fileId: string): string[] {
    const tokens = layeredKeywords(this.layers(isShaderFile(fileId) ? fileId : null));
    return projectKeywords(this.project, fileId, tokens);
  }

  /** The values given to names that the file's conditions test. Only what shows the file itself uses them. */
  defines(fileId: string): Readonly<Record<string, string>> {
    return this.preview.project(this.project.root).defines[fileId] ?? {};
  }

  /** The profile tokens of a file under other materials, without its previewed keywords: a new one's, and none's. */
  otherKeywords(fileId: string): { initial: string[]; environment: string[] } {
    const shader = isShaderFile(fileId) ? fileId : null;
    const environment = projectKeywords(this.project, fileId, this.environment(shader).tokens);
    const material = shader === null ? [] : this.materials.newMaterial(shader).keywords;
    return { initial: layeredKeywords({ environment, material, selections: [] }), environment };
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
        this.watch(files);
        this.levels.set(index, level);
      } catch {
        this.levels.set(index, null);
      }
    }
    return this.levels.get(index) ?? null;
  }
}

/** `key`: `settings.<name>` or `scene.<name>`. */
function environmentValue(environment: RenderingEnvironment | null, key: string): string | number | boolean | null {
  const [group, name] = key.split(".") as ["settings" | "scene", string];
  return (environment?.[group] as Record<string, string | number | boolean> | undefined)?.[name] ?? null;
}

function fromBoth(project: EnvironmentChange | undefined, shader: EnvironmentChange | undefined): EnvironmentChange {
  return { ...project, ...shader, settings: { ...project?.settings, ...shader?.settings }, scene: { ...project?.scene, ...shader?.scene } };
}
