// The rendering environment as a form: URP's settings and the scene
// assumptions, with what the project has and what the user previews. The
// server says which settings there are; the values it draws are always the
// server's, not what the page was left with.
import { l10n } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  ENVIRONMENT_REQUEST, type EnvironmentForm, type EnvironmentFormField, type EnvironmentParams, type EnvironmentValue,
} from "@clerin/shader-language-server/protocol";
import { FormView } from "./form-view";
import { environmentValueText, fileName, projectName, sceneLabel } from "./labels";
import { environmentChange, environmentScope, previewedShader, type Preview } from "./preview";
import { escapeHtml, type PageMessage } from "./page";
import type { ContextModel } from "./shader-context";

export class EnvironmentView extends FormView {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly preview: Preview;
  private readonly subscriptions: { dispose(): void }[];
  private asked = 0;
  private drawn: { params: EnvironmentParams; form: EnvironmentForm } | null = null;

  constructor(client: LanguageClient, model: ContextModel, preview: Preview) {
    super("unityShader.environment");
    this.client = client;
    this.model = model;
    this.preview = preview;
    this.subscriptions = [model.onDidChange(() => this.refresh()), preview.onDidChange(() => this.refresh())];
  }

  override dispose(): void {
    super.dispose();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  protected visibilityChanged(): void {
    this.refresh();
  }

  protected received(message: PageMessage): void {
    if (!this.drawn) return;
    const { params: { projectRoot, shader }, form } = this.drawn;
    const fields: EnvironmentValue[] = [form.platform, form.quality, ...form.sections.flatMap((section) => section.fields)];
    const field = fields.find(({ key }) => key === message.key);
    if (!field) return;
    const change = message.type === "action"
      ? { kind: "revert" as const, projectRoot, shader: field.scope === "project" ? null : shader, environment: [field.key] }
      : {
        kind: "environment" as const, projectRoot, shader: environmentScope(projectRoot, shader),
        set: environmentChange(field.key, typeof field.applied === "number" ? Number(message.value) : message.value),
      };
    void this.preview.change(change).then((applied) => applied || this.redraw(), () => this.redraw());
  }

  private refresh(): void {
    const context = this.model.last?.context;
    if (this.view) this.view.description = context?.environment.length ? l10n.t("Preview {0}", context.environment.length) : undefined;
    const ask = ++this.asked;
    if (!this.view?.visible) return;
    // Another kind of file leaves the last shader's values, which cannot be changed from there.
    if (!context || this.model.state === "none" || this.model.state === "outside") {
      this.drawn = null;
      this.draw(`<p>${escapeHtml(l10n.t("Open a shader file to preview another rendering environment."))}</p>`);
      return;
    }
    const params: EnvironmentParams = { projectRoot: context.project.root, shader: previewedShader(context) };
    this.client.sendRequest<EnvironmentForm | null>(ENVIRONMENT_REQUEST, params).then((form) => {
      if (ask !== this.asked || !form) return;
      this.drawn = { params, form };
      this.draw(this.page(params, form));
    }, () => undefined);
  }

  private page({ projectRoot, shader }: EnvironmentParams, form: EnvironmentForm): string {
    const choices = (values: readonly string[]) => values.map((value): [string, string] => [value, value]);
    const target = environmentScope(projectRoot, shader);
    return [
      `<p>${escapeHtml(target === null ? l10n.t("Changes apply to the whole project {0}.", projectName(projectRoot)) : l10n.t("Changes apply to {0}.", fileName(target)))}</p>`,
      this.row({ ...form.platform, label: l10n.t("Platform"), options: choices(form.platforms) }),
      form.quality.applied === null ? "" : this.row({ ...form.quality, label: l10n.t("Quality level"), options: choices(form.qualityLevels) }),
      form.sections.length ? "" : `<p>${escapeHtml(l10n.t("The project does not use URP: there are no settings to preview."))}</p>`,
      ...form.sections.map(({ id, title, fields }) => `<h3>${escapeHtml(title ?? sceneLabel(id))}</h3>${fields.map((field) => this.row(field)).join("")}`),
    ].join("");
  }

  private row({ key, label, options, base, applied, scope }: EnvironmentFormField): string {
    const id = `value-${key}`;
    const name = escapeHtml(label ?? sceneLabel(key));
    const attributes = `id="${id}" data-key="${key}"`;
    const control = options
      ? `<select ${attributes}>${options.map(([value, text]) => `<option value="${escapeHtml(String(value))}"${value === applied ? " selected" : ""}>${escapeHtml(text)}</option>`).join("")}</select>`
      : `<input type="checkbox" ${attributes}${applied === true ? " checked" : ""}>`;
    const baseText = options?.find(([value]) => value === base)?.[1] ?? environmentValueText(base);
    const change = scope === null ? "" : `<span class="change">${escapeHtml(scope === "project"
      ? l10n.t("Previewed in the whole project, instead of {0}", baseText) : l10n.t("Previewed, instead of {0}", baseText))}
<button data-action="revert" data-key="${key}" aria-label="${escapeHtml(l10n.t("Revert {0}", label ?? sceneLabel(key)))}">${escapeHtml(l10n.t("Revert"))}</button></span>`;
    return `<div class="row${scope === null ? "" : " changed"}"><label for="${id}">${name}</label>${control}${change}</div>`;
  }
}
