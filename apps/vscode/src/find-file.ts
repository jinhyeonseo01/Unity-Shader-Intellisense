// The quick search for a shader file by its name or path. VS Code's own Go to
// File leaves out what is outside the workspace or excluded there, which is
// most of Unity's packages and all of the editor's headers.
import { commands, l10n, window, type Disposable, type QuickPickItem, type Uri } from "vscode";
import type { FilesView } from "./files-view";

type Row = QuickPickItem & { document: Uri };

export class FileFinder implements Disposable {
  private readonly files: FilesView;
  private readonly registration: Disposable;
  private open: { shown: () => { rows: readonly Row[]; active: Row | undefined }; type: (query: string) => void } | undefined;

  constructor(files: FilesView) {
    this.files = files;
    this.registration = commands.registerCommand("unityShader.findFile", () => this.find());
  }

  dispose(): void {
    this.registration.dispose();
  }

  /** The list as the e2e tests read it, which can also type into it. `active`: the row that Enter opens. */
  shown(query?: string) {
    if (query !== undefined) this.open?.type(query);
    if (!this.open) return null;
    const { rows, active } = this.open.shown();
    const text = ({ label, description }: Row) => ({ label, description });
    return { rows: rows.map(text), active: active && text(active) };
  }

  private find(): void {
    const { files } = this;
    const list = window.createQuickPick<Row>();
    const fill = () => {
      list.items = files.files().map(({ name, path, icon, document }) => ({ label: name, description: path, iconPath: icon, document }));
    };
    const subscriptions = [
      files.onDidChangeTreeData(fill),
      list.onDidAccept(() => {
        const [chosen] = list.selectedItems;
        if (!chosen) return;
        list.hide();
        void commands.executeCommand("vscode.open", chosen.document);
      }),
      list.onDidHide(() => {
        this.open = undefined;
        subscriptions.forEach((subscription) => subscription.dispose());
        list.dispose();
      }),
    ];
    this.open = { shown: () => ({ rows: list.items, active: list.activeItems[0] }), type: (query) => { list.value = query; } };
    list.placeholder = l10n.t("Name or path of a shader file");
    // A path that is copied from an #include is found too.
    list.matchOnDescription = true;
    list.busy = true;
    fill();
    list.show();
    // The tree is not kept up to date while it is hidden.
    void files.read().then(() => { list.busy = false; });
  }
}
