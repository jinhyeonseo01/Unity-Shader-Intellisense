// The Index page: the search over the symbols of Unity's sources, its filters and its address.
import { BUILTIN_INCLUDE_ROOT, fileIdRoot } from "@clerin/shader-engine/preprocess/include-resolver";
import { EN_VIEWER_TEXT as EN_TEXT } from "../../../i18n/ui";
import type { ViewerTextKey } from "../i18n-types";
import { querySymbolIndex } from "../index/symbol-index-query";
import { SOURCE_FILE_TYPES, SOURCE_ROOT_LABELS, sourceFileType } from "../ui/source-filters";
import { renderSymbolIndexEntries, type ViewerIndexSymbolEntry } from "../ui/symbol-index-page";
import type { NavigateToEntryFn, TextFn } from "./controller-types";
import type { RuntimeState } from "./runtime-state-types";
import type { WorkbenchPagesSessionController } from "./workbench-pages-session";

export type IndexPageDeps = {
  text: TextFn;
  session: Pick<WorkbenchPagesSessionController, "isIndexPageActive" | "persistSessionSnapshot">;
  navigateToEntry: NavigateToEntryFn;
  /** Shows the page that `workbenchState.activePageId` names now. */
  applyActivePage: () => void;
};

export type IndexPageController = {
  render: () => void;
};

// Package and file type chips. Both are multi-select; an empty list means no
// filter. The names are what the address holds (`?pkg=URP`), by source root.
const INDEX_PACKAGES: Record<string, string> = {
  URP: "Packages/com.unity.render-pipelines.universal",
  URP_CONFIG: "Packages/com.unity.render-pipelines.universal-config",
  CORE: "Packages/com.unity.render-pipelines.core",
  BUILTIN: BUILTIN_INCLUDE_ROOT,
};

export function createIndexPageController(state: RuntimeState, deps: IndexPageDeps): IndexPageController {
  function syncIndexKindFilterOptions(): void {
    const select = state.layout.indexKindSelectEl;
    const previous = String(state.indexKindFilter || "all").trim().toLowerCase() || "all";
    const options = state.indexKindOptions.length > 0 ? state.indexKindOptions : ["all"];
    const renderKey = `${state.locale}\u0000${options.join("\u0001")}`;
    if (state.indexKindOptionsRenderKey !== renderKey || select.options.length !== options.length) {
      select.innerHTML = "";
      for (const optionValue of options) {
        const option = document.createElement("option");
        option.value = optionValue;
        const kindKey = `index.kind.${optionValue}`;
        option.textContent = optionValue === "all"
          ? deps.text(state, "index.kind.all")
          : (kindKey in EN_TEXT ? deps.text(state, kindKey as ViewerTextKey) : optionValue);
        select.appendChild(option);
      }
      state.indexKindOptionsRenderKey = renderKey;
    }
    state.indexKindFilter = options.includes(previous) ? previous : "all";
    select.value = state.indexKindFilter;
  }

  async function openIndexEntryInViewer(entry: ViewerIndexSymbolEntry): Promise<void> {
    if (!state.documentState.filesById.has(entry.fileId)) return;
    state.workbenchState.activePageId = "code";
    deps.applyActivePage();
    await deps.navigateToEntry(state, {
      fileId: entry.fileId,
      line: entry.line,
      col: entry.col,
    }, {
      trackHistory: true,
      clearForward: true,
    });
  }

  function renderIndexFilters(): void {
    const el = state.layout.indexFiltersEl;
    el.replaceChildren();
    const group = (label: string, values: string[], selected: string[], text: (value: string) => string) => {
      const section = document.createElement("div");
      section.className = "shader-ide-index-filter-group";
      section.setAttribute("role", "group");
      section.setAttribute("aria-label", label);
      const heading = document.createElement("span");
      heading.className = "shader-ide-files-filter-heading";
      heading.textContent = label;
      section.appendChild(heading);
      for (const value of values) {
        const on = selected.includes(value);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `shader-ide-files-chip${on ? " is-on" : ""}`;
        chip.setAttribute("aria-pressed", on ? "true" : "false");
        chip.textContent = text(value);
        chip.addEventListener("click", () => {
          const at = selected.indexOf(value);
          if (at >= 0) selected.splice(at, 1);
          else selected.push(value);
          deps.session.persistSessionSnapshot(undefined, { resume: true });
          render();
        });
        section.appendChild(chip);
      }
      return section;
    };
    el.append(
      group(deps.text(state, "files.filter.packages"), Object.keys(INDEX_PACKAGES), state.indexPackageFilter, (v) => SOURCE_ROOT_LABELS[INDEX_PACKAGES[v]]),
      group(deps.text(state, "files.filter.types"), SOURCE_FILE_TYPES, state.indexTypeFilter, (v) => v),
    );
    if (state.indexPackageFilter.length + state.indexTypeFilter.length > 0) {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "shader-ide-files-filter-reset";
      reset.textContent = deps.text(state, "files.filter.reset");
      reset.addEventListener("click", () => {
        state.indexPackageFilter.length = 0;
        state.indexTypeFilter.length = 0;
        deps.session.persistSessionSnapshot(undefined, { resume: true });
        render();
      });
      el.appendChild(reset);
    }
  }

  // Index search state in the address: ?q=&kind=&pkg=&type=.
  // Read once on the first Index render (overrides the restored session), then
  // kept in sync with replaceState so a search can be shared as a link.
  let indexUrlStateRead = false;
  function readIndexUrlState(): void {
    if (indexUrlStateRead) return;
    indexUrlStateRead = true;
    const params = new URL(window.location.href).searchParams;
    const list = (key: string, allowed: string[]) =>
      (params.get(key) || "").split(",").map((v) => v.trim()).filter((v) => allowed.includes(v));
    if (params.has("q")) state.indexQuery = params.get("q") || "";
    if (params.has("kind")) state.indexKindFilter = (params.get("kind") || "all").toLowerCase();
    if (params.has("pkg")) state.indexPackageFilter.splice(0, Infinity, ...list("pkg", Object.keys(INDEX_PACKAGES)));
    if (params.has("type")) state.indexTypeFilter.splice(0, Infinity, ...list("type", SOURCE_FILE_TYPES));
    if (state.layout.indexSearchInputEl.value !== state.indexQuery) state.layout.indexSearchInputEl.value = state.indexQuery;
  }

  function writeIndexUrlState(): void {
    if (!deps.session.isIndexPageActive()) return;
    const url = new URL(window.location.href);
    const set = (key: string, value: string) => {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    };
    set("q", state.indexQuery.trim());
    set("kind", state.indexKindFilter === "all" ? "" : state.indexKindFilter);
    set("pkg", state.indexPackageFilter.join(","));
    set("type", state.indexTypeFilter.join(","));
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }

  function render(): void {
    state.layout.indexTitleEl.textContent = deps.text(state, "index.title");
    state.layout.indexDescriptionEl.textContent = deps.text(state, "index.description");
    readIndexUrlState();
    syncIndexKindFilterOptions();
    renderIndexFilters();
    writeIndexUrlState();

    const isLoading = !state.projectSymbolsReady && !state.projectSymbolsFailed && state.projectIndexEntries.length === 0;
    const isFailed = state.projectSymbolsFailed && state.projectIndexEntries.length === 0;

    if (isLoading) {
      state.layout.indexListEl.innerHTML = "";
      state.layout.indexSummaryEl.textContent = deps.text(state, "index.summary.loading");
      state.layout.indexEmptyEl.textContent = deps.text(state, "index.empty.loading");
      state.layout.indexEmptyEl.hidden = false;
      return;
    }

    if (isFailed) {
      state.layout.indexListEl.innerHTML = "";
      state.layout.indexSummaryEl.textContent = deps.text(state, "index.summary.failed");
      state.layout.indexEmptyEl.textContent = deps.text(state, "index.empty.failed");
      state.layout.indexEmptyEl.hidden = false;
      return;
    }

    const queryResult = querySymbolIndex(
      state.indexQueryCache,
      state.projectIndexEntries,
      state.indexQuery,
      state.indexKindFilter,
    );
    const roots = state.indexPackageFilter.map((name) => INDEX_PACKAGES[name]);
    const types = state.indexTypeFilter;
    const filteredEntries = roots.length + types.length === 0
      ? queryResult.entries
      : queryResult.entries.filter((entry) =>
        (roots.length === 0 || roots.includes(fileIdRoot(entry.fileId)))
        && (types.length === 0 || types.includes(sourceFileType(entry.fileId))));
    const result = renderSymbolIndexEntries({
      entries: filteredEntries,
      listEl: state.layout.indexListEl,
      emptyEl: state.layout.indexEmptyEl,
      onNavigate: (entry) => {
        void openIndexEntryInViewer(entry);
      },
      getPositionLabel: (entry) => deps.text(state, "index.item.position", {
        fileId: entry.fileId,
        line: entry.line,
        col: entry.col,
      }),
      goToLabel: deps.text(state, "index.item.goTo"),
      symbolPageLabel: deps.text(state, "index.item.symbolPage"),
    });

    if (result.visible === 0) {
      state.layout.indexEmptyEl.textContent = deps.text(state, "index.empty.filtered");
      state.layout.indexEmptyEl.hidden = false;
    }

    const kindLabel = state.indexKindFilter === "all"
      ? deps.text(state, "index.kindLabel.all")
      : (`index.kind.${state.indexKindFilter}` in EN_TEXT
        ? deps.text(state, `index.kind.${state.indexKindFilter}` as ViewerTextKey)
        : state.indexKindFilter);
    state.layout.indexSummaryEl.textContent = deps.text(state, "index.summary.ready", {
      visible: result.visible,
      total: queryResult.total,
      kind: kindLabel,
    });
  }

  return { render };
}
