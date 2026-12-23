// How the page of the include graph looks around the graph, which the page's
// own script draws (webview/graph.ts). It changes nothing.
import { env, l10n } from "vscode";
import type { IncludeProgram, ShaderPass } from "@clerin/shader-language-server/protocol";
import { attribute, buttonsOf, options } from "./controls";
import type { GraphTexts } from "./graph-message";
import { missingId, notCompiledText, type Include, type Includes } from "./include-graphs";
import { fileName, pathText, projectName } from "./labels";
import { escapeHtml as h } from "./page";

/** `pass`: the includes of one pass; `project`: all that the files of the project write. */
export type GraphScope = "pass" | "project";

export type GraphPageView = {
  includes: Includes | null;
  scope: GraphScope;
  pinned: boolean;
  /** The passes of the shader that is shown. */
  passes: ShaderPass[];
  /** What to tell beside the graph, or in its place. */
  notice: string | null;
  /** Whether a pinned graph has another answer now. */
  stale: boolean;
  /** When it was read. */
  at: Date | null;
  /** The file whose details are shown. */
  selected: string | null;
  /** The file in the center. */
  focus: string | null;
  /** Whether it can be opened in a tab of its own. */
  detachable: boolean;
};

const MAX_LINES = 100;

export const GRAPH_STYLE = `
#root:has([data-view="graph"]) { display: contents; }
body:has([data-view="graph"]) { display: grid; grid-template: "nav nav" auto "head head" auto "graph side" minmax(0, 1fr) / minmax(0, 1fr) 300px; box-sizing: border-box; height: 100vh; overflow: hidden; }
body:has([data-view="graph"]) > #graph { display: block; }
body:has(.graph-empty) > #graph { display: none; }
[data-view="graph"] { grid-area: nav; }
.graph-head { grid-area: head; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 24px; border-bottom: 1px solid var(--line); }
.graph-head p { flex: 1 1 200px; margin: 0; min-width: 0; }
.graph-head p strong { color: var(--vscode-foreground); font-weight: 600; }
.graph-head select { max-width: 240px; }
.graph-head button { padding: 3px 10px; border-radius: 2px; }
.graph-head button[aria-pressed="true"] { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
.graph-scope { display: flex; }
.graph-scope button + button { margin-left: 1px; }
.graph-side { grid-area: side; padding: 14px 16px; overflow: auto; border-left: 1px solid var(--line); }
.graph-side h2 { margin: 0; overflow-wrap: anywhere; }
.graph-side h3 { margin: 16px 0 4px; font-size: 1em; font-weight: 600; }
.graph-side p { overflow-wrap: anywhere; }
.graph-side ul { margin: 0; padding: 0; list-style: none; }
.graph-side li { display: flex; gap: 8px; padding: 1px 0; }
.graph-side li button { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.graph-side li small { color: var(--dim); }
.graph-side .off button { color: var(--dim); }
.graph-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
.graph-actions button { padding: 4px 12px; border-radius: 2px; }
.graph-empty { grid-area: graph / graph / side / side; padding: 22px 24px; }
@media (max-width: 720px) {
  body:has([data-view="graph"]) { grid-template: "nav" auto "head" auto "graph" minmax(0, 1fr) "side" minmax(0, 38%) / minmax(0, 1fr); }
  .graph-head { padding: 8px 12px; }
  .graph-side { border-left: 0; border-top: 1px solid var(--line); }
}
`;

export const programText = ({ shader, pass }: IncludeProgram) => [fileName(shader), pass?.label].filter(Boolean).join(" › ");
/** What the file is shown in: a shader and its pass, or its project. */
export const placeText = ({ program, projectRoot }: Includes) => (program ? programText(program) : projectName(projectRoot));

const button = buttonsOf("graph");

export function graphHtml(view: GraphPageView): string {
  return `${headHtml(view)}${view.includes ? sideHtml(view, view.includes) : `<div class="graph-empty"><p>${h(view.notice ?? l10n.t("Reading the includes"))}</p></div>`}`;
}

function headHtml({ includes, scope, pinned, passes, notice, stale, at, detachable }: GraphPageView): string {
  const pass = includes?.program?.pass;
  const chosen = pass ? passKey(pass) : "";
  const choice = pass && passes.length > 1
    ? `<select data-key="graph:pass" aria-label="${h(l10n.t("Pass"))}">${options(passes.map((each) => [passKey(each), each.label] as const), chosen)}</select>` : "";
  const time = at ? l10n.t("read at {0}", at.toLocaleTimeString(env.language, { timeStyle: "short" })) : "";
  const state = stale ? l10n.t("The includes changed since this was read.")
    : notice ?? (pinned ? l10n.t("Pinned: it stays when you edit another file.") : l10n.t("Follows the file you edit."));
  return `<header class="graph-head">${choice}<div class="graph-scope" role="group" aria-label="${h(l10n.t("Includes to show"))}">${
    button("scope", l10n.t("This pass"), { key: "pass", pressed: scope === "pass", title: l10n.t("What this pass includes with its keywords") })}${
    button("scope", l10n.t("Whole project"), { key: "project", pressed: scope === "project", title: l10n.t("Every #include that is written, whatever its conditions") })}</div>
<p role="status">${includes ? `<strong>${h(placeText(includes))}</strong> · ` : ""}<span${stale ? ' class="warn"' : ""} title="${h(time)}">${h(state)}</span></p>${
    stale ? button("refresh", l10n.t("Refresh"), { className: "primary" }) : ""}${
    includes || pinned ? button("pin", l10n.t("Pin"), { pressed: pinned }) : ""}${detachable && includes ? button("detach", l10n.t("Open in new tab")) : ""}</header>`;
}

export const passKey = ({ subShader, pass }: { subShader: number; pass: number }) => `${subShader}:${pass}`;

function sideHtml({ selected, focus }: GraphPageView, includes: Includes): string {
  const legend = `<p><small>${h(includes.program ? l10n.t("Solid: the pass reads it. Dotted: not compiled in this pass.") : l10n.t("Conditions are not looked at here: a pass may not read all of these."))}</small></p>`;
  if (selected === null) return `<aside class="graph-side" data-scroll="graph">${legend}</aside>`;
  if (selected === missingId(selected.slice(1))) {
    return `<aside class="graph-side" data-scroll="graph"><h2>${h(fileName(selected.slice(1)))}</h2><p>${h(selected.slice(1))}</p><p class="warn">${h(l10n.t("No file was found for this path"))}</p>${
      linesHtml(l10n.t("Included by"), includes.manifest.includeGraph.filter(({ target }) => target === selected).map(({ sourceFileId, range }) => ({ from: sourceFileId!, line: range!.start.line, path: "", to: null, state: null })), "from")}${legend}</aside>`;
  }
  const slash = selected.lastIndexOf("/");
  return `<aside class="graph-side" data-scroll="graph"><h2>${h(fileName(selected))}</h2><p>${h(pathText(selected.slice(0, slash + 1)))}</p>${wayHtml(includes, selected)}
<div class="graph-actions">${button("open", l10n.t("Open"), { key: selected, className: "primary" })}${button("openBeside", l10n.t("Open to the Side"), { key: selected })}${
    selected === focus ? "" : button("path", l10n.t("Show paths"), { key: selected, title: l10n.t("From the file in the center to this one") })}</div>${
    linesHtml(l10n.t("Includes"), includes.of(selected), "to")}${linesHtml(l10n.t("Included by"), includes.to(selected), "from")}${legend}</aside>`;
}

/** Why the pass has the file. */
function wayHtml(includes: Includes, fileId: string): string {
  if (!includes.program || fileId === includes.program.shader) return "";
  const way = includes.wayTo(fileId);
  if (way) return `<h3>${h(l10n.t("Read through"))}</h3><ul>${way.map((include) => lineHtml(include, "from")).join("")}</ul>`;
  const skipped = includes.to(fileId).find(({ state }) => state === "skipped");
  return skipped ? `<p>${h(notCompiledText(skipped.condition))}</p>` : "";
}

function linesHtml(title: string, lines: readonly Include[], end: "from" | "to"): string {
  if (!lines.length) return "";
  const more = lines.length - MAX_LINES;
  return `<h3>${h(title)} · ${lines.length}</h3><ul>${lines.slice(0, MAX_LINES).map((include) => lineHtml(include, end)).join("")}</ul>${more > 0 ? `<p>${h(l10n.t("{0} more", more))}</p>` : ""}`;
}

export function stateText({ state, to }: Include): string {
  return to === null ? l10n.t("not found") : state === "again" ? l10n.t("already read") : state === "skipped" ? l10n.t("not compiled") : "";
}

/** The line, by the name of the file at one of its ends. */
function lineHtml(include: Include, end: "from" | "to"): string {
  const { from, line, path, to, state, condition } = include;
  const file = end === "from" ? from : to ?? path;
  const title = [`${pathText(from)}:${line}`, ...(state === "skipped" ? [notCompiledText(condition)] : [])].join("\n");
  return `<li${state === "skipped" || to === null && end === "to" ? ' class="off"' : ""}><button class="link" data-action="graph:line" data-key="${h(`${line}|${from}`)}" title="${h(title)}">${h(fileName(file))}</button><small>${
    h([stateText(include), `:${line}`].filter(Boolean).join(" "))}</small></li>`;
}

/** The words of the graph itself, with names in braces for its values. */
export const graphTexts = (): GraphTexts => ({
  "toolbar.aria": l10n.t("Graph tools"),
  "history.back": l10n.t("Previous file (Alt+←)"),
  "history.forward": l10n.t("Next file (Alt+→)"),
  "depth.up": l10n.t("Included by"),
  "depth.down": l10n.t("Includes"),
  "depth.less": l10n.t("{side}: one column less"),
  "depth.more": l10n.t("{side}: one column more"),
  "pass.label": l10n.t("Pass"),
  "pass.all": l10n.t("All passes"),
  "toggle.redundant": l10n.t("Redundant"),
  "toggle.redundant.title": l10n.t("Direct includes another include also brings in (dashed)"),
  "toggle.groups": l10n.t("Folders"),
  "toggle.groups.title": l10n.t("Show a column with more than {limit} files as folders"),
  "zoom.in": l10n.t("Zoom in"),
  "zoom.out": l10n.t("Zoom out"),
  "zoom.reset": l10n.t("Zoom to 100%"),
  "zoom.fit": l10n.t("Fit the graph"),
  "zoom.focus": l10n.t("Center the file"),
  "canvas.aria": l10n.t("Include graph of {file}. Arrow keys move between files, Enter centers the selected file, Space opens or closes its next column."),
  "column.includes": l10n.t("Includes · {count}"),
  "column.includers": l10n.t("Included by · {count}"),
  "badge.down": l10n.t("Show the includes of {file} ({count} more)"),
  "badge.up": l10n.t("Show the files that include {file} ({count} more)"),
  "badge.collapse": l10n.t("Close the column opened from {file}"),
  "folder.aria": l10n.t("{folder}: {count} files"),
  "more": l10n.t("{count} more"),
  "status.summary": l10n.t("{file} · includes {includes} ({needed} needed directly) · included by {includers} · {visible} files shown"),
  "status.selected": l10n.t("Selected: {path}"),
  "menu.focus": l10n.t("Center on this file"),
  "menu.copyPath": l10n.t("Copy path"),
  "menu.path": l10n.t("Show paths to this file"),
  "crumbs.find": l10n.t("Find another file"),
  "view.label": l10n.t("View"),
  "view.neighbors": l10n.t("Neighbors"),
  "view.structure": l10n.t("Whole structure"),
  "direction.label": l10n.t("Direction"),
  "direction.lr": l10n.t("Left to right"),
  "direction.tb": l10n.t("Top to bottom"),
  "status.structure": l10n.t("{file} · {side}: {files} files, {links} includes drawn"),
  "status.path": l10n.t("Paths from {from} to {to}: {files} files"),
  "status.collapsed": l10n.t("folders start closed above 150 files"),
  "path.clear": l10n.t("Clear paths (Esc)"),
  "loading": l10n.t("Laying out…"),
  "tree.again": l10n.t("Already included — first from {file}, line {line}"),
  "open": l10n.t("Open"),
});
