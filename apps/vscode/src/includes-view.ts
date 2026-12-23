// What the shader file that is edited includes in its pass, line by line, and
// which files include it. A native tree like that of the files; the include
// graph shows the same as a picture.
import {
  commands, EventEmitter, l10n, Range, ThemeColor, ThemeIcon, TreeItem, TreeItemCollapsibleState, window, type Disposable, type TreeDataProvider, type TreeView, type Uri,
} from "vscode";
import { stateText } from "./graph-html";
import { iconName, type FileIcon } from "./file-icons";
import type { GraphTarget } from "./graph-page";
import { notCompiledText, type Include, type IncludeGraphs, type Includes } from "./include-graphs";
import { fileName, pathText } from "./labels";
import type { ContextModel } from "./shader-context";

const VIEW = "unityShader.includes";

type Node = {
  id: string;
  parent: Node | null;
  includes: Includes;
  side: "to" | "from";
  /** The file this row is of. */
  file: string;
  /** Null for the two rows at the top. */
  include: Include | null;
};

/** A row as the e2e tests read it. */
export type ShownInclude = { label: string; description: string; icon: string; children: ShownInclude[] };

export class IncludesView implements TreeDataProvider<Node>, Disposable {
  private readonly graphs: IncludeGraphs;
  private readonly model: ContextModel;
  private readonly fileIcon: FileIcon;
  private readonly changed = new EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: TreeView<Node>;
  private readonly subscriptions: Disposable[];
  private roots: Node[] = [];
  private key = "";
  private asked = 0;
  private read = false;

  constructor(graphs: IncludeGraphs, model: ContextModel, fileIcon: FileIcon) {
    this.fileIcon = fileIcon;
    this.graphs = graphs;
    this.model = model;
    this.view = window.createTreeView(VIEW, { treeDataProvider: this });
    this.view.message = l10n.t("Open a shader file to see its includes.");
    const onNode = (name: string, run: (node: Node) => unknown) => commands.registerCommand(`${VIEW}.${name}`, (node?: Node) => node?.include && run(node));
    this.subscriptions = [
      this.changed,
      this.view,
      graphs.onDidChange(() => {
        this.read = false;
        void this.refresh();
      }),
      this.view.onDidChangeVisibility(() => void this.refresh()),
      onNode("goToLine", ({ includes, include }) => this.open(includes.uris.get(include!.from), include!.line)),
      onNode("showInGraph", ({ includes, file }) => {
        const { projectRoot, program } = includes;
        return commands.executeCommand("unityShader.showInGraph", { projectRoot, file, program } satisfies GraphTarget);
      }),
    ];
  }

  dispose(): void {
    this.asked++;
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  getChildren(node?: Node): Node[] {
    if (!node) return this.roots;
    if (!this.opens(node)) return [];
    const { includes, side, file } = node;
    return includes[side === "to" ? "of" : "to"](file).map((include): Node => {
      const next = side === "to" ? include.to ?? include.path : include.from;
      return { id: `${node.id}|${include.from}:${include.line}`, parent: node, includes, side, file: next, include };
    });
  }

  getParent(node: Node): Node | null {
    return node.parent;
  }

  getTreeItem(node: Node): TreeItem {
    const { id, includes, side, file, include } = node;
    const uri = includes.uris.get(file) ?? undefined;
    const state = !this.opens(node) || !this.count(node) ? TreeItemCollapsibleState.None
      : include || side === "from" ? TreeItemCollapsibleState.Collapsed : TreeItemCollapsibleState.Expanded;
    const item = new TreeItem(include ? fileName(file) : side === "to" ? l10n.t("Includes") : l10n.t("Included by"), state);
    item.id = id;
    if (!include) {
      item.description = String(this.count(node));
      return item;
    }
    const off = include.state === "skipped" || include.state === "again";
    item.description = [`:${include.line}`, this.repeats(node) ? l10n.t("includes itself") : stateText(include)].filter(Boolean).join("  ");
    item.tooltip = [`${pathText(include.from)}:${include.line}`, uri?.fsPath ?? file, ...(include.state === "skipped" ? [notCompiledText(include.condition)] : [])].join("\n");
    item.iconPath = include.to === null ? new ThemeIcon("warning", new ThemeColor("list.warningForeground"))
      : off || this.repeats(node) ? new ThemeIcon(include.state === "skipped" ? "circle-slash" : "references", new ThemeColor("disabledForeground")) : this.fileIcon(file);
    item.resourceUri = uri;
    item.contextValue = uri ? "file" : "missing";
    const [at, line] = side === "from" ? [uri, include.line] : uri ? [uri, 1] : [includes.uris.get(include.from), include.line];
    if (at) item.command = { command: "vscode.open", title: "", arguments: [at, { selection: new Range(line - 1, 0, line - 1, 0) }] };
    return item;
  }

  shown() {
    const outline = (node: Node, depth = 0): ShownInclude => {
      const { label, description, iconPath } = this.getTreeItem(node);
      return { label: String(label), description: String(description), icon: iconName(iconPath), children: depth < 3 ? this.getChildren(node).map((child) => outline(child, depth + 1)) : [] };
    };
    return { visible: this.view.visible, description: this.view.description ?? "", message: this.view.message, nodes: this.roots.map((root) => outline(root)) };
  }

  private count({ includes, side, file }: Node): number {
    return includes[side === "to" ? "of" : "to"](file).length;
  }

  /** Whether the file is among those that lead to this row. */
  private repeats({ file, parent }: Node): boolean {
    for (let at = parent; at; at = at.parent) if (at.file === file) return true;
    return false;
  }

  /** What a line already read or not compiled would include is elsewhere, or nowhere. */
  private opens(node: Node): boolean {
    const state = node.include?.state;
    return state !== "again" && state !== "skipped" && !(node.include && this.repeats(node));
  }

  private open(uri: Uri | null | undefined, line: number): unknown {
    return uri && commands.executeCommand("vscode.open", uri, { selection: new Range(line - 1, 0, line - 1, 0) });
  }

  private async refresh(): Promise<void> {
    if (!this.view.visible || this.read) return;
    const ask = ++this.asked;
    const { last } = this.model;
    const { revision } = this.graphs;
    if (!last) return this.show([], "", l10n.t("Open a shader file to see its includes."));
    const { file, shader, project } = last.context;
    // A header in no known pass includes what it writes.
    const [trace, whole] = await Promise.all([this.graphs.trace({ place: last.place }), this.graphs.project(project.root)]);
    if (trace === undefined || ask !== this.asked || revision !== this.graphs.revision) return;
    this.read = true;
    const inPass = shader !== null && trace?.includes.uris.has(file) ? trace.includes : null;
    const includes = inPass ?? (whole?.uris.has(file) ? whole : trace?.includes);
    if (!includes) return this.show([], "", l10n.t("The place of the cursor is in no pass."));
    const by = whole?.uris.has(file) ? whole : includes;
    const root = (side: Node["side"], from: Includes): Node => ({ id: `${side}|${project.root}|${file}`, parent: null, includes: from, side, file, include: null });
    const pass = inPass?.program?.pass?.label;
    this.show([root("to", includes), root("from", by)], [fileName(file), inPass && file !== shader ? fileName(shader!) : null, pass].filter(Boolean).join(" › "), undefined, `${includes.key}|${by.key}`);
  }

  private show(roots: Node[], description: string, message: string | undefined, key = ""): void {
    this.view.description = description;
    this.view.message = message;
    const shown = `${roots.map(({ id }) => id).join()}|${key}`;
    if (shown === this.key) return;
    this.key = shown;
    this.roots = roots;
    this.changed.fire();
  }
}
