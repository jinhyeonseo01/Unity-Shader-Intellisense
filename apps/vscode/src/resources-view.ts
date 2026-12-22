// What the server and its indexes use, read every two seconds while the view
// is open. Each bar has a limit of the same thing; a value without one, or one
// that is not known, is only written.
import { l10n } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { RESOURCE_USAGE_REQUEST, type IndexUsage, type MemoryUse, type ProjectUsage, type ResourceUsage } from "@clerin/shader-language-server/protocol";
import { FormView } from "./form-view";
import { indexLabel } from "./index-status";
import { projectName } from "./labels";
import { escapeHtml } from "./page";
import type { ContextModel } from "./shader-context";

const INTERVAL_MS = 2_000;

const STYLE = `
h3 { margin: 14px 0 4px; font-size: 11px; font-weight: 700; color: var(--vscode-sideBarSectionHeader-foreground, inherit); }
.use { padding: 4px 0; }
.use .line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; }
.use .value { color: var(--vscode-descriptionForeground); }
.bar { height: 6px; margin-top: 3px; border: 1px solid var(--vscode-contrastBorder, transparent); background: var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.35)); }
.bar div { height: 100%; background: var(--vscode-progressBar-background); }
.over .bar div { background: var(--vscode-editorWarning-foreground); }
`;

function bytesText(bytes: number): string {
  const units = ["B", "KiB", "MiB", "GiB"];
  const unit = bytes > 0 ? Math.min(units.length - 1, Math.floor(Math.log2(bytes) / 10)) : 0;
  const value = bytes / 1024 ** unit;
  return `${unit === 0 || value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function use(name: string, value: string, bar?: { value: number; limit: number; over?: string }): string {
  const text = bar?.over && bar.value > bar.limit ? `${value}, ${bar.over}` : value;
  const drawn = bar && bar.limit > 0 ? `<div class="bar" role="meter" aria-label="${escapeHtml(name)}" aria-valuemin="0" aria-valuemax="${bar.limit}"
 aria-valuenow="${Math.min(bar.value, bar.limit)}" aria-valuetext="${escapeHtml(text)}"><div style="width:${Math.min(100, (bar.value / bar.limit) * 100).toFixed(1)}%"></div></div>` : "";
  return `<div class="use${bar && bar.value > bar.limit ? " over" : ""}"><div class="line"><span>${escapeHtml(name)}</span><span class="value">${escapeHtml(text)}</span></div>${drawn}</div>`;
}

function memory(name: string, { bytes, limit }: MemoryUse): string {
  if (limit === null) return use(name, bytesText(bytes));
  return use(name, l10n.t("{0} of {1}", bytesText(bytes), bytesText(limit)),
    { value: bytes, limit, over: l10n.t("{0} over the limit", bytesText(Math.max(0, bytes - limit))) });
}

export class ResourcesView extends FormView {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly subscription: { dispose(): void };
  private usage: ResourceUsage | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  // Counts the times the view was shown or its server replaced: an answer from before is dropped.
  private run = 0;
  private asking = false;
  /** How many requests were sent, for the e2e tests. */
  requests = 0;

  constructor(client: LanguageClient, model: ContextModel) {
    super("unityShader.resources", STYLE);
    this.client = client;
    this.model = model;
    this.subscription = model.onDidChange(() => this.redrawPage());
  }

  /** The server stopped: its numbers say nothing about the next one. */
  clear(): void {
    this.usage = null;
    this.restart();
    this.redrawPage();
  }

  override dispose(): void {
    super.dispose();
    this.subscription.dispose();
    this.run++;
    clearTimeout(this.timer);
  }

  protected received(): void {
    // Nothing on this page is set.
  }

  protected visibilityChanged(): void {
    this.restart();
    this.redrawPage();
  }

  private restart(): void {
    this.run++;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.view?.visible) void this.ask(this.run);
  }

  private async ask(run: number): Promise<void> {
    if (!this.asking) {
      this.asking = true;
      this.requests++;
      const answer = await this.client.sendRequest<ResourceUsage>(RESOURCE_USAGE_REQUEST).catch(() => null);
      this.asking = false;
      if (run === this.run && answer) {
        this.usage = answer;
        this.redrawPage();
      }
    }
    if (run === this.run) this.timer = setTimeout(() => void this.ask(run), INTERVAL_MS);
  }

  private redrawPage(): void {
    if (this.view?.visible) this.draw(this.usage ? this.page(this.usage) : `<p>${escapeHtml(l10n.t("Reading the server's usage"))}</p>`);
  }

  private page({ process, serverHeap, indexHeap, projects }: ResourceUsage): string {
    // The project of the shader being edited, or all of them.
    const root = this.model.active?.project.root;
    const shown = projects.filter(({ projectRoot }) => root === undefined || projectRoot === root);
    return [
      `<h3>${escapeHtml(l10n.t("Server"))}</h3>`,
      memory(l10n.t("Process memory"), process),
      memory(l10n.t("Server heap"), serverHeap),
      indexHeap ? memory(l10n.t("Index heap"), indexHeap) : use(l10n.t("Index heap"), l10n.t("not running")),
      ...shown.map((project) => this.project(project)),
    ].join("");
  }

  private project({ projectRoot, analysisCache, index }: ProjectUsage): string {
    const status = this.model.indexes.get(projectRoot);
    const busy = status && (status.state === "indexing" || status.state === "recovering");
    return [
      `<h3>${escapeHtml(projectName(projectRoot))}</h3>`,
      memory(l10n.t("Analysis cache (estimated)"), analysisCache),
      status ? use(l10n.t("Index"), indexLabel(status), busy && status.total ? { value: status.done, limit: status.total } : undefined) : "",
      index ? this.index(index) : "",
    ].join("");
  }

  private index({ sourceFiles, assetFiles, unreadableFiles, units, reusedUnits, origin, file }: IndexUsage): string {
    return [
      use(l10n.t("Shader sources"), l10n.t("{0} files", sourceFiles)),
      use(l10n.t("C#, materials and other assets"), l10n.t("{0} files", assetFiles)),
      unreadableFiles ? use(l10n.t("Unreadable"), l10n.t("{0} files", unreadableFiles)) : "",
      use(l10n.t("Units reused by the last build"), l10n.t("{0} of {1}, {2} analyzed again", reusedUnits, units, units - reusedUnits), { value: reusedUnits, limit: units }),
      use(l10n.t("Index cache on disk"), file ? `${bytesText(file.bytes)}, ${new Date(file.savedAt).toLocaleString()}` : l10n.t("in memory only")),
      use(l10n.t("Index at the last start"), origin === "restored" ? l10n.t("restored from its cache") : l10n.t("built from the sources")),
    ].join("");
  }
}
