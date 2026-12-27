// What a project's shaders are analyzed under: its rendering environment with
// the previewed values, then the shader's material, then its previewed
// keywords (`KeywordLayers`). A shader's headers take the shader's profile.
import { settingAt, type EnvironmentValues, type SettingValue } from "@clerin/shader-engine/profile/environment-fields";
import { layeredKeywords, type KeywordLayers } from "@clerin/shader-engine/profile/keyword-layers";
import type { RenderingEnvironment } from "@clerin/shader-engine/profile/rendering-environment";
import { acceptedIn, type UrpVersion } from "@clerin/shader-engine/profile/urp-versions";
import { isShaderFile } from "@clerin/shader-engine/shaderlab/shaderlab-parser";
import type { EnvironmentItem, ProjectPlatform, ProjectRendering, UnityConnection, UnityProject } from "../protocol";
import { engineSettings } from "./player-settings";
import { environmentItems, keptItems, type PreviewStore } from "./preview-store";
import { projectKeywords } from "./project-keywords";
import { environmentTokens, readProjectRendering, readQualityLevel, urpOf, type QualityLevelEnvironment } from "./rendering-settings";
import { ShaderMaterials } from "./shader-materials";
import { presetLevel } from "./standalone-folder";
import type { UnityBridge } from "./unity-bridge";

type AppliedEnvironment = QualityLevelEnvironment & {
  platform: ProjectPlatform;
  quality: string | null;
  engine: EnvironmentValues["engine"];
  items: EnvironmentItem[];
  tokens: string[];
};

/** What the project's Unity editor tells. */
export type UnityState = Pick<UnityBridge, "state" | "environment" | "selectedMaterials" | "shaderNames">;

/** `connected`: an editor tells it. `saved`: what the files say, where the editor has changes that are not saved. */
type RenderingNow = { rendering: ProjectRendering; connected: boolean; saved: RenderingEnvironment | null };

export class ShaderProfiles {
  readonly materials: ShaderMaterials;
  /** The version of URP whose settings and rules the project gets. */
  readonly urp: UrpVersion;
  private readonly project: UnityProject;
  private readonly preview: PreviewStore;
  private readonly platform: NodeJS.Platform;
  private readonly unity: UnityState | undefined;
  // Of the preview's `revision`.
  private applied: AppliedEnvironment | undefined;
  private revision = -1;
  // A level another than the editor's, or one under a Volume Profile of the
  // scene, is read when it is first previewed; null: its files cannot be read.
  private readonly levels = new Map<string, QualityLevelEnvironment | null>();
  // Made when first asked for, and again when Unity tells of other settings.
  private inUse: RenderingNow | undefined;

  /** `read`: the text of a shader now. */
  constructor(project: UnityProject, preview: PreviewStore, read: (shader: string) => string | null, platform: NodeJS.Platform, unity?: UnityState) {
    this.materials = new ShaderMaterials(project, preview, read, unity);
    this.urp = urpOf(project.packages);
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
  savedValue(key: string): SettingValue | undefined {
    const { rendering, saved } = this.now();
    const [now, before] = [rendering.environment, saved].map((environment) => environment ? settingAt(environment, key) : undefined);
    return now === undefined || now === before ? undefined : before;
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
    this.applied = undefined;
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

  /** The project's environment with the previewed values. */
  environment(): AppliedEnvironment {
    if (this.revision !== this.preview.revision) {
      this.applied = undefined;
      this.revision = this.preview.revision;
    }
    return this.applied ??= this.apply();
  }

  /** The layers a shader's keywords come from; without a shader, the project's environment. */
  layers(shader: string | null): KeywordLayers {
    const material = shader === null ? null : this.materials.material(shader);
    return {
      environment: this.environment().tokens,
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
    const environment = projectKeywords(this.project, fileId, this.environment().tokens);
    const material = shader === null ? [] : this.materials.newMaterial(shader).keywords;
    return { initial: layeredKeywords({ environment, material, selections: [] }), environment };
  }

  private apply(): AppliedEnvironment {
    const { rendering } = this;
    // A preview kept from before the project changed its URP can have what this version does not.
    const change = keptItems(this.preview.project(this.project.root).environment ?? {},
      (key, value) => !/^(?:settings|scene)\./.test(key) || acceptedIn(this.urp, key, value));
    const editorLevel = rendering.quality === null ? null : rendering.qualityLevels[rendering.quality] ?? null;
    const level = change.quality === undefined ? null : this.level(change.quality);
    // A profile that is gone changes nothing.
    const underProfile = change.volumeProfile === undefined ? null : this.underProfile(level ? change.quality! : null, change.volumeProfile);
    const base = underProfile ?? level ?? rendering;
    const platform: ProjectPlatform = change.platform === undefined ? rendering.platform : { id: change.platform, source: "preview" };
    const environment = base.environment && {
      settings: { ...base.environment.settings, ...change.settings },
      scene: { ...base.environment.scene, ...change.scene },
    };
    const player = engineSettings(platform.id, rendering.player);
    const engine = { ...player, ...change.engine };
    const quality = level ? change.quality! : editorLevel;
    // Of each value that is no setting: what it is without the preview, and whether the preview changes it. A level or a profile that is gone changes nothing.
    const choices: Readonly<Record<string, { base: string | null; applies: boolean }>> = {
      platform: { base: rendering.platform.id, applies: true },
      quality: { base: editorLevel, applies: level !== null },
      volumeProfile: { base: null, applies: underProfile !== null },
    };
    const values = { ...base.environment, engine: player };
    const items = [...environmentItems(change)].flatMap(([key, applied]): EnvironmentItem[] => {
      // Without URP there are no settings to change but the Player settings.
      const { base: before, applies } = choices[key] ?? { base: settingAt(values, key) ?? null, applies: environment !== null || key.startsWith("engine.") };
      return applies ? [{ key, base: before, applied }] : [];
    });
    const { pipelineAsset, renderer, globalSettings, volumeProfile, unknownValues } = base;
    return {
      platform, quality, pipelineAsset, renderer, globalSettings, volumeProfile, unknownValues, environment, engine, items,
      tokens: environmentTokens(environment, platform.id, engine, this.urp),
    };
  }

  /** The environment of a quality level; null when its files cannot be read. */
  level(name: string): QualityLevelEnvironment | null {
    const { rendering } = this;
    const index = rendering.qualityLevels.indexOf(name);
    if (index < 0) return null;
    if (index === rendering.quality && rendering.source !== "preset") return rendering;
    if (this.project.standalone) return presetLevel(name);
    return this.read(index, null);
  }

  /** The environment of a quality level (null: the editor's) with a Volume Profile of the scene; null when that says nothing. */
  private underProfile(name: string | null, profile: string): QualityLevelEnvironment | null {
    const { rendering } = this;
    if (rendering.source !== "project") return null;
    const level = this.read(name === null ? rendering.quality : rendering.qualityLevels.indexOf(name), profile);
    return level?.volumeProfile === profile ? level : null;
  }

  private read(index: number | null, profile: string | null): QualityLevelEnvironment | null {
    const { root } = this.project;
    const key = `${index} ${profile ?? ""}`;
    if (!this.levels.has(key)) {
      try {
        const { files, ...level } = readQualityLevel(root, index, this.unity?.environment(root), profile);
        this.watch(files);
        this.levels.set(key, level);
      } catch {
        this.levels.set(key, null);
      }
    }
    return this.levels.get(key) ?? null;
  }
}
