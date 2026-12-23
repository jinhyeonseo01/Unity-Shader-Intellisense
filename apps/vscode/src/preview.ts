// What the user previews, on the client's side: it sends each change against
// the state it is made on, and keeps the server's state in the workspace so
// that a new window starts from it. The presets the user saved are only here.
import { EventEmitter, l10n, window, workspace, Uri, type Disposable, type Memento } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  SET_PREVIEW_REQUEST, type EnvironmentChange, type EnvironmentValue, type KeywordSelection, type PreviewChange, type PreviewNotification, type PreviewState,
  type SetPreviewParams, type SetPreviewResult, type ShaderContext, type ShaderPreview,
} from "@clerin/shader-language-server/protocol";

const STATE_KEY = "unityShader.preview";
const PRESETS_KEY = "unityShader.presets";

/** The keyword choices of one shader under a name: its material's and those previewed over it. */
export type SavedPreset = { id: string; name: string; projectRoot: string; shader: string; keywords: string[]; selections: KeywordSelection[] };

/** The shader whose material and keywords a change made here is for; null for a file that has neither. */
export const previewedShader = (context: ShaderContext): string | null => (context.material ? context.shader : null);

/** What `unityShader.preview.scope` makes of a platform, quality or scene value. */
export function environmentScope(projectRoot: string, shader: string | null): string | null {
  const scope = workspace.getConfiguration("unityShader", Uri.file(projectRoot)).get("preview.scope");
  return scope === "project" ? null : shader;
}

/** What gives an environment field the value. Its own value again is no preview. */
export const environmentChange = (projectRoot: string, shader: string | null, { key, base, scope }: EnvironmentValue, value: string | number | boolean): PreviewChange =>
  (value === base ? { kind: "revert", projectRoot, shader: scope === "project" ? null : shader, environment: [key] }
    : { kind: "environment", projectRoot, shader: environmentScope(projectRoot, shader), set: environmentSet(key, value) });

/** One value by its `EnvironmentItem.key`. */
function environmentSet(key: string, value: string | number | boolean): EnvironmentChange {
  const [group, name] = key.split(".");
  return name === undefined ? { [group]: value } : { [group]: { [name]: value } };
}

export class Preview implements Disposable {
  private readonly changed = new EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly client: LanguageClient;
  private readonly storage: Memento;
  private revision = 0;
  private sending: Promise<unknown> = Promise.resolve();

  constructor(client: LanguageClient, storage: Memento) {
    this.client = client;
    this.storage = storage;
  }

  get state(): PreviewState {
    return this.storage.get<PreviewState>(STATE_KEY) ?? { projects: [] };
  }

  shader(projectRoot: string, shader: string): ShaderPreview {
    return this.state.projects.find(({ root }) => root === projectRoot)?.shaders[shader] ?? {};
  }

  /** A server that starts counts from zero, on the state it is given. */
  restarted(): void {
    this.revision = 0;
  }

  notified({ revision, state, dropped }: PreviewNotification): void {
    this.revision = revision;
    void this.storage.update(STATE_KEY, state);
    for (const { name, shader, reason } of dropped) {
      const file = shader.slice(shader.lastIndexOf("/") + 1);
      void window.showInformationMessage(reason === "missing"
        ? l10n.t("The material {0} is gone. {1} is shown with a new material again.", name, file)
        : l10n.t("The material {0} uses another shader now. {1} is shown with a new material again.", name, file));
    }
    this.changed.fire();
  }

  /**
   * Make one change after those before it. A change names the values it sets,
   * so one that crossed another is sent again; one made on a text that has
   * changed since (`document`) is not.
   */
  change(change: PreviewChange, document?: SetPreviewParams["document"]): Promise<boolean> {
    const sent = this.sending.then(() => this.send(change, document));
    this.sending = sent.catch(() => undefined);
    return sent;
  }

  /** All of them, those of a project, or those of one shader in it. */
  presets(projectRoot?: string, shader?: string): SavedPreset[] {
    return (this.storage.get<SavedPreset[]>(PRESETS_KEY) ?? [])
      .filter((preset) => (projectRoot === undefined || preset.projectRoot === projectRoot) && (shader === undefined || preset.shader === shader));
  }

  /** Keep a preset; it replaces the one with its id, also where a shader uses that. */
  async savePreset(preset: SavedPreset): Promise<void> {
    const { id, name, projectRoot, shader, keywords, selections } = preset;
    await this.storage.update(PRESETS_KEY, [...this.presets().filter((other) => other.id !== id), preset]);
    const { material } = this.shader(projectRoot, shader);
    if (material?.kind === "saved" && material.id === id) {
      await this.change({ kind: "material", projectRoot, shader, material: { kind: "saved", id, name, keywords, selections } });
    }
  }

  /** The shader that uses it goes back to a new material. */
  async deletePreset({ id, projectRoot, shader }: SavedPreset): Promise<void> {
    await this.storage.update(PRESETS_KEY, this.presets().filter((preset) => preset.id !== id));
    const { material } = this.shader(projectRoot, shader);
    if (material?.kind === "saved" && material.id === id) await this.change({ kind: "material", projectRoot, shader, material: { kind: "new" } });
  }

  dispose(): void {
    this.changed.dispose();
  }

  private async send(change: PreviewChange, document: SetPreviewParams["document"]): Promise<boolean> {
    for (;;) {
      const revision = this.revision;
      const answer = await this.client.sendRequest<SetPreviewResult>(SET_PREVIEW_REQUEST, { change, revision, document } satisfies SetPreviewParams);
      this.revision = Math.max(this.revision, answer.revision);
      if (answer.applied) return true;
      if (answer.reason === "stale" && answer.revision !== revision) continue;
      void window.showWarningMessage(answer.reason === "stale"
        ? l10n.t("The file changed meanwhile. Nothing was previewed.") : l10n.t("The project no longer has this value. Nothing was previewed."));
      return false;
    }
  }
}
