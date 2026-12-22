// The keyword groups of the pass at the cursor, by the file that declares
// them: a check box for a keyword of its own, one line with the value for a
// group of which one is on. Each shows what the project gives it, what is
// applied and which layer decided.
import { commands, l10n, type Disposable } from "vscode";
import type { KeywordGroupContext, KeywordSelection, KeywordValue, ShaderContext } from "@clerin/shader-language-server/protocol";
import { fileName, keywordSource, keywordText, keywordValueText } from "./labels";
import { NodeTree, type Node } from "./node-tree";
import { previewedShader, type Preview } from "./preview";
import type { ContextModel } from "./shader-context";

/** `group`: null for a previewed group the pass does not declare. */
export type KeywordTarget = { projectRoot: string; shader: string; options: string[]; group: KeywordGroupContext | null };
type KeywordNode = Node<KeywordTarget>;

const CHANGED_ONLY = "unityShader.changedOnly";

/** A group's keywords, without the option for none. */
export const keywordsOf = ({ options }: Pick<KeywordGroupContext, "options">) => options.filter((option) => option !== "_");
export const canBeOff = ({ options }: Pick<KeywordGroupContext, "options">) => options.includes("_");

/** What to send for a group to have the value: a pick, or none when that is its value without the preview. */
export function selectionChange({ projectRoot, shader, group, options }: KeywordTarget, value: string | null) {
  return group && group.base.value === value
    ? { kind: "revert" as const, projectRoot, shader, keywords: options }
    : { kind: "keywords" as const, projectRoot, shader, selections: [{ options, value } satisfies KeywordSelection] };
}

export class KeywordsView implements Disposable {
  private readonly tree: NodeTree<KeywordTarget>;
  private readonly model: ContextModel;
  private readonly subscriptions: Disposable[];
  private changedOnly = false;

  constructor(model: ContextModel, preview: Preview) {
    this.model = model;
    this.tree = new NodeTree<KeywordTarget>("unityShader.keywords", ({ value }, on) => {
      if (!value) return;
      void preview.change(selectionChange(value, on ? value.options[0] : null)).then((applied) => applied || this.tree.redraw(), () => this.tree.redraw());
    });
    this.subscriptions = [this.tree, model.onDidChange(() => this.refresh())];
  }

  shown() {
    return { nodes: this.tree.shown(), message: this.tree.view.message ?? "", description: this.tree.view.description ?? "" };
  }

  showChangedOnly(changedOnly: boolean): void {
    this.changedOnly = changedOnly;
    void commands.executeCommand("setContext", CHANGED_ONLY, changedOnly);
    this.refresh();
  }

  refresh(): void {
    const { last, state } = this.model;
    const context = last?.context;
    if (!context) {
      this.tree.show([]);
      this.tree.view.message = l10n.t("Open a shader file to see its keywords.");
      this.tree.view.description = undefined;
      return;
    }
    const live = state === "known" || state === "ask";
    const groups = this.changedOnly ? context.keywords.filter(({ previewed }) => previewed) : context.keywords;
    const files = [...new Set(groups.map(({ declared }) => declared.fileId))];
    const others = this.otherNodes(context, live);
    this.tree.show([
      ...files.map((fileId): KeywordNode => ({
        id: `file:${fileId}`, label: fileName(fileId), tooltip: fileId, icon: "file",
        children: groups.filter(({ declared }) => declared.fileId === fileId).map((group) => this.groupNode(context, group, live)),
      })),
      ...(others.length ? [{ id: "others", label: l10n.t("Not declared by this pass"), icon: "circle-slash", children: others,
        tooltip: l10n.t("These previewed keywords do nothing here. They apply in the passes that declare them.") }] : []),
    ]);
    const changed = context.keywords.filter(({ previewed }) => previewed).length + context.otherSelections.length;
    this.tree.view.description = changed ? l10n.t("Preview {0}", changed) : undefined;
    this.tree.view.message = !live ? l10n.t("Locked: these are the keywords of the last shader.")
      : !context.keywords.length ? l10n.t("This pass declares no keywords.")
        : this.changedOnly && !groups.length && !others.length ? l10n.t("No keyword is previewed.") : undefined;
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  private groupNode(context: ShaderContext, group: KeywordGroupContext, live: boolean): KeywordNode {
    const { material, project } = context;
    const { base, applied, previewed, declared } = group;
    const options = keywordsOf(group);
    const shader = previewedShader(context);
    const single = options.length === 1;
    // Without an off option one keyword is always on, and there is nothing to choose.
    const fixed = single && !canBeOff(group);
    const change = live && shader !== null && !fixed;
    const valueText = (value: KeywordValue) => keywordValueText(value, material, single);
    const label = single ? options[0] : applied.value ?? `${keywordText(null)}: ${options.join(" / ")}`;
    const id = `group:${declared.fileId}:${declared.line}:${options.join(" ")}`;
    return {
      id, label,
      description: single ? valueText(applied) : l10n.t("{0}, one of {1}", keywordSource(applied.source, material), options.length),
      tooltip: [
        `#pragma ${group.directive} ${group.options.join(" ")}`,
        `${declared.fileId}:${declared.line + 1}`,
        l10n.t("Without the preview: {0}", valueText(base)),
        previewed && l10n.t("Applied: {0}", valueText(applied)),
        applied.displaced.length > 0 && l10n.t("Also turned on but not used, since the group takes the first one: {0}", applied.displaced.join(", ")),
      ].filter(Boolean).join("\n"),
      ...(single ? {} : { icon: "list-selection" }),
      // On a line of its own, so that a narrow sidebar shows both values.
      ...(previewed ? { children: [{ id: `${id}:base`, label: valueText(base), description: l10n.t("Without the preview"), icon: "history" }] } : {}),
      ...(single && change ? { checked: applied.value !== null } : {}),
      ...(!single && change ? { command: "unityShader.pickKeyword" } : {}),
      ...(shader !== null ? { value: { projectRoot: project.root, shader, options, group } } : {}),
      context: ["keyword", previewed && change && "previewed", declared.uri && "declared"].filter(Boolean).join(" "),
    };
  }

  private otherNodes({ otherSelections, project, shader }: ShaderContext, live: boolean): KeywordNode[] {
    return otherSelections.map(({ options, value }): KeywordNode => ({
      id: `other:${options.join(" ")}`, label: options.length === 1 ? options[0] : value ?? `${keywordText(null)}: ${options.join(" / ")}`,
      description: `${l10n.t("Preview")}: ${keywordText(value)}`, icon: "eye",
      value: { projectRoot: project.root, shader: shader!, options, group: null }, ...(live ? { context: "keyword previewed" } : {}),
    }));
  }
}
