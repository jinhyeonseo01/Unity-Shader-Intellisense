// The shader files of the workspace's projects, and only those: what the index
// reads in Assets/, in the project's packages and in the editor. A native tree,
// so that its keyboard, search and decorations are the Explorer's.
import * as path from "node:path";
import {
  commands, env, EventEmitter, l10n, ThemeColor, ThemeIcon, TreeItem, TreeItemCollapsibleState, Uri, ViewColumn, window, workspace,
  type Disposable, type TreeDataProvider, type TreeView,
} from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import { SHADER_FILES_REQUEST, type ShaderFileList, type ShaderFileRoot } from "@clerin/shader-language-server/protocol";
import { iconName, type FileIcon } from "./file-icons";
import type { GraphTarget } from "./graph-page";
import { projectName } from "./labels";

// Unity and version control tools write many files at once.
const REFRESH_DELAY_MS = 200;
const VIEW = "unityShader.files";

type Node = {
  /** Stays the same when the list is read again, so that VS Code keeps what is expanded and selected. */
  id: string;
  label: string;
  parent: Node | null;
  /** Null for a file. */
  children: Node[] | null;
  uri?: Uri;
  /** The path to include a file by. */
  include?: string;
  /** The file in the include graph. */
  target?: GraphTarget;
  description?: string;
  icon?: ThemeIcon;
  expanded?: boolean;
  /** What a click runs, of a node that is no file. */
  command?: string;
};

/** A node as the e2e tests read it. */
export type ShownNode = { label: string; description?: string; icon?: string; children?: ShownNode[] };

const GROUPS: { kind: ShaderFileRoot["kind"]; label: string }[] = [
  { kind: "assets", label: "Assets" },
  { kind: "packages", label: "Packages" },
  { kind: "packageCache", label: "PackageCache" },
  { kind: "builtin", label: "CGIncludes" },
];

// The way into the dashboard, above the files. It is a row because VS Code gives
// a section of its own at least 120 pixels. Its buttons are in the manifest.
const dashboardRow = (): Node => ({ id: "dashboard", label: l10n.t("Open Dashboard"), parent: null, children: null, icon: new ThemeIcon("home"), command: "unityShader.openDashboard" });

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a: Node, b: Node) => Number(!a.children) - Number(!b.children) || order.compare(a.label, b.label);
// Windows and macOS do not tell the case of a path's letters apart, and the editor can be given either.
const fileKey = ({ fsPath }: Uri) => process.platform === "linux" ? fsPath : fsPath.toLowerCase();

function branch(parent: Node | null, id: string, label: string, more: Partial<Node> = {}): Node {
  const node: Node = { id: parent ? `${parent.id}/${id}` : id, label, parent, children: [], ...more };
  parent?.children!.push(node);
  return node;
}

/** Puts the files of a root, and the folders they are in, below its node. */
function addFiles(top: Node, { id: rootId, path: rootPath, kind, files, unreadable }: ShaderFileRoot, projectRoot: string, byFile: Map<string, Node>): void {
  const folders = new Map([["", top]]);
  const folderOf = (relative: string): Node => {
    let node = folders.get(relative);
    if (!node) {
      const slash = relative.lastIndexOf("/");
      const name = relative.slice(slash + 1);
      node = branch(folderOf(relative.slice(0, Math.max(0, slash))), name, name, { uri: Uri.file(path.join(rootPath, relative)) });
      folders.set(relative, node);
    }
    return node;
  };
  for (const file of files) {
    const slash = file.lastIndexOf("/");
    const name = file.slice(slash + 1);
    const uri = Uri.file(path.join(rootPath, file));
    // Unity finds the editor's headers by their name alone.
    const node = branch(folderOf(file.slice(0, Math.max(0, slash))), name, name, { children: null, uri, include: kind === "builtin" ? file : `${rootId}/${file}`,
      target: { projectRoot, file: `${rootId}/${file}`, program: null } });
    if (!byFile.has(fileKey(uri))) byFile.set(fileKey(uri), node);
  }
  for (const relative of unreadable) {
    Object.assign(folderOf(relative), { description: l10n.t("could not be read"), icon: new ThemeIcon("warning", new ThemeColor("list.warningForeground")) });
  }
  for (const folder of folders.values()) folder.children!.sort(byName);
}

function projectNodes(roots: ShaderFileRoot[], projectRoot: string, project: Node | null, byFile: Map<string, Node>): Node[] {
  return GROUPS.flatMap(({ kind, label }) => {
    const held = roots.filter((root) => root.kind === kind);
    if (!held.length) return [];
    const single = kind === "assets" || kind === "builtin";
    const readOnly = held.every((root) => root.readOnly);
    const group = branch(project, project ? kind : `${projectRoot}|${kind}`, label, {
      uri: Uri.file(single ? held[0].path : path.join(projectRoot, ...(kind === "packages" ? ["Packages"] : ["Library", "PackageCache"]))),
      expanded: kind === "assets",
      ...(readOnly ? { description: l10n.t("read-only") } : {}),
    });
    if (single) {
      addFiles(group, held[0], projectRoot, byFile);
      return [group];
    }
    for (const root of held) {
      const place = root.elsewhere ? (root.readOnly ? l10n.t("the editor's copy") : l10n.t("outside the project")) : null;
      addFiles(branch(group, root.id, root.id.slice("Packages/".length), {
        uri: Uri.file(root.path), icon: new ThemeIcon("package"), description: [root.version, place].filter(Boolean).join(" · "),
      }), root, projectRoot, byFile);
    }
    group.children!.sort(byName);
    return [group];
  });
}

export class FilesView implements TreeDataProvider<Node>, Disposable {
  private readonly client: LanguageClient;
  private readonly fileIcon: FileIcon;
  private readonly changed = new EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly view: TreeView<Node>;
  private readonly subscriptions: Disposable[];
  private nodes: Node[] = [];
  private readonly dashboard = dashboardRow();
  /** Whether a folder is open; without one the welcome text of the empty view is shown. */
  private hasFolder = false;
  private byFile = new Map<string, Node>();
  /** The answer that is shown; null before the first one. */
  private answer: string | null = null;
  private asked = 0;
  private running = false;
  /** While the tree is brought to a file; `again` when another was asked for since. */
  private revealing: { again: boolean } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(client: LanguageClient, fileIcon: FileIcon) {
    this.client = client;
    this.fileIcon = fileIcon;
    this.view = window.createTreeView(VIEW, { treeDataProvider: this });
    const onFile = (id: string, run: (node: Node & { uri: Uri }) => unknown) =>
      commands.registerCommand(id, (node?: Node) => node?.uri && run(node as Node & { uri: Uri }));
    this.subscriptions = [
      this.changed,
      this.view,
      // It also finds what changed where VS Code watches no files, such as a local package's folder.
      this.view.onDidChangeVisibility(({ visible }) => {
        if (visible) this.refresh();
      }),
      window.onDidChangeActiveTextEditor(() => this.follow()),
      onFile("unityShader.files.openToSide", ({ uri }) => commands.executeCommand("vscode.open", uri, ViewColumn.Beside)),
      onFile("unityShader.files.copyIncludePath", ({ include }) => include && env.clipboard.writeText(include)),
      onFile("unityShader.files.showInGraph", ({ target }) => target && commands.executeCommand("unityShader.showInGraph", target)),
      onFile("unityShader.files.reveal", ({ uri }) => commands.executeCommand("revealFileInOS", uri)),
    ];
  }

  /** The files or the projects changed. */
  refresh(): void {
    if (!this.running || !this.view.visible) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.read(), this.answer === null ? 0 : REFRESH_DELAY_MS);
  }

  started(): void {
    this.running = true;
    this.refresh();
  }

  /** The server stopped: the list stays until the next one answers, which finds most of it as it was. */
  stopped(): void {
    this.running = false;
    this.asked++;
    clearTimeout(this.timer);
  }

  dispose(): void {
    this.stopped();
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  getChildren(node?: Node): Node[] {
    return node ? node.children ?? [] : this.hasFolder ? [this.dashboard, ...this.nodes] : [];
  }

  getParent(node: Node): Node | null {
    return node.parent;
  }

  getTreeItem({ id, label, children, uri, include, description, icon, expanded, command }: Node): TreeItem {
    const item = new TreeItem(label, !children?.length ? TreeItemCollapsibleState.None
      : expanded ? TreeItemCollapsibleState.Expanded : TreeItemCollapsibleState.Collapsed);
    item.id = id;
    item.description = description;
    item.tooltip = uri?.fsPath;
    item.iconPath = icon ?? (children ? ThemeIcon.Folder : this.fileIcon(label));
    item.resourceUri = uri;
    if (uri) item.contextValue = include ? "file" : "folder";
    if (command) {
      item.contextValue = id;
      item.command = { command, title: "" };
    }
    if (include) item.command = { command: "vscode.open", title: "", arguments: [uri] };
    return item;
  }

  /** What the view holds, for the e2e tests. */
  shown(): { visible: boolean; message: string | undefined; selected: string[]; top: TreeItem | null; nodes: ShownNode[] } {
    const outline = ({ label, description, children }: Node): ShownNode => ({
      label, ...(description ? { description } : {}), ...(children ? { children: children.map(outline) } : { icon: iconName(this.fileIcon(label)) }),
    });
    return { visible: this.view.visible, message: this.view.message, selected: this.view.selection.map(({ id }) => id), top: this.hasFolder ? this.getTreeItem(this.getChildren()[0]) : null, nodes: this.nodes.map(outline) };
  }

  private async read(): Promise<void> {
    const ask = ++this.asked;
    const asking = this.client.sendRequest<ShaderFileList[]>(SHADER_FILES_REQUEST).catch(() => null);
    const lists = await (this.answer === null ? window.withProgress({ location: { viewId: VIEW } }, () => asking) : asking);
    if (ask !== this.asked || !lists) return;
    const answer = JSON.stringify(lists);
    if (answer === this.answer) return;
    this.answer = answer;
    this.show(lists);
    this.changed.fire();
    this.follow();
  }

  private show(lists: ShaderFileList[]): void {
    this.byFile = new Map();
    this.hasFolder = lists.length > 0;
    const several = lists.length > 1;
    this.nodes = lists.flatMap(({ projectRoot, roots }) => {
      const project = several ? branch(null, projectRoot, projectName(projectRoot), { uri: Uri.file(projectRoot), expanded: true }) : null;
      if (project && !roots) project.description = l10n.t("folder outside a Unity project");
      const nodes = projectNodes(roots ?? [], projectRoot, project, this.byFile);
      return project ? [project] : nodes;
    });
    // Without a folder the manifest's welcome text offers to open one.
    this.view.message = this.nodes.length || !lists.length ? undefined
      : lists[0].roots ? l10n.t("The project has no shader files.") : l10n.t("Only the files of a Unity project are listed here.");
  }

  /** Selects the file being edited, as the Explorer does. */
  private follow(): void {
    const uri = window.activeTextEditor?.document.uri;
    if (!uri || !this.view.visible || workspace.getConfiguration("explorer").get("autoReveal") !== true) return;
    const node = this.byFile.get(fileKey(uri));
    if (!node || this.view.selection[0] === node) return;
    // One after the other: of two at once, the first can end last and select its file.
    if (this.revealing) {
      this.revealing.again = true;
      return;
    }
    const revealing = this.revealing = { again: false };
    const done = () => {
      this.revealing = null;
      if (revealing.again) this.follow();
    };
    // It fails when the list is replaced before VS Code gets to it.
    this.view.reveal(node, { select: true, focus: false }).then(done, done);
  }
}
