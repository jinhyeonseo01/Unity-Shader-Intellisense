// How the shader panel looks: the shader with its state on top, then the
// keywords, the environment and the material in tabs, then the projects. It
// makes text from the values it is given and changes nothing.
import { l10n } from "vscode";
import {
  isShaderHeader, keywordsOf, type EnvironmentForm, type EnvironmentFormField, type EnvironmentFormSection, type IndexStatus, type KeywordCatalog, type KeywordGroupContext, type KeywordOwner,
  type KeywordSelection, type PassKeywordGroup, type ShaderContext, type UnityConnection, type UnityProject,
} from "@clerin/shader-language-server/protocol";
import { attribute, button, CONTROL_STYLE, link, options, STATUS_CLASSES, STATUS_ICONS, switchHtml } from "./controls";
import { offeredValues, passText, unsetText, valueText } from "./conditions";
import { indexLabel } from "./index-status";
import { canBeOff, changeable } from "./keyword-target";
import {
  briefText, elsewhereText,
  environmentValueText, fileName, followNotice, keywordSection, keywordText, keywordValueText, materialName, materialOrigin, platformSource, projectName, projectWarnings,
  qualitySource, qualityText, reasonText, sceneLabel, urpVersion, versionsText,
} from "./labels";
import { materialKey, type MaterialSection } from "./material-choices";
import { escapeHtml as h } from "./page";
import { previewedShader } from "./preview";
import type { Elsewhere } from "./shader-context";
import type { StatusLine } from "./shader-status";

export type Panel = {
  projects: UnityProject[] | null;
  /** The project of the file last opened, when that is not open here. */
  elsewhere: Elsewhere | null;
  indexes: ReadonlyMap<string, IndexStatus>;
  connections: ReadonlyMap<string, UnityConnection["state"]>;
  /** `live`: the shader is the one being edited, so its values can be changed. */
  shader: { context: ShaderContext; live: boolean; status: StatusLine[] } | null;
  /** Whether the editor dims inactive code. */
  dims: boolean;
  /** Whether the errors and warnings of this extension are shown. */
  problems: boolean;
  catalog: KeywordCatalog | null;
  /** Lists every keyword by its name, with Unity's that the pass does not declare. */
  advanced: boolean;
  environment: { form: EnvironmentForm; projectRoot: string } | null;
  materials: MaterialSection[];
};

/** What the advanced list sends for a choice that is no keyword. */
export const AUTOMATIC = "@auto";
export const OFF = "@off";
/** What the list of a condition's name sends to have a value typed. */
export const ENTER = "@enter";

export const PANEL_STYLE = `${CONTROL_STYLE}
body { padding: 0; }
input:focus-visible, summary:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
.head { position: sticky; top: 0; z-index: 1; background: var(--vscode-sideBar-background); border-bottom: 1px solid var(--line); }
#root { --line: var(--vscode-sideBarSectionHeader-border, var(--vscode-panel-border, var(--vscode-contrastBorder, transparent))); --edge: var(--vscode-dropdown-border, var(--vscode-contrastBorder, transparent));
  --mine: var(--vscode-gitDecoration-modifiedResourceForeground); --accent: var(--vscode-focusBorder); --dim: var(--vscode-descriptionForeground); }
.about { display: grid; gap: 5px; padding: 6px 12px 8px; }
.about strong { font-size: 1.08em; font-weight: 600; overflow-wrap: anywhere; }
.about small, .kw small, .option small, .project small, .note { font-size: 0.92em; color: var(--dim); }
.note { margin: 0; padding: 8px 12px; }
.link.mine { color: var(--mine); }
.state { display: flex; gap: 6px; align-items: baseline; color: inherit; }
.state i { flex: none; width: 1em; font-style: normal; text-align: center; }
.state .open { flex: none; align-self: center; margin-left: auto; padding: 2px 8px; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); border: 1px solid var(--vscode-button-border, transparent); border-radius: 2px; }
.state:has(.open) { flex-wrap: wrap; }
.state:has(.open) i + span { flex: 1 1 9em; overflow-wrap: anywhere; }
.state:has(.open):hover { text-decoration: none; }
.state:hover .open { background: var(--vscode-button-secondaryHoverBackground); }
.pick { display: flex; justify-content: space-between; gap: 8px; width: 100%; padding: 3px 7px; text-align: left; overflow-wrap: anywhere; color: var(--vscode-dropdown-foreground); background: var(--vscode-dropdown-background); border: 1px solid var(--edge); border-radius: 2px; }
.pick:not(:disabled)::after { content: ""; flex: none; width: 5px; height: 5px; margin: 5px 2px 0; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
.dims, .follow { display: flex; justify-content: space-between; align-items: center; gap: 8px; cursor: pointer; }
.tabs { display: flex; }
.tabs button { flex: 1 1 0; min-width: 0; padding: 5px 4px 6px; color: var(--vscode-panelTitle-inactiveForeground, var(--dim)); background: none; border: 0; border-bottom: 2px solid transparent; }
.tabs button:hover { color: var(--vscode-foreground); background: none; }
.tabs button[aria-selected=true] { color: var(--vscode-panelTitle-activeForeground, var(--vscode-foreground)); border-bottom-color: var(--vscode-panelTitle-activeBorder, var(--accent)); }
.tabs small { display: block; overflow: hidden; font-size: 0.88em; white-space: nowrap; text-overflow: ellipsis; color: var(--dim); }
.tabs .mine { color: var(--mine); }
.tools { display: grid; gap: 8px; padding: 9px 12px; justify-items: start; }
.tools input[type=search] { box-sizing: border-box; width: 100%; margin: 0; padding: 4px 7px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-contrastBorder, transparent)); border-radius: 2px; }
.tools input::placeholder { color: var(--vscode-input-placeholderForeground); }
.tools > .line { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 10px; width: 100%; }
.tools p { margin: 0; }
.advanced { display: flex; align-items: center; gap: 6px; }
.seg { display: inline-flex; border: 1px solid var(--edge); border-radius: 3px; overflow: hidden; }
.seg label { position: relative; display: block; padding: 2px 8px; color: var(--vscode-dropdown-foreground); background: var(--vscode-dropdown-background); cursor: pointer; }
.seg label + label { border-left: 1px solid var(--edge); }
.seg input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: inherit; }
.seg label:has(:checked) { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
.seg label:has(:focus-visible) { outline: 1px solid var(--vscode-focusBorder); outline-offset: -2px; }
.seg label:has(:disabled) { opacity: 0.55; cursor: default; }
.kw .seg label { padding: 1px 6px; font-size: 0.92em; }
body:not(.vscode-high-contrast) .kw .seg.auto label:has(:checked) { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 22%, transparent); }
.vscode-high-contrast .switch:checked, .vscode-high-contrast .seg label:has(:checked) { color: var(--vscode-sideBar-background); background: var(--vscode-foreground); }
.vscode-high-contrast .switch:checked::after { background: var(--vscode-sideBar-background); }
h3 { display: flex; align-items: center; gap: 7px; margin: 0; padding: 10px 12px 4px; font-size: 0.92em; font-weight: 600; color: var(--dim); }
h3 span { margin-left: auto; font-weight: 400; }
.dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--owner); }
.environment { --owner: var(--vscode-charts-blue); }
.material { --owner: var(--vscode-charts-purple); }
.scene { --owner: var(--vscode-charts-green); }
.kw { display: grid; grid-template-columns: 3px minmax(0, 1fr) auto; align-items: center; gap: 0 9px; min-height: 28px; padding: 1px 12px 1px 0; border-bottom: 1px solid var(--line); }
.kw:hover { background: var(--vscode-list-hoverBackground); }
.kw > i { align-self: stretch; }
.kw.on > i { background: var(--owner, var(--vscode-foreground)); }
.kw.changed > i { background: var(--mine); }
.kw small { display: block; overflow-wrap: anywhere; }
.kw select { max-width: 116px; }
.kw .value { max-width: 116px; font-family: var(--vscode-editor-font-family); }
.about-conditions { padding: 0 12px 6px; }
.name { padding: 2px 0; font-family: var(--vscode-editor-font-family); font-size: 0.94em; text-align: left; overflow-wrap: anywhere; color: var(--dim); background: none; border: 0; }
.on .name { color: var(--vscode-foreground); }
button.name:hover { background: none; text-decoration: underline; }
.choice { row-gap: 3px; padding-block: 4px; }
.choice > i { grid-row: 1 / 3; }
.choice .ones { grid-column: 2 / -1; }
.one { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0 7px; min-height: 22px; cursor: pointer; }
.one input, .option input { appearance: none; box-sizing: border-box; width: 13px; height: 13px; margin: 0; border: 1px solid var(--dim); border-radius: 50%; cursor: inherit; }
.one input:checked, .option input:checked { border: 4px solid var(--vscode-button-background, var(--vscode-foreground)); }
.option input { margin-top: 3px; }
.one .name { color: var(--dim); }
.one.on .name { font-weight: 600; color: var(--vscode-foreground); }
.one:has(:disabled) { cursor: default; }
.mine { color: var(--mine); }
.scope { border-top: 1px solid var(--line); }
.scope > summary { padding: 9px 12px 6px; font-size: 1em; color: var(--vscode-foreground); }
.place > summary { padding: 4px 12px 4px 38px; text-indent: -14px; font-size: 1em; font-weight: 400; color: var(--vscode-foreground); }
.place > summary:hover { background: var(--vscode-list-hoverBackground); }
.place > .row { padding-left: 38px; }
.scope .mine, .place .mine { font-size: 0.92em; font-weight: 400; }
.place .link { margin-left: 4px; font-size: 0.92em; overflow-wrap: anywhere; }
.brief { display: block; overflow: hidden; text-indent: 0; white-space: nowrap; text-overflow: ellipsis; color: var(--dim); }
.place[open] .brief { display: none; }
summary { padding: 9px 12px 3px; font-size: 0.92em; font-weight: 600; color: var(--dim); cursor: pointer; }
.row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 10px; min-height: 28px; padding: 1px 12px; }
.row label { overflow-wrap: anywhere; }
.row select { max-width: 132px; }
.row .change { grid-column: 1 / -1; display: flex; justify-content: space-between; gap: 10px; padding-bottom: 4px; font-size: 0.92em; color: var(--dim); }
.option { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: 0 8px; padding: 5px 12px; cursor: pointer; }
.option:hover { background: var(--vscode-list-hoverBackground); }
.option:has(:checked) { color: var(--vscode-list-inactiveSelectionForeground, inherit); background: var(--vscode-list-inactiveSelectionBackground); outline: 1px dotted var(--vscode-contrastActiveBorder, transparent); outline-offset: -1px; }
.option span { overflow-wrap: anywhere; }
.option .line { grid-column: 2 / -1; overflow-wrap: anywhere; }
.elsewhere { display: grid; gap: 4px; justify-items: start; padding: 10px 12px; border-bottom: 1px solid var(--line); }
.elsewhere p { margin: 0; overflow-wrap: anywhere; }
.elsewhere small { color: var(--dim); }
.elsewhere button { margin-top: 4px; padding: 4px 10px; border-radius: 2px; }
.actions { padding: 10px 12px; }
.actions button:not(.link), .output { padding: 4px 10px; border-radius: 2px; }
.projects { margin-top: 14px; border-top: 1px solid var(--line); }
.project { display: grid; gap: 3px; padding: 9px 12px; overflow-wrap: anywhere; }
`;

// The tab, the filter and the search are the page's own: they change what is
// seen, not what is previewed.
export const PANEL_SCRIPT = `
const seen = { tab: "keywords", show: "all" };
function see(key, value) {
  seen[key] = value;
  vscode.postMessage({ type: "set", key: "seen:" + key, value });
}
// Not kept: a search from an earlier window would hide keywords.
let sought = "";
function filter() {
  const find = sought.trim().toLowerCase();
  let any = false;
  for (const section of root.querySelectorAll("[data-section]")) {
    let count = 0;
    for (const row of section.querySelectorAll("[data-names]")) {
      row.hidden = !(row.dataset.names.toLowerCase().includes(find) && (seen.show === "all" || row.classList.contains(seen.show)));
      if (!row.hidden) count++;
    }
    section.hidden = !count;
    section.querySelector("[data-count]").textContent = count;
    any ||= count > 0;
  }
  const none = root.querySelector("[data-none]");
  if (none) none.hidden = any;
}
function show() {
  for (const tab of root.querySelectorAll("[role=tab]")) {
    const on = tab.id === "tab-" + seen.tab;
    tab.setAttribute("aria-selected", on);
    tab.tabIndex = on ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !on;
  }
}
let soughtSetting = "";
let onlyChanged = false;
// While settings are sought their sections are open, and go back afterwards.
function filterSettings() {
  const find = soughtSetting.trim().toLowerCase();
  const seeking = find !== "" || onlyChanged;
  let any = false;
  for (const row of root.querySelectorAll(".place [data-setting]")) {
    row.hidden = !row.dataset.setting.toLowerCase().includes(find) || (onlyChanged && !row.classList.contains("changed"));
    any ||= !row.hidden;
  }
  for (const section of root.querySelectorAll("details.scope, details.place")) {
    section.hidden = seeking && !section.querySelector("[data-setting]:not([hidden])");
    if (seeking) section.dataset.unkept = "";
    else if (section.dataset.unkept === undefined) continue;
    else delete section.dataset.unkept;
    section.open = seeking || (kept.open[section.dataset.key] ?? section.classList.contains("scope"));
  }
  const none = root.querySelector("[data-no-setting]");
  if (none) none.hidden = any || !seeking;
}
drawn = () => {
  Object.assign(seen, kept.state);
  const find = root.querySelector("[data-find]");
  if (find) find.value = sought;
  const findSetting = root.querySelector("[data-find-setting]");
  if (findSetting) {
    findSetting.value = soughtSetting;
    root.querySelector("[data-only-changed]").checked = onlyChanged;
    filterSettings();
  }
  for (const choice of root.querySelectorAll("[data-show]")) choice.checked = choice.value === seen.show;
  show();
  filter();
};
root.addEventListener("input", ({ target }) => {
  if ("findSetting" in target.dataset || "onlyChanged" in target.dataset) {
    if (target.type === "checkbox") onlyChanged = target.checked;
    else soughtSetting = target.value;
    return filterSettings();
  }
  if ("find" in target.dataset) sought = target.value;
  else if ("show" in target.dataset) see("show", target.value);
  else return;
  filter();
});
function choose(tab) {
  see("tab", tab.id.slice(4));
  show();
  document.scrollingElement.scrollTop = 0;
}
root.addEventListener("click", ({ target }) => {
  const tab = target.closest("[role=tab]");
  if (tab) choose(tab);
});
root.addEventListener("keydown", (event) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step || event.target.getAttribute("role") !== "tab") return;
  const tabs = [...root.querySelectorAll("[role=tab]")];
  const next = tabs[(tabs.indexOf(event.target) + step + tabs.length) % tabs.length];
  choose(next);
  next.focus();
  event.preventDefault();
});
`;

/** A name breaks after an underscore, not in a word. */
const breakable = (name: string) => h(name).replace(/(?<=[^_])_(?=.)/g, "_<wbr>");

function elsewhereHtml(place: Elsewhere): string {
  const { title, about } = elsewhereText(place);
  return `<section class="elsewhere"><p>${h(title)}</p><small>${h(about)}</small><button data-action="openFileProject" title="${h(place.root)}">${h(l10n.t("Open Project in New Window"))}</button></section>`;
}

export function panelHtml(panel: Panel): string {
  const { projects, shader } = panel;
  const footer = projects?.length ? `<footer class="projects">${projects.map((project) => projectHtml(project, panel.indexes.get(project.root), panel.connections.get(project.root))).join("")}</footer>` : "";
  const elsewhere = panel.elsewhere ? elsewhereHtml(panel.elsewhere) : "";
  if (!shader) {
    if (!projects) return "";
    if (elsewhere) return `${elsewhere}${footer}`;
    const text = projects.length ? l10n.t("Open a shader file to see its keywords, environment and material.")
      : l10n.t("Open the folder of a Unity project, or any folder with shader files, to analyze its shaders.");
    return `<p class="note">${h(text)}</p>${projects.length ? "" : `<p class="actions"><button data-action="openFolder">${h(l10n.t("Open Folder"))}</button></p>`}${footer}`;
  }
  const { context, live } = shader;
  const tab = (id: string, title: string, about: string, changed = false) =>
    `<button role="tab" id="tab-${id}" aria-controls="panel-${id}">${h(title)}<small${changed ? ' class="mine"' : ""}>${h(about)}</small></button>`;
  const body = (id: string, html: string) => `<section role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}">${html}</section>`;
  const on = context.keywords.filter(({ applied }) => applied.value !== null).length;
  const { material } = context;
  return [
    elsewhere,
    `<header class="head">${aboutHtml(shader, panel)}<div class="tabs" role="tablist">`,
    tab("keywords", l10n.t("Keywords"), l10n.t("{0} on", on), context.selections.length > 0 || context.conditions.some(({ given }) => given !== null)),
    tab("environment", l10n.t("Environment"), context.environment.length ? l10n.t("{0}, changed", qualityText(context)) : qualityText(context), context.environment.length > 0),
    tab("material", l10n.t("Material"), !material ? l10n.t("None") : material.follow === "applied" ? l10n.t("{0}, selected in Unity", materialName(material)) : materialName(material)),
    "</div></header>",
    body("keywords", keywordsHtml(panel, context, live)),
    body("environment", panel.environment ? environmentHtml(panel.environment, context, live) : ""),
    body("material", materialHtml(panel.materials, context, live, panel.connections.get(context.project.root))),
    footer,
  ].join("");
}

function aboutHtml({ context, live, status }: NonNullable<Panel["shader"]>, { dims, problems, indexes }: Panel): string {
  const { file, shader, pass, host, project } = context;
  // Only a pass is chosen: a program without passes hosts a header as a whole.
  const choosable = live && (shader === null || previewedShader(context) !== null) && (host !== null || shader === null || /\.shader$/i.test(file));
  const about = host === null ? l10n.t("Pass at the cursor") : host === "chosen" ? l10n.t("Pass, chosen")
    : host === "assumed" ? l10n.t("Pass, assumed to include this file")
    : host === "entered" ? l10n.t("Pass, of the shader you came from") : host === "auto" ? l10n.t("Pass, picked automatically")
    : l10n.t("Pass, picked automatically: the chosen one no longer includes this file");
  const passText = pass ?? l10n.t("No pass");
  const index = indexes.get(project.root)?.state;
  // Until the index is ready, a shader that includes the header can still be found.
  const alone = shader === null && isShaderHeader(file) && (index === "ready" || index === "off" || index === "failed" || project.standalone !== undefined);
  return `<div class="about"><div><strong title="${h(`${file}\n${project.root}`)}">${h(fileName(file))}</strong></div>
${live ? "" : `<small>${h(l10n.t("last shader, locked while another file is edited"))}</small>`}
${status.map(({ kind, label, description, tooltip, action }) => `<button class="link state ${STATUS_CLASSES[kind]}" data-action="${action}" title="${h(tooltip ?? label)}"><i aria-hidden="true">${STATUS_ICONS[kind]}</i><span>${h(label)}${
    description ? ` <small>· ${h(description)}</small>` : ""}</span>${action === "variants" ? `<span class="open">${h(l10n.t("Variants"))}</span>` : ""}</button>`).join("")}
<button class="pick" data-action="pickPass" title="${h(shader === null ? about : `${about}\n${shader}`)}"${attribute("disabled", !choosable)}><span>${
  shader === null ? h(l10n.t("No host shader")) : `${shader === file ? "" : `<small>${h(fileName(shader))} ›</small> `}${h(host === "assumed" ? l10n.t("{0} (assumed)", passText) : passText)}`}</span></button>
${alone ? `<small>${h(l10n.t("No shader is known to include this file, so names that only the shader declares cannot be checked."))}</small>${
  choosable && !project.standalone ? link("pickPass", l10n.t("Check it in a pass you choose…")) : ""}` : ""}
${host === "chosen-unavailable" ? `<small class="warn">${h(about)}</small>` : ""}
<label class="dims" title="${h(l10n.t("Show the code that is not compiled with these keywords dimmed. This does not change the analysis."))}">${h(l10n.t("Dim inactive code"))} ${
  switchHtml("dims", l10n.t("Dim inactive code"), dims, false)}</label>
<label class="dims" title="${h(l10n.t("Off hides the errors and warnings of this extension until this window is reloaded. The setting unityShader.diagnostics.enabled hides them for good."))}">${h(l10n.t("Show errors and warnings"))} ${
  switchHtml("problems", l10n.t("Show errors and warnings"), problems, false)}</label>
${button("preprocessed", l10n.t("Open Preprocessed Output"), { className: "output" })}</div>`;
}

/** What the names of a group start with, up to an underscore, when it says anything. */
function commonStart(names: string[]): string {
  let start = names[0];
  while (!names.every((name) => name.startsWith(start))) start = start.slice(0, -1);
  if (!names.includes(start)) start = start.slice(0, start.lastIndexOf("_") + 1);
  return start.replace(/_/g, "") ? start : "";
}

/** The names the file's own conditions test, which no pass has as a keyword. Those the code defines have no control: its #define decides. */
function conditionsHtml({ file, conditions }: ShaderContext, live: boolean): string {
  if (!conditions.length) return "";
  const settable = conditions.filter(({ defined }) => !defined);
  const defined = conditions.filter((condition) => condition.defined);
  const given = conditions.filter((condition) => condition.given !== null).length;
  const rows = settable.map((condition) => {
    const { name, toggle, given: value, passes } = condition;
    const key = `define:${name}`;
    const control = toggle && (value === null || value === "1") && condition.fallback === null ? switchHtml(key, name, value !== null, !live)
      : `<select data-key="${h(key)}" aria-label="${h(name)}"${attribute("disabled", !live)}>${options([["", unsetText(condition)],
        ...offeredValues(condition).map((each) => [`=${each}`, valueText(each)] as const), [ENTER, l10n.t("Enter a value…")]], value === null ? "" : `=${value}`)}</select>`;
    const from = value !== null || !live ? "" : passes.slice(0, 2).map((pass, at) =>
      `<small>${link("definingPass", l10n.t("Defined in {0}", passText(pass, file)), { key: `${at} ${name}`, title: l10n.t("Show the file in that pass") })}</small>`).join("");
    const title = condition.ranges.length ? "" : l10n.t("The file no longer tests this name.");
    return rowHtml([name], { on: value !== null, changed: value !== null }, nameHtml(name, undefined, title) + from, control);
  });
  const fixed = defined.map(({ name, defined: by }) => rowHtml([name], { on: true, changed: false },
    by!.uri ? `<button class="name" data-action="definition" data-key="${h(`define:${name}`)}" title="${h(`#define ${name} ${by!.value}\n${by!.fileId}:${by!.line + 1}`)}">${breakable(name)}</button>` : nameHtml(name, undefined, ""),
    `<small class="value">${h(valueText(by!.value))}</small>`));
  return `<div data-section><h3>${h(l10n.t("Conditions in this file"))}<span data-count>${conditions.length}</span></h3>
<p class="note about-conditions">${h(l10n.t("Preview only: a value counts while this file is shown, not in other files or in the checks on save."))}${
  given && live ? ` ${link("resetConditions", l10n.t("Undo changes ({0})", given), { mine: true })}` : ""}</p>${rows.join("")}${
  fixed.length ? `<details data-key="defined-conditions"${attribute("open", !rows.length)}><summary>${h(l10n.t("Defined by the code ({0})", fixed.length))}</summary>${fixed.join("")}</details>` : ""}</div>`;
}

function keywordsHtml({ catalog, advanced }: Panel, context: ShaderContext, live: boolean): string {
  const { keywords, selections } = context;
  const locked = !live || previewedShader(context) === null;
  const show = (value: string, text: string) => `<label><input type="radio" name="show" data-show value="${value}">${h(text)}</label>`;
  const head = `<div class="tools"><input type="search" id="find" data-find placeholder="${h(l10n.t("Find a keyword"))}" aria-label="${h(l10n.t("Find a keyword"))}">
<div class="line"><span class="seg" role="radiogroup" aria-label="${h(l10n.t("Keywords to list"))}">${show("all", l10n.t("All"))}${show("on", l10n.t("On"))}${show("changed", l10n.t("Changed"))}</span>
<label class="advanced" title="${h(l10n.t("List every keyword by its name, also those the pass does not declare"))}">${h(l10n.t("Advanced"))} ${switchHtml("advanced", l10n.t("Advanced"), advanced, false)}</label></div>
${selections.length && live ? link("resetKeywords", l10n.t("Undo changes ({0})", selections.length), { mine: true }) : ""}</div>`;
  const section = (title: string, rows: string[], owner = "") => (rows.length
    ? `<div data-section class="${owner}"><h3>${owner && '<i class="dot"></i>'}${h(title)}<span data-count>${rows.length}</span></h3>${rows.join("")}</div>` : "");
  const none = `<p class="note" data-none hidden>${h(keywords.length || advanced ? l10n.t("No keyword matches.") : l10n.t("This pass declares no keywords."))}</p>`;
  const noOwner = previewedShader(context) === null ? `<p class="note">${h(l10n.t("No .shader hosts this file, so it has no material or keywords to preview."))}</p>` : "";
  const declared = new Set(keywords.flatMap(keywordsOf));
  const conditions = conditionsHtml(context, live);

  if (advanced && catalog) {
    const known = new Set(catalog.sections.flatMap(({ names }) => names));
    const own = [...new Set([...declared, ...selections.flatMap((selection) => selection.options)])].filter((name) => !known.has(name));
    // Each choice is a row where its first keyword is listed.
    // A preview from another pass has the names of a group this one does not declare.
    const choices = choicesOf([...own, ...known], keywords, [...catalog.choices, ...selections.map((selection) => selection.options)]);
    const rows = (names: readonly string[]) => names.flatMap((name) => choices.filter((choice) => choice.names[0] === name))
      .map((choice) => choiceRow(choice, selections, catalog.undeclared, locked));
    return [head, noOwner, conditions, section(l10n.t("Only in this shader"), rows(own)), ...catalog.sections.map(({ id, names }) => section(keywordSection(id), rows(names))), none].join("");
  }
  const owners: [KeywordOwner, string][] = [["environment", l10n.t("Rendering environment")], ["material", l10n.t("Material")], ["scene", l10n.t("Object and scene")]];
  const others = selections.filter((selection) => !selection.options.some((option) => declared.has(option)));
  return [head, noOwner, conditions,
    ...owners.map(([owner, title]) => section(title, keywords.filter((group) => group.owner === owner).map((group) => groupRow(group, context, locked)), owner)),
    section(l10n.t("Not declared by this pass"), others.map((selection) => otherRow(selection, catalog, locked))), none].join("");
}

function groupTooltip(group: KeywordGroupContext, material: ShaderContext["material"]): string {
  const { directive, options: values, declared, base, applied, previewed } = group;
  const single = keywordsOf(group).length === 1;
  return [
    `#pragma ${directive} ${values.join(" ")}`,
    `${declared.fileId}:${declared.line + 1}`,
    keywordValueText(applied, material, single),
    previewed && l10n.t("Without the preview: {0}", keywordValueText(base, material, single)),
    applied.displaced.length > 0 && l10n.t("Also turned on but not used, since the group takes the first one: {0}", applied.displaced.join(", ")),
  ].filter(Boolean).join("\n");
}

const nameHtml = (name: string, group: KeywordGroupContext | undefined, title: string) => (group?.declared.uri
  ? `<button class="name" data-action="declaration" data-key="${h(group.options.join(" "))}" title="${h(title)}">${breakable(name)}</button>`
  : `<span class="name" title="${h(title)}">${breakable(name)}</span>`);

const rowHtml = (names: string[], { on, changed }: { on: boolean; changed: boolean }, about: string, control: string) =>
  `<div class="${["kw", on && "on", changed && "changed"].filter(Boolean).join(" ")}" data-names="${h(names.join(" "))}"><i></i><div>${about}</div>${control}</div>`;

function groupRow(group: PassKeywordGroup, context: ShaderContext, locked: boolean): string {
  const names = keywordsOf(group);
  const { applied, base, previewed } = group;
  const start = names.length > 1 ? commonStart(names) : "";
  const title = names.length === 1 ? names[0] : start.replace(/_$/, "") || names.join(" · ");
  const short = (name: string | null) => (name === null ? keywordText(null) : names.length === 1 || name === start ? l10n.t("On") : name.slice(start.length).replace(/^_/, ""));
  const key = `group:${group.options.join(" ")}`;
  const disabled = locked || !changeable(group);
  const control = names.length === 1 ? switchHtml(key, title, applied.value !== null, disabled)
    : `<select data-key="${h(key)}" aria-label="${h(title)}"${attribute("disabled", disabled)}>${options([...(canBeOff(group) ? [["", short(null)] as const] : []), ...names.map((name) => [name, short(name)] as const)], applied.value ?? "")}</select>`;
  const change = previewed ? `<small>${h(l10n.t("Originally {0}", short(base.value)))} ${locked ? "" : link("revertKeywords", l10n.t("Revert"), { key: names.join(" "), mine: true, title: l10n.t("Revert {0}", title) })}</small>` : "";
  const reason = previewed ? null : reasonText(group, context, names.length === 1);
  const about = reason === null ? change : `<small title="${h(reason.full)}">${h(reason.short)}</small>`;
  return rowHtml(names, { on: applied.value !== null, changed: previewed }, nameHtml(title, group, groupTooltip(group, context.material)) + about, control);
}

function otherRow({ options: names, value }: KeywordSelection, catalog: KeywordCatalog | null, locked: boolean): string {
  const applies = names.some((name) => catalog?.undeclared.includes(name));
  const title = applies ? "" : l10n.t("These previewed keywords do nothing here. They apply in the passes that declare them.");
  return rowHtml(names, { on: value !== null, changed: true }, `${nameHtml(value ?? names.join(" · "), undefined, title)}<small>${h(value === null ? keywordText(null) : l10n.t("On"))}</small>`,
    locked ? "" : link("revertKeywords", l10n.t("Revert"), { key: names.join(" "), mine: true, title: l10n.t("Revert {0}", value ?? names.join(", ")) }));
}

/** Keywords of which a pass uses one at a time, or one by itself. `group`: the pass declares them so. */
type KeywordChoice = { names: string[]; group?: KeywordGroupContext };

/** The names as the choices they make: the groups of the pass, then the other `choices`. A group also has what its choice has beyond it. */
function choicesOf(names: string[], groups: KeywordGroupContext[], choices: readonly (readonly string[])[]): KeywordChoice[] {
  const listed = new Set(groups.flatMap(keywordsOf));
  const rest = (among: readonly string[]) => among.filter((name) => !listed.has(name) && listed.add(name));
  const declared = groups.map((group) => {
    const own = keywordsOf(group);
    return { names: [...own, ...rest(choices.find((choice) => choice.some((name) => own.includes(name))) ?? [])], group };
  });
  return [...declared, ...names.map((name) => ({ names: rest(choices.find((choice) => choice.includes(name)) ?? [name]) })).filter((choice) => choice.names.length)];
}

/** A choice in the advanced list. Automatic leaves it to the environment and the material. `undeclared`: names that need no declaration. */
function choiceRow({ names, group }: KeywordChoice, selections: KeywordSelection[], undeclared: readonly string[], locked: boolean): string {
  const picks = selections.filter((selection) => selection.options.some((option) => names.includes(option)));
  const picked = picks.find(({ value }) => value !== null && names.includes(value))?.value ?? null;
  const state = picked ?? (picks.length ? OFF : AUTOMATIC);
  const applies = (name: string) => group?.options.includes(name) || undeclared.includes(name);
  const used = group?.applied.value ?? (picked !== null && undeclared.includes(picked) ? picked : null);
  const start = names.length > 1 ? commonStart(names).replace(/_$/, "") || `${names[0]} …` : names[0];
  const key = `one:${names.join(" ")}`;
  const radio = (value: string) =>
    `<input type="radio" name="${h(key)}" data-key="${h(key)}" value="${h(value)}"${attribute("checked", state === value)}${attribute("disabled", locked || (group !== undefined && !changeable(group)))}>`;
  const choice = (value: string, text: string) => `<label>${radio(value)}${h(text)}</label>`;
  const title = group ? `#pragma ${group.directive} ${group.options.join(" ")}\n${group.declared.fileId}:${group.declared.line + 1}` : names.join("\n");
  const about = !names.some(applies) ? l10n.t("not declared") : names.length > 1 ? l10n.t("one at a time") : "";
  const off = !group || canBeOff(group) ? choice(OFF, l10n.t("Off")) : "";
  const buttons = `<span class="seg${state === AUTOMATIC ? " auto" : ""}">${choice(AUTOMATIC, l10n.t("Auto"))}${names.length === 1 ? choice(names[0], l10n.t("On")) : ""}${off}</span>`;
  const ones = names.length === 1 ? "" : `<div class="ones">${names.map((name) => {
    const small = !names.some(applies) ? "" : !applies(name) ? l10n.t("not declared") : name === used && state === AUTOMATIC ? l10n.t("in use") : "";
    return `<label class="one${name === used ? " on" : ""}">${radio(name)}<span class="name">${breakable(name)}</span>${small && `<small>${h(small)}</small>`}</label>`;
  }).join("")}</div>`;
  const classes = ["kw", ones && "choice", used !== null && "on", picks.length && "changed", group?.owner].filter(Boolean).join(" ");
  return `<div class="${classes}" data-names="${h(names.join(" "))}" role="radiogroup" aria-label="${h(start)}"><i></i><div>${nameHtml(start, group, title)}${about && `<small>${h(about)}</small>`}</div>${buttons}${ones}</div>`;
}

/** A line of a list where one is chosen. `lines`: what is said under its name; `end`: HTML at its right. */
const optionHtml = (key: string, value: string, name: string, lines: string[], { chosen, live, end = "" }: { chosen: boolean; live: boolean; end?: string }) =>
  `<label class="option"><input type="radio" name="${key}" data-key="${key}" value="${h(value)}"${attribute("checked", chosen)}${attribute("disabled", !live)}>
<span>${name}</span>${end}${lines.map((line) => `<small class="line">${line}</small>`).join("")}</label>`;

function changedText(fields: EnvironmentFormField[]): string {
  const changed = fields.filter(({ previewed }) => previewed).length;
  return changed ? ` <span class="mine">${h(l10n.t("{0} changed", changed))}</span>` : "";
}

function environmentHtml({ form, projectRoot }: NonNullable<Panel["environment"]>, context: ShaderContext, live: boolean): string {
  const { quality, platform, qualityLevels, sections } = form;
  const changed = context.environment.some(({ key }) => key !== "quality" && key !== "platform");
  const level = ({ name, summary }: EnvironmentForm["qualityLevels"][number]) => {
    const chosen = name === quality.applied;
    const about = !summary ? [l10n.t("without URP")] : [
      summary.renderingPath,
      !summary.shadowCascades ? l10n.t("No main light shadows")
        : summary.softShadows ? l10n.t("Shadow cascades: {0}, soft", summary.shadowCascades) : l10n.t("Shadow cascades: {0}", summary.shadowCascades),
      summary.ssao ? l10n.t("SSAO on") : l10n.t("SSAO off"),
    ];
    return optionHtml("quality", name, `${h(name)}${chosen && changed ? ` <span class="mine">${h(l10n.t("changed"))}</span>` : ""}`, [h(about.join(" · "))],
      { chosen, live, end: name === quality.base ? `<small>${h(l10n.t("the project's"))}</small>` : "" });
  };
  const row = ({ key, label, options: values, base, applied, previewed, saved, unknown }: EnvironmentFormField, title = "") => {
    const name = label ?? sceneLabel(key);
    const id = `value-${key}`;
    const control = values ? `<select id="${id}" data-key="${key}"${attribute("disabled", !live)}>${options(values, applied)}</select>` : switchHtml(key, name, applied === true, !live, id);
    const textOf = (given: typeof base) => values?.find(([value]) => value === given)?.[1] ?? environmentValueText(given);
    const baseText = textOf(base);
    const about = [
      ...(saved === undefined ? [] : [l10n.t("Not saved in Unity, the file has {0}", textOf(saved))]),
      ...(unknown ? [l10n.t("The project's URP has no setting of a name that is known")] : []),
    ].map((text) => `<span class="change">${h(text)}</span>`).join("");
    const change = !previewed ? "" : `<span class="change"><span>${h(l10n.t("Originally {0}", baseText))}</span>${
      live ? link("revert", l10n.t("Revert"), { key, mine: true, title: l10n.t("Revert {0}", name) }) : ""}</span>`;
    return `<div class="row${previewed ? " changed" : ""}" data-setting="${h(name)}"><label for="${id}"${previewed ? ' class="mine"' : ""}${title && ` title="${h(title)}"`}>${h(name)}</label>${control}${about}${change}</div>`;
  };
  const where = l10n.t("Changes apply to the whole project {0}.", projectName(projectRoot));
  const notes = [
    ...(context.rendering.connected ? [l10n.t("The values are those Unity has now, saved or not.")] : []),
    ...context.project.unmeasured.map(({ product, version, used }) => l10n.t("{0} {1} is not measured yet: the rules of {0} {2} are used.", product, version, used)),
  ];
  const place = ({ id, title, fields, brief, file }: EnvironmentFormSection) => `<details class="place" data-key="section:${id}"><summary>${h(title ?? sceneLabel(id))}${
    file ? link("environmentFile", fileName(file.id).replace(/\.asset$/, ""), { key: id, title: l10n.t("Open {0}", file.id) }) : ""}${changedText(fields)}<small class="brief">${
    h(briefText(brief) || l10n.t("None"))}</small></summary>${fields.map((field) => row(field)).join("")}</details>`;
  const scope = (id: EnvironmentFormSection["scope"], title: string) => {
    const places = sections.filter((section) => section.scope === id && section.fields.length);
    return places.length ? `<details class="scope" data-key="scope:${id}" open><summary>${h(title)}${changedText(places.flatMap(({ fields }) => fields))}</summary>${places.map(place).join("")}</details>` : "";
  };
  const find = l10n.t("Find a setting");
  return [
    notes.length ? `<p class="note">${notes.map(h).join("<br>")}</p>` : "",
    row({ ...platform, label: null, options: form.platforms.map((id) => [id, id]) }, platformSource(context)),
    ...sections.filter((section) => section.scope === "platform").flatMap(({ fields }) => fields.map((field) => row(field))),
    qualityLevels.length ? `<h3>${h(l10n.t("Quality level"))}</h3><div role="radiogroup" aria-label="${h(l10n.t("Quality level"))}">${qualityLevels.map(level).join("")}</div>` : "",
    `<p class="note">${h(l10n.t("Quality level: {0}, {1}", qualityText(context), qualitySource(context)))}<br>${h(where)}</p>`,
    `<div class="tools"><input type="search" id="find-setting" data-find-setting placeholder="${h(find)}" aria-label="${h(find)}">
<div class="line"><label class="advanced">${h(l10n.t("Changed only"))} <input type="checkbox" role="switch" class="switch" data-only-changed></label>${
  context.environment.length && live ? link("resetEnvironment", l10n.t("Undo changes ({0})", context.environment.length), { mine: true }) : ""}</div></div>`,
    scope("level", l10n.t("Quality level · {0}", qualityText(context))),
    sections.some((section) => section.scope === "level" && section.fields.length) ? ""
      : `<p class="note">${h(l10n.t("The project does not use URP: only the Player settings change its shaders."))}</p>`,
    scope("project", l10n.t("The whole project")),
    scope("scene", l10n.t("Scene and camera, assumed")),
    `<p class="note" data-no-setting hidden>${h(l10n.t("No setting matches."))}</p>`,
  ].join("");
}

function materialHtml(sections: MaterialSection[], context: ShaderContext, live: boolean, connection: UnityConnection["state"] | undefined): string {
  const { material } = context;
  if (!material) return `<p class="note">${h(l10n.t("No .shader hosts this file, so it has no material or keywords to preview."))}</p>`;
  const notice = followNotice(material);
  // Without the Unity package there is no selection to follow.
  const follow = connection === undefined || (connection === "absent" && material.follow === null) ? "" : `<label class="follow" title="${
    h(l10n.t("Show the shader with the material selected in Unity, also before it is saved. Choosing a material here ends it."))}">${h(l10n.t("Follow the selection in Unity"))} ${
    switchHtml("follow", l10n.t("Follow the selection in Unity"), material.follow !== null, !live)}</label>${
    notice === null ? "" : `<p class="note">${h(l10n.t("{0}. The material chosen below is used.", notice))}</p>`}`;
  const applied = materialKey(material.slot);
  const listed = sections.some(({ choices }) => choices.some(({ slot }) => materialKey(slot) === applied));
  // The index can be away while its material is still applied.
  const all: MaterialSection[] = listed ? sections : [{ title: null, choices: [{ label: materialName(material), description: "", slot: material.slot }] }, ...sections];
  return follow + all.map(({ title, choices }) => `${title === null ? "" : `<h3>${h(title)}</h3>`}${choices.length ? "" : `<p class="note">${h(l10n.t("The shader index is not ready"))}: ${h(l10n.t("project materials are listed once it is"))}</p>`}${
    choices.map(({ label, description, slot }) => {
      const key = materialKey(slot);
      const chosen = key === applied;
      const about = chosen ? [materialOrigin(material) || description, material.keywords.join(" ")] : [description];
      return optionHtml("material", key, h(label), about.filter(Boolean).map(breakable),
        { chosen, live, end: slot.kind === "saved" && live ? link("deletePreset", l10n.t("Delete"), { key: slot.id, title: l10n.t("Delete this preset") })
          : slot.kind === "project" && chosen && connection === "connected" && material.follow !== "applied" ? link("selectInUnity", l10n.t("Select in Unity"), { title: l10n.t("Select this material in the Unity editor") }) : "" });
    }).join("")}`).join("")
    + (live ? `<p class="actions"><button data-action="savePreset">${h(l10n.t("Save these keywords…"))}</button></p><p class="actions">${
      link("importPresets", l10n.t("Import saved keywords…"))} ${sections.some(({ choices }) => choices.some(({ slot }) => slot.kind === "saved")) ? link("exportPresets", l10n.t("Export…")) : ""}</p>` : "");
}

function projectHtml(project: UnityProject, status: IndexStatus | undefined, connection: UnityConnection["state"] | undefined): string {
  const { root, editorVersion, editorPath, packages, rendering, standalone, indexEnabled } = project;
  const versions = versionsText({ root, editorVersion, editorFound: editorPath !== null, urpVersion: urpVersion(packages), standalone: standalone !== undefined });
  const warnings = projectWarnings(editorVersion, editorPath !== null, standalone ? null : rendering.notice, standalone !== undefined);
  const warned = warnings.map((text) => (text.includes("unityShader.editorPath")
    ? `<button class="link warn" data-action="setting" data-key="unityShader.editorPath">⚠ ${h(text)}</button>` : `<small class="warn">⚠ ${h(text)}</small>`)).join("");
  const about = standalone
    ? `<small title="${h(l10n.t("Open the folder of a Unity project to search all of its files and use its settings and materials."))}">${h(l10n.t("folder outside a Unity project"))}: ${h(l10n.t("No index and no materials"))}</small>${link("pickUnityVersion", `${versions} · ${
      standalone.unityVersion === "auto" ? editorPath ? l10n.t("the newest one installed") : l10n.t("no supported Unity editor found")
        : standalone.unityVersion === "none" || editorPath ? l10n.t("chosen") : l10n.t("chosen, not installed")}`, { key: root, title: l10n.t("Choose Unity version") })}`
    : `<small>${h(versions)}</small>${indexHtml(root, indexEnabled === false, status)}${connectionHtml(connection)}`;
  return `<div class="project" data-project="${h(root)}"><span title="${h([root, editorPath].filter(Boolean).join("\n"))}">${h(projectName(root))}</span>${about}${warned}</div>`;
}

function connectionHtml(state: UnityConnection["state"] | undefined): string {
  switch (state) {
    case undefined: return "";
    case "absent": return link("connectUnity", l10n.t("Connect Unity…"), { title: l10n.t("Show the editor's settings, selected material and compile errors here") });
    case "closed": return `<small title="${h(l10n.t("Open the project in Unity. In Preferences > Shader IntelliSense, “Send state to VS Code” must be on."))}">${h(l10n.t("Not connected to Unity"))}</small>`;
    case "connected": return `<small>${h(l10n.t("Connected to Unity"))}</small>`;
    case "update": return `<button class="link warn" data-action="connectUnity">⚠ ${h(l10n.t("The package in Unity has another version than this extension"))}</button>`;
  }
}

function indexHtml(root: string, off: boolean, status: IndexStatus | undefined): string {
  if (off || status?.state === "off") return link("setting", l10n.t("Shader index off"), { key: "unityShader.index.enabled", title: l10n.t("Open the setting unityShader.index.enabled") });
  if (status?.state === "failed") return `<small class="error">⚠ ${h([indexLabel(status), status.error].filter(Boolean).join(": "))}</small>${link("retryIndex", l10n.t("Try again"), { key: root })}`;
  const label = !status ? l10n.t("Indexing shaders") : status.state === "ready" && status.total !== null ? `${indexLabel(status)}, ${l10n.t("{0} files", status.total)}` : indexLabel(status);
  return link("resources", label, { title: l10n.t("Show what the index and the server use") });
}
