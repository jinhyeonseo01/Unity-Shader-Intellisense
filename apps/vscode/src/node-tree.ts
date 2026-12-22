// A tree view drawn from plain nodes, which are made again when what they show
// changes. A node keeps its place and whether it is open by its `id`.
import {
  EventEmitter, ThemeColor, ThemeIcon, TreeItem, TreeItemCheckboxState, TreeItemCollapsibleState, window, type Disposable, type TreeDataProvider, type TreeView,
} from "vscode";

export type Node<T = unknown> = {
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  icon?: string;
  /** A theme color for the icon. */
  color?: string;
  /** Runs on a click or Enter, with the node unless `arguments` says otherwise. */
  command?: string;
  arguments?: unknown[];
  /** For the `when` of the node's menu items. */
  context?: string;
  /** Has a check box. */
  checked?: boolean;
  children?: Node<T>[];
  /** What the node is about, for the commands. */
  value?: T;
};

const flat = <T>(nodes: Node<T>[]): Node<T>[] => nodes.flatMap((node) => [node, ...flat(node.children ?? [])]);

export class NodeTree<T> implements TreeDataProvider<Node<T>>, Disposable {
  readonly view: TreeView<Node<T>>;
  private readonly changed = new EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private nodes: Node<T>[] = [];
  private parents = new Map<string, Node<T>>();
  private readonly opening = new Set<string>();

  constructor(id: string, checked?: (node: Node<T>, on: boolean) => void) {
    this.view = window.createTreeView<Node<T>>(id, { treeDataProvider: this, manageCheckboxStateManually: true });
    this.view.onDidChangeVisibility(() => this.open());
    this.view.onDidChangeCheckboxState(({ items }) => {
      for (const [node, state] of items) checked?.(node, state === TreeItemCheckboxState.Checked);
    });
  }

  show(nodes: Node<T>[]): void {
    if (JSON.stringify(nodes) === JSON.stringify(this.nodes)) return;
    const before = new Map(flat(this.nodes).map((node) => [node.id, node]));
    this.nodes = nodes;
    this.parents = new Map(flat(nodes).flatMap((node) => (node.children ?? []).map((child) => [child.id, node])));
    this.changed.fire();
    for (const { id, children } of flat(nodes)) {
      if (children?.length && before.has(id) && !before.get(id)!.children?.length) this.opening.add(id);
    }
    this.open();
  }

  /** VS Code leaves a node closed that had no children and got some. A hidden view waits: revealing a node would show it. */
  private open(): void {
    if (!this.view.visible) return;
    for (const node of flat(this.nodes).filter(({ id }) => this.opening.has(id))) {
      this.view.reveal(node, { select: false, focus: false, expand: true }).then(undefined, () => undefined);
    }
    this.opening.clear();
  }

  /** Draw what is there again: a check box the user clicked goes back to its value when the change was refused. */
  redraw(): void {
    this.changed.fire();
  }

  shown(): Node<T>[] {
    return this.nodes;
  }

  getChildren(node?: Node<T>): Node<T>[] {
    return node ? node.children ?? [] : this.nodes;
  }

  getParent(node: Node<T>): Node<T> | undefined {
    return this.parents.get(node.id);
  }

  getTreeItem(node: Node<T>): TreeItem {
    const item = new TreeItem(node.label, node.children?.length ? TreeItemCollapsibleState.Expanded : TreeItemCollapsibleState.None);
    item.id = node.id;
    item.description = node.description;
    item.tooltip = node.tooltip ?? [node.label, node.description].filter(Boolean).join(" · ");
    if (node.icon) item.iconPath = new ThemeIcon(node.icon, node.color ? new ThemeColor(node.color) : undefined);
    if (node.command) item.command = { command: node.command, title: node.label, arguments: node.arguments ?? [node] };
    item.contextValue = node.context;
    if (node.checked !== undefined) {
      item.checkboxState = {
        state: node.checked ? TreeItemCheckboxState.Checked : TreeItemCheckboxState.Unchecked,
        accessibilityInformation: { label: node.label },
      };
    }
    return item;
  }

  dispose(): void {
    this.view.dispose();
    this.changed.dispose();
  }
}
