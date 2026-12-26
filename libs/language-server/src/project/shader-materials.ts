// The material each shader of a project is analyzed with: the one the user
// chose, a new one's keywords, or the one selected in Unity while the shader
// follows it.
import { SourceFile } from "@clerin/shader-engine/text/source-file";
import type { DroppedMaterial, MaterialContext, MaterialSlot, ProjectMaterialResult, UnityProject } from "../protocol";
import { assetOfShader } from "./graph-shaders";
import { materialPresets, newMaterial, presetMaterial, type MaterialDefaults } from "./material-defaults";
import type { FoundMaterial, PreviewStore } from "./preview-store";
import type { SelectedMaterial, UnityBridge } from "./unity-bridge";

/** Finds a material in the project's current index; null while no index can answer. */
export type FindMaterial = (guid: string, fileId: string) => Promise<ProjectMaterialResult | null>;
type ProjectSlot = Extract<MaterialSlot, { kind: "project" }>;

const PENDING: FoundMaterial = { status: "pending", path: null, keywords: [] };
const slotKey = ({ guid, fileId }: ProjectSlot) => `${guid}:${fileId}`;

const NEW_MATERIAL: MaterialSlot = { kind: "new" };

export class ShaderMaterials {
  private readonly project: UnityProject;
  private readonly preview: PreviewStore;
  private readonly read: (shader: string) => string | null;
  private readonly unity: Pick<UnityBridge, "selectedMaterials"> | undefined;
  // By shader, until its file changes.
  private readonly newMaterials = new Map<string, MaterialDefaults>();
  // By shader that follows Unity's selection, what it last was given.
  private followed = new Map<string, string>();

  /** `read`: the text of a shader now. */
  constructor(project: UnityProject, preview: PreviewStore, read: ShaderMaterials["read"], unity: ShaderMaterials["unity"]) {
    this.project = project;
    this.preview = preview;
    this.read = read;
    this.unity = unity;
  }

  /** The text of a file changed. */
  fileChanged(fileId: string): void {
    this.newMaterials.delete(fileId);
  }

  material(shader: string): MaterialContext {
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
    const using = selected.filter((material) => material.shader === assetOfShader(shader));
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

  /** What a new material of the shader has. */
  newMaterial(shader: string): MaterialDefaults {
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
    if (material?.shaderPath && material.shaderPath !== assetOfShader(shader)) return "otherShader";
    return { status: result.status, path: material?.path ?? null, keywords: result.status === "resolved" ? result.keywords : [] };
  }

  private slot(shader: string): MaterialSlot {
    return this.preview.project(this.project.root).shaders[shader]?.material ?? NEW_MATERIAL;
  }
}
