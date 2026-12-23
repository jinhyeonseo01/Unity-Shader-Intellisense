// The ways into the dashboard, on top of the sidebar. VS Code gives an open
// section at least 120 pixels, which these rows fill.
import { l10n, ThemeIcon, TreeItem, window, type Disposable, type TreeDataProvider } from "vscode";

const row = (label: string, icon: string, command: string): TreeItem =>
  Object.assign(new TreeItem(label), { iconPath: new ThemeIcon(icon), command: { command, title: "" } });

export class DashboardView implements TreeDataProvider<TreeItem>, Disposable {
  private readonly rows = [
    row(l10n.t("Open Dashboard"), "home", "unityShader.openDashboard"),
    row(l10n.t("Graph"), "type-hierarchy", "unityShader.openGraph"),
    row(l10n.t("Symbols"), "symbol-misc", "unityShader.openSymbols"),
    row(l10n.t("Settings"), "settings-gear", "unityShader.openSettings"),
    row(l10n.t("New Shader"), "new-file", "unityShader.newShader"),
  ];
  private readonly view = window.createTreeView("unityShader.dashboard", { treeDataProvider: this });

  dispose(): void {
    this.view.dispose();
  }

  getChildren(node?: TreeItem): TreeItem[] {
    return node ? [] : this.rows;
  }

  getTreeItem(node: TreeItem): TreeItem {
    return node;
  }

  /** The rows, for the e2e tests. */
  shown(): { visible: boolean; rows: { label: string; command: string }[] } {
    return { visible: this.view.visible, rows: this.rows.map(({ label, command }) => ({ label: label as string, command: command!.command })) };
  }
}
