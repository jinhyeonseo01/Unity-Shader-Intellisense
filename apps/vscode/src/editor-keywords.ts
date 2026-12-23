// The keywords of a shader file inside the editor: hints at the end of a
// group's `#pragma` line and of a branch that is off, code actions, hovers and
// the passes' names above them, with their variant reports. They read the last view of the file and change
// only the preview, through the commands the sidebar uses.
import {
  CodeAction, CodeActionKind, CodeLens, env, EventEmitter, Hover, InlayHint, InlayHintLabelPart, l10n, languages, MarkdownString, Position, Range, workspace,
  type CancellationToken, type Command, type Disposable, type DocumentFilter, type TextDocument,
} from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  CONTEXT_REQUEST, keywordsOf, SKIPPED_BRANCH_REQUEST, SKIPPED_BRANCHES_REQUEST,
  type ConditionContext, type ContextParams, type ShaderPass, type DocumentKeywords, type FileViewParams, type PassSummary, type PreviewChange, type ShaderContext, type SkippedBranch, type SkippedBranchesParams, type SkippedBranchParams,
} from "@clerin/shader-language-server/protocol";
import { definesChange, definesText, offeredValues, passChange, passText, unsetText, valueText, type ConditionTarget } from "./conditions";
import type { FileViews } from "./file-views";
import { keywordState } from "./keyword-names";
import { canBeOff, changeable, valueChange, type KeywordTarget } from "./keyword-target";
import { keywordText, keywordValueText } from "./labels";
import { SHOW_VARIANT_REPORT } from "./variant-report";

const CHANGE_PREVIEW = "unityShader.changePreview";
const PICK_KEYWORD = "unityShader.pickKeyword";
const PICK_CONDITION = "unityShader.pickCondition";
// More would hide what the hover is about. The list has all of them.
const MAX_HOVER_PASSES = 3;
const ACTION_KIND = CodeActionKind.Empty.append("unityShader.preview");

type Choice = { title: string; change: PreviewChange };
type NameRange = DocumentKeywords["names"][number]["range"];

export class EditorKeywords implements Disposable {
  private readonly client: LanguageClient;
  private readonly views: FileViews;
  private readonly hintsChanged = new EventEmitter<void>();
  private readonly lensesChanged = new EventEmitter<void>();
  private readonly subscriptions: Disposable[];

  constructor(client: LanguageClient, views: FileViews, selector: DocumentFilter[]) {
    this.client = client;
    this.views = views;
    this.subscriptions = [
      this.hintsChanged,
      this.lensesChanged,
      views.onDidChange(() => {
        this.hintsChanged.fire();
        this.lensesChanged.fire();
      }),
      workspace.onDidChangeConfiguration((event) => event.affectsConfiguration("unityShader.inlayHints") && this.hintsChanged.fire()),
      languages.registerInlayHintsProvider(selector, {
        onDidChangeInlayHints: this.hintsChanged.event,
        provideInlayHints: (document, range, token) => this.hints(document, range, token),
      }),
      languages.registerCodeActionsProvider(selector, { provideCodeActions: (document, range, _context, token) => this.actions(document, range.start, token) },
        { providedCodeActionKinds: [ACTION_KIND] }),
      languages.registerHoverProvider(selector, { provideHover: (document, position, token) => this.hover(document, position, token) }),
      languages.registerCodeLensProvider(selector, {
        onDidChangeCodeLenses: this.lensesChanged.event,
        provideCodeLenses: async (document, token) => (await this.views.wait(document, token))?.passes
          .flatMap(({ line, label, variants }) => {
            const at = new Range(line, 0, line, 0);
            const report = { ...reportLens(variants), command: SHOW_VARIANT_REPORT, arguments: [document.uri.toString(), { line }] };
            return [new CodeLens(at, { title: label, command: "" }), new CodeLens(at, report)];
          }),
      }),
    ];
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
  }

  private async hints(document: TextDocument, range: Range, token: CancellationToken): Promise<InlayHint[] | undefined> {
    const settings = workspace.getConfiguration("unityShader.inlayHints", document);
    const view = await this.views.wait(document, token);
    if (!view?.keywords) return [];
    const { keywords } = view;
    const hint = (line: number, text: string, tooltip: string, command?: Command) => {
      const part = new InlayHintLabelPart(`◂ ${text}`);
      part.tooltip = tooltip;
      part.command = command;
      const shown = new InlayHint(document.lineAt(line).range.end, [part]);
      shown.paddingLeft = true;
      return shown;
    };
    const values = !settings.get<boolean>("keywords", true) ? [] : keywords.pragmas.flatMap((at) => {
      const group = keywords.groups[at];
      const { applied, base, declared: { line } } = group;
      if (line < range.start.line || line > range.end.line) return [];
      const single = keywordsOf(group).length === 1;
      const value = single && applied.value !== null ? l10n.t("On") : keywordText(applied.value);
      const target = targetOf(document, view, at);
      return [hint(line, applied.value === base.value ? value : `${value} · ${l10n.t("Preview")}`,
        [keywordValueText(applied, keywords.material, single), group.previewed && l10n.t("Without the preview: {0}", keywordValueText(base, keywords.material, single))]
          .filter(Boolean).join("\n"),
        target && changeable(group) ? { title: l10n.t("Choose…"), command: PICK_KEYWORD, arguments: [target] } : undefined)];
    });
    const branches = settings.get<string>("inactiveBranches", "project");
    const wanted = branches === "all" || (branches === "project" && !keywords.readOnly);
    const skipped = !wanted || !view.inactiveLines.length ? [] : await this.ask<SkippedBranch[], SkippedBranchesParams>(SKIPPED_BRANCHES_REQUEST,
      { uri: view.uri, first: range.start.line, last: range.end.line }, token);
    // Nothing for a text that changed: VS Code asks again and keeps the hints until then.
    if (!skipped || token.isCancellationRequested || document.version !== view.version) return undefined;
    return [...values, ...skipped.flatMap(({ change, ...branch }) => change
      ? [hint(branch.line, turnsOn(branch), l10n.t("Turn on this section in the preview"),
        { title: l10n.t("Turn on in the preview"), command: CHANGE_PREVIEW, arguments: changeArguments(change, view) })] : [])];
  }

  private async actions(document: TextDocument, at: Position, token: CancellationToken): Promise<CodeAction[]> {
    const view = this.views.of(document);
    if (!view?.keywords) return [];
    const name = nameAt(view.keywords, at);
    const target = name && targetOf(document, view, name.group);
    const tested = conditionAt(view.keywords, at);
    const skipped = await this.skippedAt(view, at.line, token);
    const choices: Choice[] = [
      ...(target ? valueChoices(target, name.name) : []),
      ...(tested ? conditionChoices(conditionTarget(document, view, tested)) : []),
      ...(skipped?.change ? [{ title: l10n.t("Preview: turn on this section ({0})", turnsOn(skipped)), change: skipped.change }] : []),
    ];
    return choices.map(({ title, change }) => {
      const action = new CodeAction(title, ACTION_KIND);
      action.command = { title, command: CHANGE_PREVIEW, arguments: changeArguments(change, view) };
      return action;
    });
  }

  private async hover(document: TextDocument, at: Position, token: CancellationToken): Promise<Hover | undefined> {
    const view = await this.views.wait(document, token);
    if (!view?.keywords) return undefined;
    const { keywords } = view;
    const text = new MarkdownString();
    text.isTrusted = { enabledCommands: [CHANGE_PREVIEW, PICK_KEYWORD, PICK_CONDITION] };
    // VS Code decodes the arguments of a clicked link twice, which would leave
    // another URI of a document than the one the server knows it by.
    const link = (title: string, command: string, args: unknown[]) =>
      `[${title}](command:${command}?${encodeURIComponent(encodeURIComponent(JSON.stringify(args)))})`;
    const name = nameAt(keywords, at);
    if (name) {
      const group = keywords.groups[name.group];
      const { applied, base, previewed } = group;
      const target = targetOf(document, view, name.group);
      const single = keywordsOf(group).length === 1;
      const own = target && valueChoices(target, name.name).find(({ value }) => value === (applied.value === name.name ? null : name.name));
      text.appendMarkdown([
        `\`${name.name}\` · ${stateText(group, name.name)}`,
        [keywordValueText(applied, keywords.material, single), previewed && l10n.t("Without the preview: {0}", keywordValueText(base, keywords.material, single))]
          .filter((part) => part !== false).map(escaped).join(" · "),
        // The server's own hover says where the group is declared, but not what else is in it.
        !single && `\`#pragma ${group.directive} ${group.options.join(" ")}\``,
        [own && link(applied.value === name.name ? l10n.t("Turn off in the preview") : l10n.t("Turn on in the preview"), CHANGE_PREVIEW, changeArguments(own.change, view)),
          target && !single && link(l10n.t("Choose…"), PICK_KEYWORD, [target])].filter(Boolean).join(" · "),
      ].filter(Boolean).join("\n\n"));
    }
    const tested = conditionAt(keywords, at);
    if (tested) {
      const { name: called, given } = tested;
      const passes = given === null ? await this.definingPasses(view, at.line, called, token) : [];
      const target = conditionTarget(document, view, tested, passes);
      text.appendMarkdown([
        `\`${called}\` · ${given === null ? escaped(unsetText(tested)) : l10n.t("{0} in the preview of this file", `\`${valueText(given)}\``)}`,
        // Such a pass is what Unity compiles; a value only imitates it.
        passes.slice(0, MAX_HOVER_PASSES).map((pass) => link(l10n.t("Show the file in {0}", escaped(passText(pass, target.file))), CHANGE_PREVIEW,
          changeArguments(passChange(target.projectRoot, target.file, pass), view))).join(" · "),
        [...conditionChoices(target).map(({ label, change }) => link(escaped(label), CHANGE_PREVIEW, changeArguments(change, view))),
          link(l10n.t("Choose…"), PICK_CONDITION, [target])].join(" · "),
      ].filter(Boolean).join("\n\n"));
    }
    if (isSkipped(view, at.line)) {
      const skipped = await this.skippedAt(view, at.line, token);
      if (skipped) {
        if (text.value) text.appendMarkdown("\n\n---\n\n");
        text.appendMarkdown(`${l10n.t("This line is skipped. It is compiled when these hold:")}\n`);
        text.appendCodeblock(skipped.condition, "hlsl");
        text.appendMarkdown(skipped.change
          ? `${link(l10n.t("Turn on in the preview"), CHANGE_PREVIEW, changeArguments(skipped.change, view))} (\`${turnsOn(skipped)}\`)`
          : l10n.t("No keywords this pass declares were found to turn it on. It may depend on the platform, on a keyword being off or on the file's own defines."));
      }
    } else if (!name && !tested) {
      // The directive of a skipped branch. A name it tests has links of its own.
      const skipped = await this.skippedAt(view, at.line, token);
      if (skipped?.change) {
        text.appendMarkdown(`${link(l10n.t("Turn on this section in the preview"), CHANGE_PREVIEW, changeArguments(skipped.change, view))} (\`${turnsOn(skipped)}\`)`);
      }
    }
    return text.value && !token.isCancellationRequested ? new Hover(text, document.getWordRangeAtPosition(at)) : undefined;
  }

  /** What turns the line on, if it is skipped or starts a branch that is. */
  private async skippedAt(view: FileViewParams, line: number, token: CancellationToken): Promise<SkippedBranch | null> {
    if (!isSkipped(view, line) && !view.inactiveLines.some(([first]) => first === line + 1)) return null;
    return await this.ask<SkippedBranch | null, SkippedBranchParams>(SKIPPED_BRANCH_REQUEST, { uri: view.uri, line }, token) ?? null;
  }

  /** The other passes with the file that define the name. */
  private async definingPasses({ uri }: FileViewParams, line: number, name: string, token: CancellationToken): Promise<ShaderPass[]> {
    const context = await this.ask<ShaderContext | null, ContextParams>(CONTEXT_REQUEST, { uri, line }, token);
    return context?.conditions.find((condition) => condition.name === name)?.passes ?? [];
  }

  /** Undefined when the server gave up: the text or the context changed, or it stopped. */
  private ask<Answer, Params>(request: string, params: Params, token: CancellationToken): Promise<Answer | undefined> {
    return this.client.sendRequest<Answer>(request, params, token).catch(() => undefined);
  }
}

/** The link to the report, with how many variants the pragmas allow over all stages. */
function reportLens(variants: PassSummary["variants"]): { title: string; tooltip?: string } {
  if (!variants) return { title: l10n.t("Variant report") };
  const total = variants.stages.reduce((sum, { count }) => sum + BigInt(count), 0n);
  const shown = total.toLocaleString(env.language, total < 1_000_000n ? {} : { notation: "compact", maximumFractionDigits: 1 });
  return {
    title: variants.partial ? l10n.t("Variant report (at least {0} variants)", shown) : l10n.t("Variant report (up to {0} variants)", shown),
    tooltip: [l10n.t("Allowed by the pragmas"), ...variants.stages.map(({ stage, count }) => `${stage}: ${BigInt(count).toLocaleString(env.language)}`)].join("\n"),
  };
}

const isSkipped = ({ inactiveLines }: FileViewParams, line: number) => inactiveLines.some(([first, last]) => line >= first && line <= last);
/** What the change of a skipped branch sets, short. */
const turnsOn = ({ keywords, defines }: Pick<SkippedBranch, "keywords" | "defines">) => keywords?.map((keyword) => `+${keyword}`).join(" ") ?? definesText(defines ?? {});
const escaped = (text: string) => text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&");
const changeArguments = (change: PreviewChange, { uri, version }: FileViewParams) => [change, { uri, version }];
const holds = ({ start, end }: NameRange, at: Position) => start.line === at.line && start.character <= at.character && at.character <= end.character;
const nameAt = ({ names }: DocumentKeywords, at: Position) => names.find(({ range }) => holds(range, at));
/** The name of a condition there that can have a value. */
const conditionAt = ({ conditions }: DocumentKeywords, at: Position) => conditions.find(({ defined, ranges }) => !defined && ranges.some((range) => holds(range, at)));

const conditionTarget = (document: TextDocument, { keywords, version }: FileViewParams, condition: ConditionContext, passes: ShaderPass[] = []): ConditionTarget =>
  ({ projectRoot: keywords!.projectRoot, file: keywords!.file, condition, passes, document: { uri: document.uri.toString(), version } });

/** The other values a name of a condition can have, as changes. */
function conditionChoices(target: ConditionTarget): (Choice & { label: string })[] {
  const { condition } = target;
  return [null, ...offeredValues(condition)].filter((value) => value !== condition.given).map((value) => {
    const label = value === null ? unsetText(condition) : `${condition.name} = ${value}`;
    return { label, title: l10n.t("Preview: {0}", value === null ? `${condition.name}: ${label}` : label), change: definesChange(target, value) };
  });
}

/** A group as what the commands change; null where nothing can be previewed. */
function targetOf(document: TextDocument, { keywords, version }: FileViewParams, at: number): KeywordTarget | null {
  if (!keywords?.shader) return null;
  const { projectRoot, shader, material, groups } = keywords;
  return { projectRoot, shader, material, options: keywordsOf(groups[at]), group: groups[at], document: { uri: document.uri.toString(), version } };
}

/** The other values the group can have, as changes; that of the asked keyword first. */
function valueChoices(target: KeywordTarget, name: string): (Choice & { value: string | null })[] {
  const { material, group, options } = target;
  if (!changeable(group)) return [];
  const { applied, base, previewed } = group;
  const values = [name, ...options.filter((option) => option !== name), ...(canBeOff(group) ? [null] : [])].filter((value) => value !== applied.value);
  return values.map((value) => ({
    value,
    title: previewed && value === base.value ? l10n.t("Preview: go back to {0}", keywordValueText(base, material, options.length === 1))
      : value === null ? l10n.t("Preview: turn off {0}", applied.value ?? name)
        : applied.displaced.includes(value) ? l10n.t("Preview: turn on {0} and turn off {1}, which conflicts with it", value, applied.value ?? "")
          : l10n.t("Preview: turn on {0}", value),
    change: valueChange(target, value),
  }));
}

function stateText(group: DocumentKeywords["groups"][number], name: string): string {
  switch (keywordState(group, name)) {
    case "preview": return l10n.t("on in the preview");
    case "on": return l10n.t("on");
    case "default": return l10n.t("on by default, since the group has no option for none");
    case "displaced": return l10n.t("turned on but not used, since {0} comes first in its group", `\`${group.applied.value}\``);
    case "off": return l10n.t("off");
  }
}
