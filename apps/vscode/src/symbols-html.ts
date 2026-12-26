// How the symbol explorer looks: a search, its rows, and the name that is
// chosen. It changes nothing.
import { l10n } from "vscode";
import type { FoundSymbol, IndexStatus, SymbolDetail, SymbolKind, SymbolSearch, UnityProject } from "@clerin/shader-language-server/protocol";
import { buttonsOf, link, options } from "./controls";
import { programText } from "./graph-html";
import { indexLabel } from "./index-status";
import { fileName, pathText, projectName } from "./labels";
import { escapeHtml as h } from "./page";

/** A row of the list: a name with what it is. */
export type SymbolKey = { name: string; kind: SymbolKind };
export type SymbolsView = {
  query: string;
  places: string[];
  kinds: SymbolKind[];
  selected: SymbolKey | null;
  byKind: boolean;
  /** Null until the server answered. */
  projects: UnityProject[] | null;
  project: UnityProject | null;
  /** The root of the project the user chose. Otherwise it is that of the shader last edited. */
  chosen: string | null;
  index: IndexStatus | undefined;
  /** The last answer; null before the first. */
  found: SymbolSearch | null;
  /** Of the name in `selected`, or of the one before it while its answer is on its way. */
  detail: (SymbolDetail & { name: string }) | null;
  /** Whether it can be opened in a tab of its own. It is in the dashboard then, which has the choice of the project. */
  detachable: boolean;
};

const MAX_DEFINITIONS = 30;

export const SYMBOLS_STYLE = `
body:has([data-view="symbols"]) { box-sizing: border-box; height: 100vh; overflow: hidden; }
#root:has([data-view="symbols"]) { display: flex; flex-direction: column; height: 100%; }
.symbols-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 8px 24px; border-bottom: 1px solid var(--line); }
.symbols-head input { box-sizing: border-box; flex: 1 1 260px; max-width: 460px; min-width: 0; margin: 0; padding: 4px 8px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); border-radius: 2px; }
.symbols-head input::placeholder { color: var(--vscode-input-placeholderForeground); }
.symbols-head select { max-width: 200px; padding: 4px; }
.symbols-head button, .symbols button:not(.link, .symbol) { padding: 4px 10px; border-radius: 2px; }
.symbols-head button[aria-pressed="true"] { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
.symbols-filters { display: flex; flex-wrap: wrap; gap: 6px; flex-basis: 100%; align-items: center; }
.symbols-filters .gone { text-decoration: line-through; }
.symbols { flex: 1; display: grid; grid-template-columns: minmax(240px, 5fr) minmax(0, 8fr); min-height: 0; }
.symbols p { margin: 6px 0; overflow-wrap: anywhere; }
.symbols-list { overflow: auto; padding: 10px 8px 24px; border-right: 1px solid var(--line); }
.symbols-list > p, .symbols-list h3 { margin: 4px 12px 6px; }
.symbols-list h3 { display: flex; gap: 10px; margin-top: 14px; font-size: 1em; font-weight: 600; }
.symbol { display: block; width: 100%; padding: 6px 12px; text-align: left; color: var(--vscode-foreground); background: none; border: 0; border-radius: 3px; }
.symbol:hover { background: var(--vscode-list-hoverBackground); }
.symbol[aria-current] { color: var(--vscode-list-activeSelectionForeground); background: var(--vscode-list-activeSelectionBackground); }
.symbol[aria-current] small { color: inherit; }
.symbol span { display: flex; gap: 10px; align-items: baseline; }
.symbol span small { flex: none; margin-left: auto; }
.symbol small { color: var(--dim); }
.symbol > small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.symbols code { min-width: 0; font-family: var(--vscode-editor-font-family); overflow-wrap: anywhere; white-space: pre-wrap; }
.symbol code { color: var(--kind); }
.symbol[aria-current] code { color: inherit; }
.function { --kind: var(--vscode-symbolIcon-functionForeground); }
.struct, .typedef { --kind: var(--vscode-symbolIcon-structForeground); }
.macro { --kind: var(--vscode-symbolIcon-constantForeground); }
.variable, .cbuffer { --kind: var(--vscode-symbolIcon-variableForeground); }
.keyword { --kind: var(--vscode-symbolIcon-keywordForeground); }
.symbols-detail { overflow: auto; padding: 18px 24px 32px; }
.symbols-detail.old { opacity: 0.6; }
.symbols-detail h2 { margin: 0 0 4px; font-family: var(--vscode-editor-font-family); font-size: 1.45em; font-weight: 600; overflow-wrap: anywhere; }
.symbols-detail h3 { margin: 20px 0 8px; font-size: 1.05em; font-weight: 600; }
.symbols-detail .about, .definition .comment { white-space: pre-line; }
.definition { margin: 0 0 8px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 3px; background: var(--vscode-editorWidget-background); }
.definition p { margin: 4px 0 0; }
.definition .link { margin-right: 14px; }
.definition small { color: var(--dim); }
@media (max-width: 720px) {
  .symbols-head { padding: 8px 12px; }
  .symbols { grid-template: minmax(0, 2fr) minmax(0, 3fr) / minmax(0, 1fr); }
  .symbols-list { border-right: 0; border-bottom: 1px solid var(--line); }
  .symbols-detail { padding: 14px 16px 24px; }
}
`;

export function kindText(kind: SymbolKind): string {
  switch (kind) {
    case "function": return l10n.t("Function");
    case "struct": return l10n.t("Struct");
    case "macro": return l10n.t("Macro");
    case "variable": return l10n.t("Variable");
    case "cbuffer": return l10n.t("Constant buffer");
    case "typedef": return l10n.t("Type alias");
    case "keyword": return l10n.t("Keyword");
  }
}

/** `Assets`, a package by what Unity calls it for short, or the editor's includes. */
export function symbolPlace(id: string): string {
  switch (id) {
    case "<BUILTIN>": return "CGIncludes";
    case "Packages/com.unity.render-pipelines.universal": return "Universal RP";
    case "Packages/com.unity.render-pipelines.core": return "Core RP Library";
    default: return id.replace(/^Packages\/(?:com\.unity\.)?/, "");
  }
}

export const symbolKey = ({ name, kind }: SymbolKey) => `${kind}|${name}`;
const button = buttonsOf("symbols");

export function symbolsHtml(view: SymbolsView): string {
  return `${headHtml(view)}<div class="symbols"><section class="symbols-list" data-scroll="symbols" data-of="${h(JSON.stringify([view.query, view.places, view.kinds, view.byKind]))}" data-list aria-label="${h(l10n.t("Symbols"))}">${listHtml(view)}</section>${detailHtml(view)}</div>`;
}

function headHtml({ query, places, kinds, byKind, projects, project, chosen, found, detachable }: SymbolsView): string {
  const chooser = !detachable && projects && projects.length > 1 ? `<select data-key="symbols:project" aria-label="${h(l10n.t("Project"))}">${
    options([["", l10n.t("Project of the last shader")], ...projects.map(({ root }) => [root, projectName(root)] as const)], project && chosen ? chosen : "")}</select>` : "";
  const adds = (key: string, label: string, choices: (readonly [string, string])[]) => choices.length
    ? `<select data-key="symbols:${key}" aria-label="${h(label)}">${options([["", label], ...choices], "")}</select>` : "";
  const chips = [
    ...places.map((id) => {
      const gone = isGone(id, project);
      return button("removePlace", `${symbolPlace(id)} ✕`, { key: id, className: gone ? "gone" : "", title: gone ? l10n.t("The project does not have this package any more") : l10n.t("Remove the filter") });
    }),
    ...kinds.map((kind) => button("removeKind", `${kindText(kind)} ✕`, { key: kind, title: l10n.t("Remove the filter") })),
  ];
  return `<header class="symbols-head"><input type="search" id="symbols-query" data-key="symbols:query" data-live spellcheck="false" autocomplete="off" value="${h(query)}" placeholder="${h(l10n.t("Name or English description"))}" aria-label="${h(l10n.t("Search symbols"))}">${
    adds("addPlace", l10n.t("Package"), (found?.places ?? []).filter(({ id }) => !places.includes(id)).map(({ id, count }) => [id, `${symbolPlace(id)} (${count})`]))}${
    adds("addKind", l10n.t("Kind"), (found?.kinds ?? []).filter(({ id }) => !kinds.includes(id)).map(({ id, count }) => [id, `${kindText(id)} (${count})`]))}${
    button("byKind", l10n.t("Group by kind"), { pressed: byKind })}${chooser}${detachable ? button("detach", l10n.t("Open in new tab")) : ""}${
    chips.length ? `<div class="symbols-filters">${chips.join("")}${link("symbols:clear", l10n.t("Clear filters"))}</div>` : ""}</header>`;
}

/** Whether a package was taken out of the project since it was chosen. */
const isGone = (place: string, project: UnityProject | null) =>
  place.startsWith("Packages/") && !!project?.packages && !project.packages.some(({ name }) => place === `Packages/${name}`);

/** What keeps the answer from being all there is. */
function stateHtml({ found, index, project }: SymbolsView): string {
  const note = (text: string, action = "") => `<p role="status">${h(text)}${action && ` ${action}`}</p>`;
  const kept = found !== null && found.unfiltered > 0;
  switch (found?.state) {
    case "partial": return note(l10n.t("Some files of the project could not be read."));
    case "indexing":
    case "recovering": return note(kept ? l10n.t("The index reads a change: these are the symbols from before it.") : index ? indexLabel(index) : l10n.t("Indexing shaders"));
    case "failed": return note(l10n.t("Shader indexing failed"), link("symbols:retryIndex", l10n.t("Try again"), { key: project?.root }));
    case "off": return note(l10n.t("Symbols come from the shader index, which is off."), link("symbols:setting", l10n.t("Open the setting"), { key: "unityShader.index.enabled" }));
    default: return "";
  }
}

function listHtml(view: SymbolsView): string {
  const { projects, project, chosen, found, byKind, kinds, query } = view;
  if (!projects) return `<p>${h(l10n.t("The server is starting"))}</p>`;
  if (!project && chosen) return `<p>${h(l10n.t("The project {0} is not open any more.", projectName(chosen)))}</p>`;
  if (!project) return `<p>${h(l10n.t("Open the folder of a Unity project, or any folder with shader files, to analyze its shaders."))}</p>`;
  if (!found) return "";
  const { total, unfiltered, symbols } = found;
  const state = stateHtml(view);
  if (!total) {
    return state + (unfiltered ? `<p>${h(l10n.t("The filters leave out all {0} symbols found.", unfiltered))}</p><p>${button("clear", l10n.t("Clear filters"), { className: "primary" })}</p>`
      : found.state === "ready" || found.state === "partial" ? `<p>${h(query.trim() ? l10n.t("No symbol has all of these words in its name, signature, file or description.") : l10n.t("The project declares no symbols."))}</p>` : "");
  }
  const count = `<p>${h(l10n.t("Symbols: {0}", total))}</p>`;
  const row = (symbol: FoundSymbol) => rowHtml(symbol, view.selected);
  if (!byKind) return `${state}${count}${symbols.map(row).join("")}${total > symbols.length ? `<p>${button("more", l10n.t("Show more"))}</p>` : ""}`;
  return state + count + found.kinds.filter(({ id }) => !kinds.length || kinds.includes(id)).map(({ id, count: all }) => {
    const rows = symbols.filter(({ kind }) => kind === id);
    const more = all > rows.length ? kinds.length === 1 ? button("more", l10n.t("Show more")) : link("symbols:kind", l10n.t("Show all"), { key: id }) : "";
    return `<h3>${h(kindText(id))} · ${all}</h3>${rows.map(row).join("")}${more && `<p>${more}</p>`}`;
  }).join("");
}

function rowHtml(symbol: FoundSymbol, selected: SymbolKey | null): string {
  const { name, kind, count, about, definitions: [first] } = symbol;
  return `<button class="symbol ${kind}" data-action="symbols:select" data-key="${h(symbolKey(symbol))}"${selected?.name === name && selected.kind === kind ? ' aria-current="true"' : ""}><span><code>${h(name)}</code><small>${
    h([kindText(kind), count > 1 ? `×${count}` : ""].filter(Boolean).join(" "))}</small></span><small>${h(about?.replaceAll("\n", " ") ?? (first ? first.title : ""))}</small></button>`;
}

function detailHtml({ selected, detail, projects }: SymbolsView): string {
  const pane = (html: string, old = false) => `<section class="symbols-detail${old ? " old" : ""}" data-scroll="symbol" data-of="${h(detail?.name ?? "")}" aria-label="${h(l10n.t("Definitions"))}"${old ? ' aria-busy="true"' : ""}>${html}</section>`;
  if (!selected) return pane(projects?.length ? `<p>${h(l10n.t("Choose a symbol to see its definitions."))}</p>` : "");
  if (!detail) return pane("");
  const { name, program } = detail;
  const old = name !== selected.name;
  const title = `<h2>${h(name)}</h2>`;
  if (!detail.definitions.length) {
    return pane(`${title}<p>${h(detail.state === "ready" || detail.state === "partial" ? l10n.t("The project does not declare this name any more. Choose another one in the list.") : l10n.t("Its definitions are shown once the shader index is ready."))}</p>`, old);
  }
  // Those of the kind that was chosen, and of the pass, come first.
  const order = detail.definitions.map((definition, at) => ({ definition, at }))
    .sort((a, b) => Number(b.definition.kind === selected.kind) - Number(a.definition.kind === selected.kind) || Number(b.definition.inPass) - Number(a.definition.inPass));
  const said = order.find(({ definition }) => definition.about ?? definition.comment)?.definition;
  const about = said?.about ?? said?.comment;
  const inPass = order.filter(({ definition }) => definition.inPass);
  const cards = order.slice(0, MAX_DEFINITIONS).map(({ definition: { kind, file, line, uri, title: signature, code, about: described, comment }, at }) => {
    const place = `${fileName(file)}:${line + 1}`;
    return `<div class="definition"><code>${h(code ?? signature)}</code>${[described, comment].map((text) => text && text !== about ? `<p class="comment">${h(text)}</p>` : "").join("")}<p>${uri ? link("symbols:open", place, { key: String(at), title: `${pathText(file)}:${line + 1}` }) : h(place)}<small>${
      h([kindText(kind), pathText(file.slice(0, file.lastIndexOf("/")))].join(" · "))}</small></p><p>${
      uri ? link("symbols:references", l10n.t("Find references"), { key: String(at) }) : ""}${link("symbols:graph", detail.definitions[at].inPass ? l10n.t("Show the includes that lead here") : l10n.t("Show in the include graph"), { key: String(at) })}</p></div>`;
  });
  const more = detail.definitions.length - MAX_DEFINITIONS;
  const here = program ? `<h3>${h(l10n.t("In the shader you edit"))}</h3><p>${h(inPass.length ? l10n.t("{0} declares it.", programText(program)) : l10n.t("{0} does not declare it.", programText(program)))}</p>` : "";
  return pane(`${title}<p>${h([...new Set(order.map(({ definition: { kind } }) => kindText(kind)))].join(", "))}</p>${about ? `<p class="about">${h(about)}</p>` : ""}${here}
<h3>${h(l10n.t("Definitions"))} · ${detail.definitions.length}</h3>${cards.join("")}${more > 0 ? `<p>${h(l10n.t("{0} more", more))}</p>` : ""}`, old);
}
