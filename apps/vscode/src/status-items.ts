// Items about the active shader file. The context item, in the status bar,
// says which pass it is analyzed in and how much is previewed, and in its
// tooltip under what; a click opens the sidebar. The project
// item, among the language status items (`{}` beside the language name, where
// the user can pin it), gives the project's Unity and URP versions and turns
// into a warning when the server could not read its settings or find its editor.
import { l10n, languages, LanguageStatusSeverity, StatusBarAlignment, window, workspace, type Disposable, type DocumentSelector, type LanguageStatusItem } from "vscode";
import type { IndexStatus, SearchScope, ShaderContext } from "@clerin/shader-language-server/protocol";
import { indexDisplay } from "./index-status";
import { fileName, materialName, materialOrigin, platformSource, projectName, projectWarnings, qualitySource, qualityText, versionsText } from "./labels";
import { OPEN_FILE_PROJECT } from "./open-file";
import type { ContextModel } from "./shader-context";

/** What the items show, for the e2e tests: they ask through a command. */
export type ShownStatus = {
  context: { text: string; tooltip: string } | null;
  project: { text: string; detail: string; severity: "information" | "warning" };
  index: IndexStatus | null;
  indexBar: { text: string; tooltip: string } | null;
  search: SearchScope | null;
};

export class StatusItems implements Disposable {
  private readonly model: ContextModel;
  private readonly context = window.createStatusBarItem("unityShader.context", StatusBarAlignment.Right, 100);
  private readonly index = window.createStatusBarItem("unityShader.index", StatusBarAlignment.Right, 99);
  private displayedIndex: ReturnType<typeof indexDisplay> = null;
  private readonly project: LanguageStatusItem;
  private readonly subscription: Disposable;
  private contextShown = false;
  private search: SearchScope | null = null;
  private searchMessage?: Disposable;

  constructor(model: ContextModel, selector: DocumentSelector) {
    this.model = model;
    this.project = languages.createLanguageStatusItem("unityShader.project", selector);
    this.context.name = l10n.t("Unity Shader Context");
    this.context.command = "unityShader.showShaderPanel";
    this.index.name = l10n.t("Unity Shader Index");
    this.index.command = { title: "", command: "unityShader.openDashboard", arguments: ["home", "index"] };
    this.project.name = l10n.t("Unity Project");
    this.subscription = model.onDidChange(() => this.show());
  }

  searched(scope: SearchScope): void {
    this.search = scope;
    this.searchMessage?.dispose();
    this.searchMessage = undefined;
    if (scope.state === "ready") return;
    const text = scope.kind === "symbols"
      ? l10n.t("Workspace symbols searched in {0}/{1} projects. Results may be incomplete.", scope.checked, scope.total)
      : scope.total === null ? l10n.t("References checked in the current shader unit only.")
        : l10n.t("Project references checked in {0}/{1} units. Results may be incomplete.", scope.checked, scope.total);
    this.searchMessage = window.setStatusBarMessage(text, 8_000);
  }

  shown(): ShownStatus {
    return {
      context: this.contextShown ? { text: this.context.text, tooltip: String(this.context.tooltip) } : null,
      project: {
        text: this.project.text,
        detail: this.project.detail ?? "",
        severity: this.project.severity === LanguageStatusSeverity.Warning ? "warning" : "information",
      },
      index: this.displayedIndex?.single ?? null,
      indexBar: this.displayedIndex && { text: this.index.text, tooltip: String(this.index.tooltip) },
      search: this.search,
    };
  }

  dispose(): void {
    this.subscription.dispose();
    this.context.dispose();
    this.index.dispose();
    this.searchMessage?.dispose();
    this.project.dispose();
  }

  private show(): void {
    const { active: answer, state } = this.model;
    this.showContext(answer);
    this.showIndex();
    if (!answer) {
      if (state !== "outside") return;
      const uri = window.activeTextEditor?.document.uri;
      const left = !!uri && /\.hlsli?$/i.test(uri.path) && workspace.getConfiguration("unityShader", uri).get("onlyUnityFiles") === true;
      this.project.text = left ? l10n.t("Not a Unity file") : l10n.t("Not in a Unity project");
      this.project.detail = left ? l10n.t("left to other extensions") : "";
      this.project.command = left ? { title: l10n.t("Open the setting"), command: "workbench.action.openSettings", arguments: ["unityShader.onlyUnityFiles"] } : undefined;
      this.project.severity = LanguageStatusSeverity.Information;
      return;
    }
    const { root, editorVersion, editorFound, standalone, unopened } = answer.project;
    const warnings = projectWarnings(editorVersion, editorFound, answer.rendering.notice, standalone);
    const elsewhere = unopened && !standalone;
    this.project.text = elsewhere ? l10n.t("Not open here: {0}", projectName(root)) : versionsText(answer.project);
    this.project.command = standalone
      ? { title: l10n.t("Choose Unity version"), command: "unityShader.pickUnityVersion", arguments: [root] }
      : elsewhere ? { title: l10n.t("Open Project in New Window"), command: OPEN_FILE_PROJECT } : undefined;
    this.project.detail = warnings.length > 0 ? warnings.join("; ") : elsewhere ? versionsText(answer.project)
      : unopened ? l10n.t("file outside a Unity project") : projectName(root);
    this.project.severity = warnings.length > 0 ? LanguageStatusSeverity.Warning : LanguageStatusSeverity.Information;
  }

  private showContext(answer: ShaderContext | null): void {
    this.contextShown = answer !== null;
    if (!answer) {
      this.context.hide();
      return;
    }
    const { shader, pass, platform, material, changes, cursorKeywords, file, host } = answer;
    const ownShader = shader === file;
    const cursor = cursorKeywords?.length ? l10n.t("Cursor profile {0}", cursorKeywords.map((keyword) => `+${keyword}`).join(" ")) : null;
    const previewed = changes > 0 ? l10n.t("Preview {0}", changes) : null;
    // A header's pass is in another file than the one that is edited.
    const where = shader === null ? l10n.t("No host shader") : !pass ? fileName(shader) : ownShader ? pass : `${fileName(shader)} › ${pass}`;
    this.context.text = [host === "assumed" ? l10n.t("{0} (assumed)", where) : where, previewed, cursor].filter(Boolean).join(" · ");
    // Plain text: values are file names and pass names, which Markdown could misread.
    this.context.tooltip = [
      shader === null
        ? l10n.t("No shader pass includes this file in the current context. It is analyzed alone.")
        : ownShader ? l10n.t("Shader: {0}", shader)
        : host === "assumed" ? l10n.t("Shader: {0} (assumed to include this file)", shader) : l10n.t("Shader: {0} (the shader that includes this file)", shader),
      pass && (ownShader ? l10n.t("Pass: {0} (at the cursor)", pass) : l10n.t("Pass: {0}", pass)),
      l10n.t("Platform: {0}, {1}", platform.id, platformSource(answer)),
      l10n.t("Quality level: {0}, {1}", qualityText(answer), qualitySource(answer)),
      material && l10n.t("Material: {0}, {1}", materialName(material), materialOrigin(material)),
      previewed && l10n.t("Preview: {0} changes over the project's values", changes),
      cursor,
    ].filter(Boolean).join("\n");
    this.context.show();
  }

  private showIndex(): void {
    const display = indexDisplay(this.model.indexes.values(), this.model.active?.project.root);
    this.displayedIndex = display;
    if (!display) {
      this.index.hide();
      return;
    }
    this.index.text = display.text;
    this.index.tooltip = display.tooltip;
    this.index.show();
  }
}
