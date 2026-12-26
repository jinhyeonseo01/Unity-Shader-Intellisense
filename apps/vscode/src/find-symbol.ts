// The quick search for a symbol by its name or by what it does: a list under
// the search box, which leaves the editor as it is until one is chosen.
import { commands, l10n, ThemeIcon, Uri, ViewColumn, window, type Disposable, type QuickInputButton, type QuickPickItem } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import type { SymbolKind } from "@clerin/shader-language-server/protocol";
import { indexLabel } from "./index-status";
import { fileName, projectName } from "./labels";
import { openFile } from "./open-file";
import type { ContextModel } from "./shader-context";
import { SymbolQuestions } from "./symbol-search";
import { kindText, symbolPlace, type SymbolKey } from "./symbols-html";

export const SHOW_SYMBOL = "unityShader.showSymbol";
/** What `SHOW_SYMBOL` shows in the explorer. `query`: the search to list beside it, its name where there is none. */
export type SymbolTarget = SymbolKey & { projectRoot: string; query?: string };

const ROWS = 60;
const ICONS: Record<SymbolKind, string> = {
  function: "symbol-method", struct: "symbol-struct", macro: "symbol-constant", variable: "symbol-variable", cbuffer: "symbol-namespace", typedef: "symbol-interface", keyword: "symbol-keyword",
};

type Row = QuickPickItem & { symbol: SymbolKey; uri: string; line: number; character: number };
type Search = { query: string; row: Row | null; root: string | null };

const same = (a: Row, b: Row | null) => a.uri === b?.uri && a.line === b.line && a.character === b.character && a.symbol.name === b.symbol.name;

export class SymbolFinder implements Disposable {
  private readonly client: LanguageClient;
  private readonly model: ContextModel;
  private readonly subscriptions: Disposable[];
  private last: Search = { query: "", row: null, root: null };
  private open: { rows: () => readonly Row[]; type: (query: string) => void } | undefined;

  constructor(client: LanguageClient, model: ContextModel) {
    this.client = client;
    this.model = model;
    this.subscriptions = [
      commands.registerCommand("unityShader.findSymbol", () => this.find({ query: "", row: null, root: null })),
      commands.registerCommand("unityShader.findSymbolAgain", () => this.find(this.last)),
    ];
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  /** The list as the e2e tests read it, which can also type into it. */
  shown(query?: string) {
    if (query !== undefined) this.open?.type(query);
    return this.open?.rows().map(({ label, description, detail }) => ({ label, description, detail })) ?? null;
  }

  private find({ query, row, root }: Search): void {
    const { model } = this;
    const project = model.projectOr(root);
    if (!project) {
      void window.showInformationMessage(l10n.t("Open the folder of a Unity project, or any folder with shader files, to analyze its shaders."));
      return;
    }
    const projectRoot = project.root;
    const questions = new SymbolQuestions(this.client);
    const list = window.createQuickPick<Row>();
    const explorer: QuickInputButton = { iconPath: new ThemeIcon("list-tree"), tooltip: l10n.t("Show in the symbol explorer") };
    let wanted = row;
    const title = () => {
      const index = model.indexes.get(projectRoot);
      const parts = [model.projects!.length > 1 ? projectName(projectRoot) : "", index && index.state !== "ready" ? indexLabel(index) : ""].filter(Boolean);
      list.title = [l10n.t("Find Symbol"), ...parts].join(" · ");
    };
    const search = async () => {
      list.busy = true;
      const found = await questions.search({ projectRoot, query: list.value, places: [], kinds: [], byKind: false, limit: ROWS });
      if (found === undefined) return;
      list.busy = false;
      list.items = (found?.symbols ?? []).flatMap(({ name, kind, definitions }) => definitions.flatMap(({ uri, file, line, character, title: signature, about, comment }): Row[] => uri ? [{
        symbol: { name, kind }, uri, line, character, alwaysShow: true, buttons: [explorer], label: `$(${ICONS[kind]}) ${name}`,
        description: [kindText(kind), symbolPlace(place(file)), `${fileName(file)}:${line + 1}`].join(" · "), detail: [signature, (about ?? comment)?.replaceAll("\n", " ")].filter(Boolean).join(" — "),
      }] : []));
      const again = wanted && list.items.find((each) => same(each, wanted));
      if (again) list.activeItems = [again];
      wanted = null;
    };
    const keep = (chosen: Row | null) => { this.last = { query: list.value, row: chosen, root: projectRoot }; };
    let indexed = model.indexRuns;
    const subscriptions = [
      list.onDidChangeValue(() => void search()),
      model.onDidChange(() => {
        title();
        if (indexed === model.indexRuns) return;
        indexed = model.indexRuns;
        void search();
      }),
      list.onDidAccept(() => {
        const [chosen] = list.selectedItems;
        if (!chosen) return;
        keep(chosen);
        list.hide();
        void openFile(Uri.parse(chosen.uri), chosen.line, chosen.character, ViewColumn.Active);
      }),
      list.onDidTriggerItemButton(({ item }) => {
        keep(item);
        list.hide();
        void commands.executeCommand(SHOW_SYMBOL, { projectRoot, ...item.symbol, query: this.last.query } satisfies SymbolTarget);
      }),
      list.onDidHide(() => {
        if (list.value && this.last.query !== list.value) keep(list.activeItems[0] ?? null);
        this.open = undefined;
        subscriptions.forEach((subscription) => subscription.dispose());
        questions.dispose();
        list.dispose();
      }),
    ];
    this.open = { rows: () => list.items, type: (typed) => { list.value = typed; void search(); } };
    title();
    list.placeholder = l10n.t("Name or English description");
    list.value = query;
    list.show();
    void search();
  }
}

/** `Assets`, `Packages/<name>` or the editor's includes. */
const place = (file: string) => file.split("/").slice(0, file.startsWith("Packages/") ? 2 : 1).join("/");
