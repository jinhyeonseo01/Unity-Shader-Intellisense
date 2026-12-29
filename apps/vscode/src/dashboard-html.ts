// How the dashboard looks: the page it shows, made as text from the values it
// is given. It changes nothing.
import { l10n } from "vscode";
import type { IndexStatus, ResourceUsage, ShaderContext, UnityConnection, UnityProject } from "@clerin/shader-language-server/protocol";
import { button, CONTROL_STYLE, link, options, STATUS_CLASSES, STATUS_ICONS, switchHtml, TAB_STYLE, type StatusKind } from "./controls";
import { indexLabel } from "./index-status";
import { elsewhereText, fileName, projectName, projectWarnings, urpVersion, versionsText } from "./labels";
import { escapeHtml as h } from "./page";
import { bytesText, USAGE_STYLE, usageHtml } from "./resource-usage";
import type { SettingPlace } from "./settings";
import type { Elsewhere } from "./shader-context";
import type { StatusLine } from "./shader-status";
import { MARKETPLACE_URL, onWeb, REPOSITORY_URL, webUrl } from "./web-links";

export const PAGES = ["home", "shaders", "graph", "symbols", "settings"] as const;
export type DashboardPage = typeof PAGES[number];

/** A setting as the page shows it: a switch, a list, or a folder to choose. `standard` is its default. */
export type SettingRow = { key: string; label: string; about: string; value: unknown; standard: unknown; place: SettingPlace | null; choices?: (readonly [string | number, string])[]; folder?: boolean };

export type DashboardView = {
  page: DashboardPage;
  /** The page of the main shaders, of the graph (what is around it) or of the symbols. */
  content: string;
  /** Null until the server answered. */
  projects: UnityProject[] | null;
  /** The one shown; null when the workspace has none. */
  project: UnityProject | null;
  /** The project of the file last opened, when that is not open here. */
  elsewhere: Elsewhere | null;
  /** Whether the user chose it. Otherwise it is that of the shader last edited. */
  chosen: boolean;
  index: IndexStatus | undefined;
  connection: UnityConnection["state"] | undefined;
  shader: { context: ShaderContext; status: StatusLine[] } | null;
  usage: ResourceUsage | null;
  settings: SettingRow[];
  /** Every setting that is not at its default, also those the page does not show. */
  changed: string[];
  /** The bytes that the actions freed, once they ran. */
  freed: { index?: number; analyses?: number };
  /** The file that the page is about, which the web version can have too. */
  file: { id: string; line?: number } | null;
  /** Whether the first steps are open. */
  startOpen: boolean;
};

export const DASHBOARD_STYLE = `${CONTROL_STYLE}${TAB_STYLE}${USAGE_STYLE}
nav { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 0 22px; padding: 0 24px; background: var(--vscode-editor-background); border-bottom: 1px solid var(--line); }
nav button { display: flex; align-items: center; gap: 7px; padding: 10px 2px 9px; color: var(--vscode-panelTitle-inactiveForeground, var(--dim)); background: none; border: 0; border-bottom: 2px solid transparent; }
nav button:hover { color: var(--vscode-foreground); background: none; }
nav button[aria-current] { color: var(--vscode-panelTitle-activeForeground, var(--vscode-foreground)); border-bottom-color: var(--vscode-panelTitle-activeBorder, var(--vscode-focusBorder)); }
nav svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
nav select, .out { margin-left: auto; }
nav select { max-width: 260px; }
nav select + .out { margin-left: 0; }
.out { display: flex; gap: 18px; }
.out a { display: flex; align-items: center; gap: 6px; padding: 10px 0 9px; color: var(--vscode-textLink-foreground); text-decoration: none; }
.out a:hover { text-decoration: underline; }
main { box-sizing: border-box; max-width: 980px; padding: 22px 24px 32px; }
h1 { margin: 0; font-size: 1.65em; font-weight: 600; overflow-wrap: anywhere; }
.row + h1 { margin-top: 22px; }
h2 { margin: 26px 0 4px; font-size: 1.05em; font-weight: 600; }
h2:focus { outline: none; }
main p { margin: 3px 0; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.row > i { flex: none; width: 1.1em; font-style: normal; text-align: center; }
.row > div { flex: 1 1 260px; min-width: 0; overflow-wrap: anywhere; }
.row.changed { margin-left: -12px; padding-left: 10px; border-left: 2px solid var(--vscode-settings-modifiedItemIndicator, var(--vscode-focusBorder)); }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 14px; margin-top: -5px; }
.row strong { display: block; font-weight: 600; color: var(--vscode-foreground); }
.row small { color: var(--dim); font-size: 0.94em; }
.row small.ok { color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
.row .bar { max-width: 320px; }
main button:not(.link) { padding: 4px 12px; border-radius: 2px; }
.fine { margin-top: 18px; border: 1px solid var(--line); border-radius: 3px; }
.fine > summary { display: flex; flex-wrap: wrap; gap: 4px 20px; padding: 7px 12px; cursor: pointer; list-style: none; }
.fine > summary i { margin-right: 6px; font-style: normal; }
.fine > summary u { margin-left: auto; color: var(--vscode-textLink-foreground); text-decoration: none; }
.fine > div { padding: 0 12px; border-top: 1px solid var(--line); }
.fine .row:last-child { border-bottom: 0; }
.usage + details { margin-top: 8px; }
.usage + details summary { color: var(--dim); cursor: pointer; }
.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 0 48px; }
.columns h2 { margin-top: 0; }
.links { display: grid; gap: 6px; justify-items: start; }
.start { margin: 26px 0 0; }
main .start button { display: flex; align-items: center; gap: 7px; padding: 0; color: inherit; font-weight: 600; text-align: left; background: none; border: 0; }
.start button::before { content: ""; width: 0.38em; height: 0.38em; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); }
.start [aria-expanded="true"]::before { transform: rotate(45deg); }
`;

/** The pages with a tab. The home opens the main shaders and stays marked, as the way back. */
const TABS = PAGES.filter((page) => page !== "shaders");

const ICONS: Record<typeof TABS[number], string> = {
  home: '<path d="M2.5 7.5 8 2.8l5.5 4.7M4 6.6v6.6h3v-3.4h2v3.4h3V6.6"/>',
  graph: '<circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="3.8" r="1.8"/><circle cx="12" cy="12.2" r="1.8"/><path d="M5.6 7.1l4.8-2.5M5.6 8.9l4.8 2.5"/>',
  symbols: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2 14 14"/>',
  settings: '<path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7"/><circle cx="10.5" cy="4.5" r="1.5"/><circle cx="5.5" cy="11.5" r="1.5"/>',
};

const OUT_ICONS = {
  web: '<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c4 3.6 4 8 0 11.6M8 2.2c-4 3.6-4 8 0 11.6"/>',
  // GitHub's mark, drawn on a grid of 24.
  repository: '<g transform="scale(.6667)" stroke-width="1.95"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4M9 18c-4.51 2-5-2-7-2"/></g>',
  marketplace: '<path d="M2.5 4.5h4.5v9H2.5zM2.5 9h9v4.5H7M9.5 2.5h4v4h-4z"/>',
};

/** Links rather than buttons: VS Code opens the address of one in the browser as it is written. */
function outHtml({ page, file }: DashboardView): string {
  const out = (icon: keyof typeof OUT_ICONS, url: string, text: string, title: string) =>
    `<a href="${h(url)}" title="${h(title)}"><svg viewBox="0 0 16 16" aria-hidden="true">${OUT_ICONS[icon]}</svg>${h(text)}</a>`;
  return `<span class="out">${out("web", webUrl(page, file?.id ?? null, file?.line), l10n.t("Web version"),
    page !== "symbols" && file && onWeb(file.id) ? l10n.t("Open {0} in the web version", fileName(file.id)) : l10n.t("Read Unity's shader sources in the browser"))}${
    out("repository", REPOSITORY_URL, "GitHub", l10n.t("Source code, issues and discussions"))}${
    out("marketplace", MARKETPLACE_URL, "Marketplace", l10n.t("The extension's page: versions and reviews"))}</span>`;
}

export function pageTitle(page: DashboardPage): string {
  switch (page) {
    case "home": return l10n.t("Home");
    case "shaders": return l10n.t("Main Shaders");
    case "graph": return l10n.t("Graph");
    case "symbols": return l10n.t("Symbols");
    case "settings": return l10n.t("Settings");
  }
}

export function dashboardHtml(view: DashboardView): string {
  const { page, projects, project, chosen } = view;
  const current = page === "shaders" ? "home" : page;
  const tabs = TABS.map((each) => `<button data-action="page" data-key="${each}"${each === current ? ' aria-current="page"' : ""}><svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[each]}</svg>${h(pageTitle(each))}</button>`).join("");
  const chooser = projects && projects.length > 1 ? `<select data-key="project" aria-label="${h(l10n.t("Project"))}">${
    options([["", l10n.t("Project of the last shader")], ...projects.map(({ root }) => [root, projectName(root)] as const)], chosen && project ? project.root : "")}</select>` : "";
  // The graph is of the file that is edited, or of the project it is pinned to.
  return `<nav data-view="${page}">${tabs}${page === "graph" ? "" : chooser}${outHtml(view)}</nav>${view.content || `<main>${page === "home" ? homeHtml(view) : settingsHtml(view)}</main>`}`;
}

/** What the project needs to be read as Unity would, a row each. `short`: its name in the line that sums all up. */
type StateRow = { kind: StatusKind; short: string; title: string; about: string; actions?: string; bar?: { value: number; limit: number } };

const ORDER: StatusKind[] = ["error", "warning", "busy", "ok", "none"];

function stateRows({ project, index, connection }: DashboardView): StateRow[] {
  const { root, editorVersion, editorPath, packages, rendering, standalone, unopened, indexEnabled } = project!;
  const rows: StateRow[] = [];
  if (standalone) {
    const found = editorPath !== null;
    rows.push({ kind: standalone.unityVersion === "none" ? "none" : found ? "ok" : "warning", short: unopened ? l10n.t("File") : l10n.t("Folder"), title: unopened ? l10n.t("file outside a Unity project") : l10n.t("folder outside a Unity project"),
      about: found ? l10n.t("Open the folder of a Unity project to search all of its files and use its settings and materials.")
        : l10n.t("Each file is analyzed alone: includes of Unity's packages are not found"),
      actions: button("pickUnityVersion", l10n.t("Choose Unity version"), { key: root, className: !found && standalone.unityVersion !== "none" ? "primary" : "" }) });
    return rows;
  }
  rows.push(editorPath !== null || !editorVersion
    ? { kind: editorPath !== null ? "ok" : "none", short: l10n.t("Editor"), title: editorPath !== null ? l10n.t("Unity editor found") : l10n.t("The project names no Unity version"), about: editorPath ?? "" }
    : { kind: "warning", short: l10n.t("Editor"), title: l10n.t("Unity {0} was not found", editorVersion),
        about: l10n.t("The includes that come with the editor (CGIncludes) cannot be read. Choose the folder it is installed in."),
        actions: button("editorPath", l10n.t("Choose folder…"), { className: "primary" }) });
  const missing = (packages ?? []).filter(({ path }) => path === null).map(({ name }) => name);
  rows.push(packages === null
    ? { kind: "warning", short: l10n.t("Packages"), title: l10n.t("The packages are not known"), about: l10n.t("Packages/packages-lock.json is missing or cannot be read. Unity writes it when it opens the project.") }
    : missing.length ? { kind: "warning", short: l10n.t("Packages"), title: l10n.t("Packages not on this computer: {0}", missing.length), about: `${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}. ${l10n.t("Unity loads them when it opens the project.")}` }
    : { kind: "ok", short: l10n.t("Packages: {0}", packages.length), title: l10n.t("Packages: {0}", packages.length), about: l10n.t("The files in Library/PackageCache are read-only.") });
  rows.push(...projectWarnings(null, true, rendering.notice).map((title): StateRow => ({ kind: "warning", short: l10n.t("Settings"), title, about: "" })));
  rows.push(unopened ? { kind: "none", short: l10n.t("Index"), title: l10n.t("No index: open the project to search all of its files"), about: "" } : indexRow(indexEnabled === false ? "off" : index, root));
  const unity = connectionRow(connection);
  return unity ? [...rows, unity] : rows;
}

function indexRow(status: IndexStatus | "off" | undefined, root: string): StateRow {
  const short = l10n.t("Index");
  if (status === "off" || status?.state === "off") {
    return { kind: "none", short, title: l10n.t("Shader index off"), about: l10n.t("Search and references do not cover the whole project."), actions: button("setting", l10n.t("Open the setting"), { key: "unityShader.index.enabled" }) };
  }
  if (status?.state === "failed") return { kind: "error", short, title: indexLabel(status), about: status.error ?? "", actions: button("retryIndex", l10n.t("Try again"), { key: root, className: "primary" }) };
  if (status?.state === "ready") {
    const files = l10n.t("{0} files", status.total ?? 0);
    return { kind: "ok", short: `${short}: ${files}`, title: indexLabel(status), about: files };
  }
  return { kind: "busy", short, title: status ? indexLabel(status) : l10n.t("Indexing shaders"), about: l10n.t("Editing works meanwhile. Search and references are complete once it is done."),
    ...(status?.total ? { bar: { value: status.done, limit: status.total } } : {}) };
}

/** Unity's side adds to what the files tell; without it nothing is wrong. */
function connectionRow(state: UnityConnection["state"] | undefined): StateRow | null {
  const short = l10n.t("Unity");
  switch (state) {
    case undefined: return null;
    case "absent": return { kind: "none", short: l10n.t("Unity connection not used"), title: l10n.t("Unity connection not used"),
      about: l10n.t("Optional. It adds settings not saved yet, the selected material and the errors of Unity's compiler."), actions: button("connectUnity", l10n.t("About the connection")) };
    case "closed": return { kind: "none", short: l10n.t("Unity is not open"), title: l10n.t("Unity is not open"), about: l10n.t("The saved settings of the project are used.") };
    case "connected": return { kind: "ok", short: l10n.t("Connected to Unity"), title: l10n.t("Connected to Unity"), about: l10n.t("The values are those Unity has now, saved or not.") };
    case "update": return { kind: "warning", short, title: l10n.t("The package in Unity has another version than this extension"), about: "", actions: button("connectUnity", l10n.t("How to update")) };
  }
}

const rowHtml = ({ kind, title, about, actions = "", bar }: Omit<StateRow, "short">) => `<div class="row ${kind === "busy" ? "busy" : ""}"><i class="${STATUS_CLASSES[kind]}" aria-hidden="true">${STATUS_ICONS[kind]}</i><div><strong>${h(title)}</strong>${
  about ? `<small>${h(about)}</small>` : ""}${bar ? `<div class="bar" role="meter" aria-label="${h(title)}" aria-valuemin="0" aria-valuemax="${bar.limit}" aria-valuenow="${bar.value}"><div style="width:${((bar.value / bar.limit) * 100).toFixed(1)}%"></div></div>` : ""}</div>${actions}</div>`;

function homeHtml(view: DashboardView): string {
  const { projects, project, shader, usage } = view;
  if (!projects) return `<p>${h(l10n.t("The server is starting"))}</p>`;
  const elsewhere = view.elsewhere ? rowHtml({ kind: "none", ...elsewhereText(view.elsewhere), actions: button("openFileProject", l10n.t("Open Project in New Window"), { className: "primary", title: view.elsewhere.root }) }) : "";
  if (!project) return `${elsewhere || `<p>${h(l10n.t("Open the folder of a Unity project, or any folder with shader files, to analyze its shaders."))}</p>`}<p>${button("openFolder", l10n.t("Open Folder"), { className: elsewhere ? "" : "primary" })} ${button("walkthrough", l10n.t("Walkthrough"))}</p>`;
  const rows = stateRows(view).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const wrong = rows.filter(({ kind }) => kind === "error" || kind === "warning").length;
  const busy = rows.some(({ kind }) => kind === "busy");
  const { root, editorVersion, editorPath, packages, standalone } = project;
  const about = [versionsText({ root, editorVersion, editorFound: editorPath !== null, urpVersion: urpVersion(packages), standalone: standalone !== undefined }),
    wrong ? l10n.t("To look at: {0}", wrong) : busy ? l10n.t("Getting ready") : l10n.t("Ready")].join(" · ");
  const state = wrong || busy ? `<h2>${h(l10n.t("Project"))}</h2>${rows.map(rowHtml).join("")}`
    : `<details class="fine" data-key="state"><summary>${rows.map(({ kind, short }) => `<span><i class="${STATUS_CLASSES[kind]}" aria-hidden="true">${STATUS_ICONS[kind]}</i>${h(short)}</span>`).join("")}<u>${
      h(l10n.t("Details"))}</u></summary><div>${rows.map(rowHtml).join("")}</div></details>`;
  return `${elsewhere}<h1 title="${h(root)}">${h(projectName(root))}</h1><p>${h(about)}</p>${state}${startHtml(view.startOpen)}${shader ? shaderHtml(shader) : ""}
<h2 id="index" tabindex="-1">${h(l10n.t("Index and resources"))}</h2>${
    usage ? usageHtml(usage, usage.projects.find(({ projectRoot }) => projectRoot === root)) : `<p>${h(l10n.t("Reading the server's usage"))}</p>`}`;
}

/** The first steps, and where the features are that nothing else on this page leads to. */
function startHtml(open: boolean): string {
  const step = (title: string, about: string, actions: string) => `<div class="row"><div><strong>${h(title)}</strong><small>${h(about)}</small></div>${actions}</div>`;
  return `<h2 class="start"><button data-action="start" aria-expanded="${open}">${h(l10n.t("Getting started"))}</button></h2>${!open ? "" : [
    step(l10n.t("Create a shader"), l10n.t("from a template that compiles as it is"), button("newShader", l10n.t("New Shader"))),
    step(l10n.t("Preview keywords"), l10n.t("turn keywords on in the sidebar or at their #pragma, and put them back"), button("sidebar", l10n.t("Open the sidebar"))),
    step(l10n.t("Read Unity's shaders"), l10n.t("the files that are read most, by topic"), button("page", pageTitle("shaders"), { key: "shaders" })),
    step(l10n.t("Find a symbol"), l10n.t("functions, macros and keywords of the project and its packages"), button("page", pageTitle("symbols"), { key: "symbols" })),
    step(l10n.t("Follow the includes"), l10n.t("what a file includes, and what includes it"), button("page", pageTitle("graph"), { key: "graph" })),
  ].join("") + `<p>${link("walkthrough", l10n.t("Walkthrough"))}</p>`}`;
}

function shaderHtml({ context: { file, shader, pass }, status }: NonNullable<DashboardView["shader"]>): string {
  const where = [file, shader !== null && shader !== file ? shader : null].filter((id) => id !== null).map(fileName).concat(pass ?? []).join(" › ");
  const actions = { problems: l10n.t("Show problems"), showProblems: l10n.t("Show errors and warnings"), variants: l10n.t("Open the report") };
  return `<h2>${h(l10n.t("Last shader edited"))}</h2><p title="${h(file)}">${h(where)}</p>${
    status.map(({ kind, label, description = "", action }) => rowHtml({ kind, title: label, about: description, actions: button(action, actions[action]) })).join("")}`;
}

function placeText(place: SettingPlace | null): string {
  switch (place) {
    case "folder": return l10n.t("set for the folder");
    case "workspace": return l10n.t("set for the workspace");
    case "user": return l10n.t("set for the user");
    case null: return l10n.t("default");
  }
}

function settingsHtml({ project, index, settings, changed, freed }: DashboardView): string {
  const indexed = project !== null && !project.standalone && project.indexEnabled !== false;
  const busy = index !== undefined && (index.state === "indexing" || index.state === "recovering");
  const done = (bytes: number | undefined, text: (size: string) => string) => (bytes === undefined ? "" : `<br><small class="ok" role="status">${h(text(bytesText(bytes)))}</small>`);
  const action = (title: string, about: string, result: string, actions: string) => `<div class="row"><div><strong>${h(title)}</strong><small>${h(about)}</small>${result}</div>${actions}</div>`;
  const row = ({ key, label, about, value, standard, place, choices, folder }: SettingRow) => {
    const id = `setting:${key}`;
    const control = folder ? button(key, l10n.t("Choose folder…"))
      : choices ? `<select data-key="${id}" aria-label="${h(label)}">${options(choices, value as string | number)}</select>` : switchHtml(id, label, value === true, false);
    const before = folder ? "" : l10n.t("Default: {0}", choices ? choices.find(([choice]) => choice === standard)?.[1] ?? String(standard) : standard === true ? l10n.t("On") : l10n.t("Off"));
    const reset = place === null ? "" : ` · ${link("resetSetting", l10n.t("Reset to default"), { key, title: before })}`;
    return `<div class="row${place === null ? "" : " changed"}"><div><strong>${h(label)}</strong><small>${h(folder && value ? String(value) : about)} · ${h(placeText(place))}${reset}</small></div>${control}</div>`;
  };
  return `<div class="columns"><section><h2>${h(l10n.t("Index and memory"))}</h2>${
    action(l10n.t("Build the index again"), project ? l10n.t("Deletes the index cache of {0} and indexes its files from the start. The indexes of other projects stay.", projectName(project.root)) : "",
      done(freed.index, (size) => `${l10n.t("Deleted: {0}", size)}. ${index ? `${indexLabel(index)}.` : ""}`), button("rebuildIndex", l10n.t("Build again"), { disabled: !indexed || (busy && freed.index !== undefined) }))}${
    action(l10n.t("Clear the analysis cache"), l10n.t("Drops the results of analyses in memory. Files are analyzed again when they are next looked at."),
      done(freed.analyses, (size) => l10n.t("Dropped: {0} (estimated)", size)), button("clearAnalyses", l10n.t("Clear")))}${
    action(l10n.t("Restart the server"), l10n.t("Gives back all the memory it used. The index comes back from its cache."), "", button("restartServer", l10n.t("Restart")))}
<p>${h(l10n.t("None of these deletes files, saved keywords or settings."))}</p><h2 style="margin-top:26px">${h(l10n.t("Looking into a problem"))}</h2><div class="links">${
    link("showLog", l10n.t("Open the log"))}${link("analysisState", l10n.t("Show the state of the last shader's analysis"))}</div></section>
<section><div class="head"><h2>${h(l10n.t("Common settings"))}</h2>${
    button("resetSettings", changed.length ? l10n.t("Reset all to default ({0})", changed.length) : l10n.t("Reset all to default"), { disabled: !changed.length, title: changed.map((key) => `unityShader.${key}`).join("\n") })}</div>${settings.map(row).join("")}<p>${h(l10n.t("They are kept in VS Code's settings."))} ${link("setting", l10n.t("Show all in VS Code's settings"), { key: "@ext:clerin.shader-intellisense-for-unity" })}</p></section></div>`;
}
