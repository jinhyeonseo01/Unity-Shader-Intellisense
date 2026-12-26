// The tab with what the last check of a shader file under other keywords
// found: the variants its pragmas allow, those its materials use and the
// combinations that were analyzed, with the problems of each. A tab keeps the
// result it was opened with, and says when that is not the last one any more.
import { CodeAction, CodeActionKind, commands, env, l10n, languages, Range, Uri, ViewColumn, window, workspace, type Diagnostic, type Disposable, type DocumentFilter, type WebviewPanel } from "vscode";
import type { LanguageClient } from "vscode-languageclient/node";
import {
  CHECK_VARIANTS_NOTIFICATION, VARIANT_REPORT_REQUEST,
  type CompileVariantParams, type VariantCheck, type VariantCombination, type VariantDiagnosticData, type VariantLimit, type VariantPass, type VariantProblem, type VariantReport, type VariantReportParams,
} from "@clerin/shader-language-server/protocol";
import { button, link } from "./controls";
import type { ContextModel } from "./shader-context";
import { compileInUnity } from "./unity-requests";
import { fileName, projectName } from "./labels";
import { escapeHtml as h, Page, type PageMessage } from "./page";

export const SHOW_VARIANT_REPORT = "unityShader.showVariantReport";
/** What to select: the pass whose first line is `line`, or a combination. */
export type VariantTarget = { line: number } | Omit<VariantDiagnosticData, "variantOf">;

export const variantLimit = (limit: VariantLimit): string => {
  switch (limit) {
    case "time": return l10n.t("stopped at the time limit");
    case "analyses": return l10n.t("stopped at the analysis limit");
    case "memory": return l10n.t("stopped at the memory limit");
  }
};

const STYLE = `
h1 { margin: 12px 0 2px; font-size: 1.3em; font-weight: 600; }
h2 { margin: 16px 0 6px; font-size: 1em; font-weight: 600; }
.notice { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 8px 0; padding: 6px 10px; color: var(--vscode-foreground); border-left: 3px solid var(--vscode-editorWarning-foreground); background: var(--vscode-textBlockQuote-background); }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 10px 0; }
.tools button, .detail button, .notice button { padding: 3px 10px; }
table { border-collapse: collapse; }
th, td { padding: 3px 18px 3px 0; text-align: left; font-weight: 400; vertical-align: top; }
thead th { color: var(--vscode-descriptionForeground); }
td.number { font-variant-numeric: tabular-nums; }
summary { cursor: pointer; margin: 8px 0; }
code { font-family: var(--vscode-editor-font-family); overflow-wrap: anywhere; }
.split { display: grid; grid-template-columns: minmax(200px, 2fr) minmax(240px, 3fr); gap: 16px; border-top: 1px solid var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent)); }
.list, .detail { max-height: 65vh; overflow-y: auto; padding: 8px 2px; }
button, select { font: inherit; }
.list code, h2 code { padding: 0; color: inherit; background: none; }
.list button { display: block; width: 100%; padding: 4px 8px; text-align: left; color: inherit; background: none; border: 1px solid transparent; }
.list button:hover { background: var(--vscode-list-hoverBackground); }
.list button[aria-current] { color: var(--vscode-list-activeSelectionForeground); background: var(--vscode-list-activeSelectionBackground); border-color: var(--vscode-contrastActiveBorder, transparent); }
.list small { display: block; margin-top: 2px; font-size: 0.9em; opacity: 0.8; }
.error { color: var(--vscode-editorError-foreground); }
.warning { color: var(--vscode-editorWarning-foreground); }
.ok { color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
[aria-current] .error, [aria-current] .warning { color: inherit; }
.link { padding: 0 !important; color: var(--vscode-textLink-foreground); background: none; border: 0; text-align: left; overflow-wrap: anywhere; }
.link:hover { background: none; text-decoration: underline; }
.said code { margin-right: 6px; }
.problem { margin: 10px 0; }
.problem p { margin: 2px 0 4px; color: inherit; overflow-wrap: anywhere; }
.numbers { margin: 4px 0; }
.numbers td { font-family: var(--vscode-editor-font-family); }
.back { display: none; }
@media (max-width: 620px) {
  .split { display: block; }
  .list, .detail { max-height: none; }
  .split:not(.chosen) .detail, .split.chosen .list { display: none; }
  .back { display: inline-block; }
}
`;

type Tab = {
  uri: string;
  panel: WebviewPanel;
  page: Page;
  report: VariantReport | null;
  /** Its result is not that of the file as it is now. */
  old: boolean;
  /** Takes the next result, since there is none or the user asked for one. */
  follow: boolean;
  target: VariantTarget | null;
  pass: number;
  combination: string | null;
  problemsOnly: boolean;
  /** Unity is asked to compile a combination. */
  compiling: boolean;
  /** In a narrow tab the chosen combination takes the place of the list. */
  detail: boolean;
  /** The control that gets the focus when it is drawn. */
  focus: "back" | "row" | null;
  html: string;
};

export class VariantReports implements Disposable {
  private readonly client: LanguageClient;
  private readonly model: Pick<ContextModel, "variantChecks" | "connections">;
  private readonly icon: Uri;
  private readonly tabs = new Map<string, Tab>();
  private readonly subscriptions: Disposable[];

  constructor(client: LanguageClient, model: VariantReports["model"], selector: DocumentFilter[], icon: Uri) {
    this.client = client;
    this.model = model;
    this.icon = icon;
    this.subscriptions = [
      commands.registerCommand(SHOW_VARIANT_REPORT, (uri?: string, target?: VariantTarget) => {
        const file = uri ?? window.activeTextEditor?.document.uri.toString();
        // Only a pass, or the command on its own, asks for a check: the places that sum one up show what there is.
        return file ? this.open(file, target ?? null, uri === undefined || (target !== undefined && "line" in target)) : undefined;
      }),
      languages.registerCodeActionsProvider(selector, { provideCodeActions: (_document, _range, { diagnostics }) => diagnostics.flatMap(reportAction) },
        { providedCodeActionKinds: [CodeActionKind.QuickFix] }),
    ];
  }

  /** The state of a check changed. */
  checked({ uri, report }: VariantCheck): void {
    const tab = this.tabs.get(uri);
    if (!tab) return;
    if (report !== null && (tab.follow || tab.report?.id === report)) void this.load(tab);
    else if (tab.report && report !== tab.report.id) tab.old = true;
    this.draw(tab);
  }

  /** What Unity can be asked changed. */
  redraw(): void {
    for (const tab of this.tabs.values()) this.draw(tab);
  }

  /** The server stopped, and its results with it. */
  clear(): void {
    for (const tab of this.tabs.values()) {
      tab.old = tab.report !== null;
      this.draw(tab);
    }
  }

  /** `message`: what the page of the first tab sends before. */
  shown(message?: PageMessage) {
    const [first] = this.tabs.values();
    if (message && first) this.received(first, message);
    return [...this.tabs.values()].map(({ uri, panel, html, report, old, combination }) => ({ uri, title: panel.title, active: panel.active, html, report, old, combination }));
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
    for (const { panel } of this.tabs.values()) panel.dispose();
  }

  private async open(uri: string, target: VariantTarget | null, check: boolean): Promise<void> {
    const known = this.tabs.get(uri);
    known?.panel.reveal();
    const tab = known ?? this.create(uri);
    if (target) tab.target = target;
    const found = await this.load(tab);
    if (check && !found && !tab.report) await this.check(tab);
  }

  private create(uri: string): Tab {
    const panel = window.createWebviewPanel("unityShader.variantReport", l10n.t("Variants: {0}", fileName(Uri.parse(uri).path)), ViewColumn.Active);
    panel.iconPath = this.icon;
    const page = new Page(panel.webview, STYLE, (message) => this.received(tab, message));
    const tab: Tab = { uri, panel, page, report: null, old: false, follow: true, target: null, pass: 0, combination: null, problemsOnly: false, compiling: false, detail: false, focus: null, html: "" };
    this.tabs.set(uri, tab);
    panel.onDidDispose(() => this.tabs.delete(uri));
    panel.onDidChangeViewState(() => !panel.visible && page.hidden());
    this.draw(tab);
    return tab;
  }

  /** Shows the last result of the file, if there is one. The one shown stays otherwise. */
  private async load(tab: Tab): Promise<boolean> {
    const report = await this.client.sendRequest<VariantReport | null>(VARIANT_REPORT_REQUEST, { uri: tab.uri } satisfies VariantReportParams).catch(() => null);
    if (this.tabs.get(tab.uri) !== tab) return false;
    if (report) {
      const before = tab.report?.passes[tab.pass];
      tab.report = report;
      tab.old = false;
      tab.follow = !report.done;
      tab.pass = Math.max(0, report.passes.findIndex((pass) => before ? pass.shader === before.shader && pass.pass === before.pass : pass.combinations.length));
    }
    if (tab.report && tab.target) this.choose(tab, tab.target);
    this.draw(tab);
    return report !== null;
  }

  private choose(tab: Tab, target: VariantTarget): void {
    const at = tab.report!.passes.findIndex(({ shader, pass, line }) =>
      "line" in target ? line === target.line && shader === tab.report!.fileId : shader === target.shader && pass === target.pass);
    if (at < 0) return;
    if (at !== tab.pass) tab.combination = null;
    tab.pass = at;
    tab.target = null;
    if ("line" in target) return;
    const key = keyOf(target);
    // The combination can be one that was only in an earlier result.
    if (!tab.report!.passes[at].combinations.some((item) => keyOf(item) === key)) return;
    tab.combination = key;
    tab.detail = true;
    tab.focus = "row";
  }

  private async check(tab: Tab): Promise<void> {
    tab.follow = true;
    // The server checks only a document that is open.
    const document = await Promise.resolve(workspace.openTextDocument(Uri.parse(tab.uri))).catch(() => null);
    if (!document) void window.showWarningMessage(l10n.t("The file is not there any more."));
    else await this.client.sendNotification(CHECK_VARIANTS_NOTIFICATION, { uri: tab.uri } satisfies VariantReportParams);
  }

  private async compile(tab: Tab, params: CompileVariantParams): Promise<void> {
    tab.compiling = true;
    this.draw(tab);
    try {
      await compileInUnity(this.client, params);
    } finally {
      tab.compiling = false;
      if (this.tabs.get(tab.uri) === tab) this.draw(tab);
    }
  }

  private received(tab: Tab, message: PageMessage): void {
    if (message.type === "set") {
      if (message.key === "pass") {
        tab.pass = Number(message.value);
        tab.combination = null;
        tab.detail = false;
      } else if (message.key === "problemsOnly") tab.problemsOnly = message.value === true;
      return this.draw(tab);
    }
    const { action, key } = message;
    const { report } = tab;
    const pass = report?.passes[tab.pass];
    switch (action) {
      case "check": return void this.check(tab);
      case "latest": return void this.load(tab);
      case "select":
        tab.combination = key;
        tab.detail = true;
        break;
      case "combination":
        tab.combination = key;
        tab.problemsOnly = false;
        tab.detail = true;
        tab.focus = "row";
        break;
      case "back":
        tab.detail = false;
        tab.focus = "row";
        break;
      case "compile": {
        const combination = pass?.combinations.findIndex((item) => keyOf(item) === key) ?? -1;
        return report && combination >= 0 ? void this.compile(tab, { uri: tab.uri, report: report.id, pass: tab.pass, combination }) : undefined;
      }
      case "openCompiled": {
        const [stage, at] = key.split(".").map(Number);
        const said = pass?.combinations.find((item) => keyOf(item) === tab.combination)?.compiled?.[stage]?.messages[at];
        return void openAt(said?.uri, said?.line ?? 0, 0, false);
      }
      case "openPass": return void openAt(pass?.uri, pass?.line ?? 0, 0, false);
      case "openGroup": return void openAt(pass?.groups[Number(key)]?.uri, pass?.groups[Number(key)]?.line ?? 0, 0, false);
      case "openProblem":
      case "openBeside": {
        const problem = report?.problems[Number(key)];
        return void openAt(problem?.uri, problem?.line ?? 0, problem?.character ?? 0, action === "openBeside");
      }
      case "openUnity": {
        const said = pass?.unity[Number(key)];
        return void openAt(said?.uri, said?.line ?? 0, said?.character ?? 0, false);
      }
      case "openMaterial": return void openAt(report ? Uri.joinPath(Uri.file(report.projectRoot), key).toString() : null, 0, 0, false);
    }
    this.draw(tab);
  }

  private draw(tab: Tab): void {
    tab.html = this.html(tab);
    tab.page.draw(tab.html);
    // It is for one drawing: the next one keeps the focus where the user put it.
    tab.focus = null;
  }

  private html(tab: Tab): string {
    const { report, uri } = tab;
    const check = this.model.variantChecks.get(uri);
    const title = `<h1>${h(l10n.t("Variants of {0}", fileName(report?.fileId ?? Uri.parse(uri).path)))}</h1>`;
    if (!report) return `${title}${waiting(check)}`;
    const { projectRoot, platform, checkedAt, done, count } = report;
    const time = new Date(checkedAt).toLocaleTimeString(env.language);
    const pass = report.passes[tab.pass] as VariantPass | undefined;
    return [
      title,
      `<p>${[projectName(projectRoot), l10n.t("Platform: {0}", platform), l10n.t("Checked at {0}", time), !done && !tab.old && l10n.t("still checking")]
        .filter((part) => part !== false).map(h).join(" · ")}</p>`,
      tab.old ? `<div class="notice" role="status">${h(l10n.t("This is an earlier result. The file, or what it is analyzed under, has changed since."))} ${check && check.report !== null
        ? button("latest", l10n.t("Show the latest result")) : busy(check) ? h(l10n.t("It is being checked again.")) : button("check", l10n.t("Check again"))}</div>` : "",
      count.limit ? `<div class="notice" role="status">${h(l10n.t("{0} of {1} checked", count.checked, count.total))}, ${h(variantLimit(count.limit))} ${
        tab.old ? "" : button("check", l10n.t("Check the rest"))}</div>` : "",
      `<div class="tools">${report.passes.length > 1 ? `<label>${h(l10n.t("Pass"))} <select data-key="pass">${report.passes.map((item, at) =>
        `<option value="${at}"${at === tab.pass ? " selected" : ""}>${h(passName(item, report))}</option>`).join("")}</select></label>` : pass ? `<span>${h(passName(pass, report))}</span>` : ""}
<label><input type="checkbox" data-key="problemsOnly"${tab.problemsOnly ? " checked" : ""}>${h(l10n.t("Only combinations with problems"))}</label>
${pass?.uri ? button("openPass", l10n.t("Open the pass")) : ""}</div>`,
      !pass ? `<p>${h(l10n.t("The file has no pass to check."))}</p>` : !pass.combinations.length ? `<p>${h(l10n.t("The check stopped before this pass."))}</p>`
        : `${numbers(pass, report)}${groups(pass)}${ofBuild(pass, report)}${ofUnity(pass)}${this.combinations(tab, pass, report)}`,
    ].join("\n");
  }

  /** The button that has Unity compile the combination, or why there is none. */
  private compileControl(tab: Tab, item: VariantCombination, { projectRoot, done }: VariantReport): string {
    switch (this.model.connections.get(projectRoot) ?? "absent") {
      case "connected": return button("compile", tab.compiling ? l10n.t("Unity is compiling…") : l10n.t("Compile in Unity"), { key: keyOf(item), disabled: tab.compiling || tab.old || !done });
      case "closed": return `<p>${h(l10n.t("Not connected to Unity"))}</p>`;
      case "update": return `<p>${h(l10n.t("The package in Unity has another version than this extension"))}</p>`;
      default: return "";
    }
  }

  private combinations(tab: Tab, pass: VariantPass, report: VariantReport): string {
    const { problems } = report;
    const listed = pass.combinations.filter((item) => !tab.problemsOnly || item.problems.length);
    const chosen = listed.find((item) => keyOf(item) === tab.combination) ?? null;
    const shown = pass.combinations.find(({ source }) => source === "shown");
    const focus = (at: "row" | "back") => tab.focus === at ? " data-focus" : "";
    const rows = listed.map((item) => {
      const worst = item.problems.map((at) => problems[at].severity).sort((a, b) => SEVERITIES.indexOf(a) - SEVERITIES.indexOf(b)).at(0);
      const found = !item.problems.length ? "" : ` · <span class="${worst}">${h(l10n.t("Problems: {0}", item.problems.length))}</span>`;
      return `<button data-action="select" data-key="${h(keyOf(item))}"${item === chosen ? ` aria-current="true"${focus("row")}` : ""}><code>${h(changesText(item, shown))}</code><small>${h(sourceText(item))}${found}</small></button>`;
    });
    return `<h2>${h(l10n.t("Checked combinations"))}</h2><div class="split${chosen && tab.detail ? " chosen" : ""}">
<div class="list" data-list data-scroll="list">${rows.join("") || `<p>${h(l10n.t("No combination with problems"))}</p>`}</div>
<div class="detail" data-scroll="detail">${chosen ? `<button class="back" data-action="back" data-key="back"${focus("back")}>${h(l10n.t("Back to the list"))}</button>${detail(chosen, problems)}${pass.compilable ? ofCompiler(chosen, this.compileControl(tab, chosen, report)) : ""}`
        : `<p>${h(l10n.t("Choose a combination to see its materials and problems."))}</p>`}</div></div>`;
  }
}

const severityText = ({ severity }: Pick<VariantProblem, "severity">) =>
  severity === "error" ? l10n.t("Error") : severity === "warning" ? l10n.t("Warning") : l10n.t("Note");
const SEVERITIES: VariantProblem["severity"][] = ["error", "warning", "info"];
const keyOf = ({ keywords }: Pick<VariantCombination, "keywords">) => keywords.join(" ");
const keywordsText = ({ keywords }: VariantCombination) => keywords.join(" ") || l10n.t("No keywords");
/** What tells the combination from the one shown in the editor. */
function changesText(item: VariantCombination, shown: VariantCombination | undefined): string {
  if (!shown || item === shown) return keywordsText(item);
  return [...item.keywords.filter((keyword) => !shown.keywords.includes(keyword)).map((keyword) => `+${keyword}`),
    ...shown.keywords.filter((keyword) => !item.keywords.includes(keyword)).map((keyword) => `−${keyword}`)].join(" ");
}
const passName = ({ shader, pass }: VariantPass, { fileId }: VariantReport) => [shader === fileId ? null : fileName(shader), pass].filter(Boolean).join(" › ") || fileName(shader);
const busy = (check: VariantCheck | undefined) => check?.state === "index" || check?.state === "checking";

function waiting(check: VariantCheck | undefined): string {
  switch (check?.state) {
    case "index": return `<p role="status">${h(l10n.t("Waiting for the index to check keyword combinations"))}</p>`;
    case "checking": return `<p role="status">${h(l10n.t("Checking keyword combinations"))}</p>`;
    case "noIndex": return `<p>${h(l10n.t("No shader index to check keyword combinations with"))}</p>`;
    default: return `<p>${h(l10n.t("Keyword combinations not checked"))}</p>${button("check", l10n.t("Check now"))}`;
  }
}

/** A number of any size; from a quadrillion on only how large it is. */
function numberText(digits: string): string {
  if (digits.length <= 15) return Number(digits).toLocaleString(env.language);
  return `≈ ${Number(`${digits[0]}.${digits.slice(1, 3)}`).toLocaleString(env.language)} × 10<sup>${digits.length - 1}</sup>`;
}

function numbers(pass: VariantPass, { count: { materials } }: VariantReport): string {
  const { stages, uncounted, observed, combinations, skipped } = pass;
  const partial = uncounted.length > 0;
  const number = (digits: string, atLeast: boolean) => `<td class="number" title="${digits}">${atLeast ? `${h(l10n.t("at least"))} ` : ""}${numberText(digits)}</td>`;
  const unknown = materials.unknown > 0 || !materials.complete;
  const row = (name: string, value: number, note = "") => `<tr><th scope="row">${h(name)}</th><td class="number">${value.toLocaleString(env.language)}</td><td>${h(note)}</td></tr>`;
  const notes = [
    l10n.t("The build estimate counts the shader_feature combinations of the materials, and that of no keywords. Variants that Unity, URP or the project's scripts strip are still in it."),
    partial && l10n.t("Not counted, as Unity decides their variants: {0}", uncounted.map((name) => `#pragma ${name}`).join(", ")),
    unknown && l10n.t("Some materials or their keywords are not known, so there can be more."),
  ];
  return `<h2>${h(l10n.t("Variants"))}</h2>${stages.length ? `<table><thead><tr><th scope="col">${h(l10n.t("Stage"))}</th><th scope="col">${h(l10n.t("Allowed by the pragmas"))}</th><th scope="col">${h(l10n.t("Build estimate"))}</th></tr></thead>
<tbody>${stages.map(({ stage, declared, estimate }) => `<tr><th scope="row">${h(stage)}</th>${number(declared, partial)}${number(estimate, partial || unknown)}</tr>`).join("")}</tbody></table>` : ""}
${notes.filter((note) => note !== false).map((note) => `<p>${h(note)}</p>`).join("")}
<table><tbody>${[
    row(l10n.t("Combinations of the materials"), observed, l10n.t("Materials: {0}", materials.known) + (materials.unknown ? `, ${l10n.t("with unknown keywords: {0}", materials.unknown)}` : "")),
    row(l10n.t("Checked combinations"), combinations.length),
    row(l10n.t("Left out by the limit"), skipped),
  ].join("")}</tbody></table>`;
}

function groups({ groups: declared }: VariantPass): string {
  if (!declared.length) return "";
  return `<details data-key="groups"><summary>${h(l10n.t("Keyword groups: {0}", declared.length))}</summary><table><tbody>${declared.map(({ directive, options, fileId, uri, line }, at) =>
    `<tr><td><code>#pragma ${h(directive)} ${h(options.join(" "))}</code></td><td>${uri ? link("openGroup", `${fileName(fileId)}:${line + 1}`, { key: String(at) }) : h(fileName(fileId))}</td></tr>`).join("")}</tbody></table></details>`;
}

/** What Unity counted in a build, apart from the estimate. */
function ofBuild({ built }: VariantPass, { build }: VariantReport): string {
  const title = `<h2>${h(l10n.t("Last build"))}</h2>`;
  if (!build) return `${title}<p>${h(l10n.t("There are no numbers of a build. Unity writes them when it builds a player with Export Shader Variants turned on (Project Settings > Graphics > Additional Shader Stripping Settings), and keeps them until it quits."))}</p>`;
  const time = `<p>${h(l10n.t("Built at {0}", new Date(build.builtAt).toLocaleString(env.language)))}</p>`;
  if (!build.readable) return `${title}${time}<p>${h(l10n.t("Its numbers cannot be read: Unity wrote them in a form the extension does not know."))}</p>`;
  const number = (value: number) => `<td class="number">${value.toLocaleString(env.language)}</td>`;
  return `${title}${time}${build.changed ? `<p>${h(l10n.t("The shader or a file it includes has changed since: these are the numbers of an earlier build."))}</p>` : ""}${built.length
    ? `<table><thead><tr><th scope="col">${h(l10n.t("Stage"))}</th><th scope="col">${h(l10n.t("Before stripping"))}</th><th scope="col">${h(l10n.t("After stripping"))}</th></tr></thead>
<tbody>${built.map(({ stage, before, after }) => `<tr><th scope="row">${h(stage)}</th>${number(before)}${number(after)}</tr>`).join("")}</tbody></table>
<p>${h(l10n.t("The numbers are of all graphics APIs of the build together. What the project's own build scripts strip after that is still in them."))}</p>` : `<p>${h(l10n.t("The build tells no variants of this pass."))}</p>`}`;
}

/** Apart from the checked combinations, whose numbers it is no part of. */
function ofUnity({ unity, combinations }: VariantPass): string {
  if (!unity.length) return "";
  return `<h2>${h(l10n.t("What Unity's compiler said"))}</h2><p>${h(l10n.t("Unity compiles a variant when it is first drawn, and names only the first ones with an error: others can have it too. The numbers and the combinations here are those of the extension's own check."))}</p>${unity.map((said, at) =>
    `<div class="problem"><span class="${said.severity}">${h(severityText(said))}</span> ${h(`${fileName(said.fileId)}:${said.line + 1}`)}<p>${h(said.message)}</p>${said.variants.map(({ stage, keywords, combination }) =>
      `<div class="said">${h([stage, ...said.platforms].join(", "))}: <code>${h(keywords.join(" ") || l10n.t("No keywords"))}</code>${
        combination === null ? "" : link("combination", l10n.t("Show the combination"), { key: keyOf(combinations[combination]) })}</div>`).join("")}${button("openUnity", l10n.t("Open the source"), { key: String(at) })}</div>`).join("")}`;
}

function sourceText({ source, materialCount, materials }: VariantCombination): string {
  const of = !materialCount ? null : materialCount === 1 ? fileName(materials[0]) : l10n.t("{0} and {1} more", fileName(materials[0]), materialCount - 1);
  if (source === "shown") return [l10n.t("shown in the editor"), of].filter(Boolean).join(", ");
  return of ?? (source === "initial" ? l10n.t("a new material") : l10n.t("a new material with one keyword changed"));
}

function detail(item: VariantCombination, problems: VariantProblem[]): string {
  return `<h2><code>${h(keywordsText(item))}</code></h2><p>${h(sourceText(item))}</p>${item.materialCount ? `<h2>${h(l10n.t("Materials"))}</h2>${item.materials.map((file) =>
    `<div>${link("openMaterial", file, { key: file })}</div>`).join("")}${item.materialCount > item.materials.length ? `<p>${h(l10n.t("and {0} more", item.materialCount - item.materials.length))}</p>` : ""}` : ""}
<h2>${h(l10n.t("Problems"))}</h2>${item.problems.map((at) => {
    const { fileId, uri, line, message } = problems[at];
    return `<div class="problem"><span class="${problems[at].severity}">${h(severityText(problems[at]))}</span> ${h(`${fileName(fileId)}:${line + 1}`)}<p>${h(message)}</p>${uri
      ? `${button("openProblem", l10n.t("Open the source"), { key: String(at) })} ${button("openBeside", l10n.t("Open to the side"), { key: String(at) })}` : ""}</div>`;
  }).join("") || `<p>${h(l10n.t("No problems found"))}</p>`}`;
}

/** What Unity's compiler made of the combination. Without the package in Unity there is nothing to say. */
function ofCompiler({ compiled }: VariantPass["combinations"][number], control: string): string {
  if (!control && !compiled) return "";
  const results = (compiled ?? []).map(({ stages, success, size, constantBuffers, bindings, messages }, stage) => {
    const buffers = constantBuffers.map(({ name, size: bytes, constants }) => `<details data-key="buffer.${stage}.${h(name)}"><summary><code>${h(name)}</code> ${h(l10n.t("{0} bytes", bytes.toLocaleString(env.language)))}</summary>
<table class="numbers"><thead><tr><th scope="col">${h(l10n.t("Offset"))}</th><th scope="col">${h(l10n.t("Constant"))}</th></tr></thead><tbody>${constants.map(({ type, name: constant, offset, count }) =>
      `<tr><td class="number">${offset}</td><td>${h(`${type} ${constant}${count ? `[${count}]` : ""}`)}</td></tr>`).join("")}</tbody></table></details>`).join("");
    const bound = bindings.map(({ kind, name, slot, sampler, writable }) =>
      `<tr><td>${h(writable ? `RW ${kind}` : kind)}</td><td>${h(name)}</td><td class="number">${slot ?? ""}</td><td class="number">${sampler ?? ""}</td></tr>`).join("");
    return `<div class="problem"><span class="${success ? "ok" : "error"}">${h(success ? l10n.t("Compiled") : l10n.t("Did not compile"))}</span> ${h([stages.join(", "), size ? l10n.t("{0} bytes", size.toLocaleString(env.language)) : ""].filter(Boolean).join(" · "))}${messages.map(({ fileId, uri, line, severity, message }, at) =>
      `<p><span class="${severity}">${h(severityText({ severity }))}</span> ${uri ? link("openCompiled", `${fileName(fileId)}:${line + 1}`, { key: `${stage}.${at}` }) : h(`${fileName(fileId)}:${line + 1}`)} ${h(message)}</p>`).join("")}${buffers}${
      bound ? `<details data-key="bindings.${stage}"><summary>${h(l10n.t("Bindings: {0}", bindings.length))}</summary><table class="numbers"><thead><tr><th scope="col">${h(l10n.t("Kind"))}</th><th scope="col">${h(l10n.t("Name"))}</th><th scope="col">${h(l10n.t("Slot"))}</th><th scope="col">${h(l10n.t("Sampler"))}</th></tr></thead><tbody>${bound}</tbody></table></details>` : ""}</div>`;
  });
  return `<h2>${h(l10n.t("Unity's compiler"))}</h2>${results.join("") || `<p>${h(l10n.t("Not compiled in Unity"))}</p>`}${control}`;
}

async function openAt(uri: string | null | undefined, line: number, character: number, beside: boolean): Promise<void> {
  try {
    if (uri) await window.showTextDocument(Uri.parse(uri), { selection: new Range(line, character, line, character), viewColumn: beside ? ViewColumn.Beside : ViewColumn.Active });
  } catch {
    void window.showWarningMessage(l10n.t("The file is not there any more."));
  }
}

/** Leads from a problem a check found back to its combination. */
function reportAction(diagnostic: Diagnostic): CodeAction[] {
  // The language client keeps what the server sent with it.
  const { data } = diagnostic as Diagnostic & { data?: Partial<VariantDiagnosticData> };
  if (!data?.variantOf) return [];
  const { variantOf, ...target } = data;
  const action = new CodeAction(l10n.t("Show these keywords in the variant report"), CodeActionKind.QuickFix);
  action.command = { title: action.title, command: SHOW_VARIANT_REPORT, arguments: [variantOf, target] };
  action.diagnostics = [diagnostic];
  return [action];
}
