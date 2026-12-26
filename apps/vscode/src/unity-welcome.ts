// The first shader opened from Unity shows what the extension has: the sidebar,
// and the dashboard in a tab behind the shader. Once per project: whoever
// closed them does not want them back.
import { commands, window, type Disposable, type Memento } from "vscode";
import type { UnityConnection } from "@clerin/shader-language-server/protocol";
import type { Dashboard } from "./dashboard";
import { isGraph } from "./graph-shaders";
import type { ContextModel } from "./shader-context";

const WELCOMED = "unityWelcome.projects";

export class UnityWelcome implements Disposable {
  private readonly model: ContextModel;
  private readonly dashboard: Dashboard;
  private readonly memory: Memento;
  private readonly subscription: Disposable;
  private opened: { projectRoot: string; asset: string } | undefined;

  constructor(model: ContextModel, dashboard: Dashboard, memory: Memento) {
    this.model = model;
    this.dashboard = dashboard;
    this.memory = memory;
    this.subscription = model.onDidChange(() => void this.show());
  }

  connected({ projectRoot, opened }: UnityConnection): void {
    if (opened !== null && !this.welcomed.includes(projectRoot)) this.opened = { projectRoot, asset: isGraph(opened.asset) ? `${opened.asset}.shader` : opened.asset };
  }

  dispose(): void {
    this.subscription.dispose();
  }

  private get welcomed(): string[] {
    return this.memory.get<string[]>(WELCOMED, []);
  }

  // Unity tells of the file before VS Code has opened it: a tab opened before
  // the file is in front would end up over it.
  private async show(): Promise<void> {
    const editor = window.activeTextEditor;
    const { opened, model: { last } } = this;
    if (!opened || !editor || last?.uri !== editor.document.uri.toString()) return;
    if (last.context.file !== opened.asset || last.context.project.root !== opened.projectRoot) return;
    this.opened = undefined;
    void this.memory.update(WELCOMED, [...this.welcomed, opened.projectRoot]);
    await commands.executeCommand("unityShader.showShaderPanel", { preserveFocus: true });
    await this.dashboard.openBehind(editor);
  }
}
