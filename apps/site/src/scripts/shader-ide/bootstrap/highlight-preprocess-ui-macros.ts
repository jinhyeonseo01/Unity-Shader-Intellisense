import { createRowBadge, createSelectorRow } from "./highlight-selector-row";
import { keywordReasons } from "@clerin/shader-engine/profile/environment-reasons";
import { NEWEST_URP } from "@clerin/shader-engine/profile/urp-versions";
import { keywordReasonText } from "./rendering-environment-text";
import {
  HIGHLIGHT_MACRO_PRESETS,
  HIGHLIGHT_MACRO_SECTION_ORDER,
  normalizeMacroTokenList,
  type HighlightMacroPresetId,
} from "../highlight-macro-controls";
import { syncHighlightMacroPresetId } from "./highlight-macro-state";
import { KEYWORD_SECTIONS } from "@clerin/shader-engine/profile/keyword-catalog";
import type { KeywordContextGroup } from "@clerin/shader-engine/language-service/language-service";
import type { RuntimeState } from "./runtime-state-types";
import type { HighlightPreprocessUiCallbacks } from "./highlight-preprocess-ui-types";
import type { TextFn } from "./controller-types";

const HIGHLIGHT_PRESET_LABEL_KEY_BY_ID: Record<HighlightMacroPresetId, Parameters<TextFn>[1]> = {
  "baseline-none": "layout.highlightSettings.presets.baseline-none.label",
  "lit-default": "layout.highlightSettings.presets.lit-default.label",
  "complexlit-default": "layout.highlightSettings.presets.complexlit-default.label",
  "terrain-lit-default": "layout.highlightSettings.presets.terrain-lit-default.label",
  "lit-lightmapped": "layout.highlightSettings.presets.lit-lightmapped.label",
  "lit-dots-instanced": "layout.highlightSettings.presets.lit-dots-instanced.label",
  "lit-motion-vectors": "layout.highlightSettings.presets.lit-motion-vectors.label",
  "lit-xr-single-pass": "layout.highlightSettings.presets.lit-xr-single-pass.label",
  "unlit-default": "layout.highlightSettings.presets.unlit-default.label",
  "simplelit-default": "layout.highlightSettings.presets.simplelit-default.label",
  "bakedlit-default": "layout.highlightSettings.presets.bakedlit-default.label",
  "particles-unlit": "layout.highlightSettings.presets.particles-unlit.label",
  "particles-lit": "layout.highlightSettings.presets.particles-lit.label",
  "speedtree8-default": "layout.highlightSettings.presets.speedtree8-default.label",
  custom: "layout.highlightSettings.presets.custom.label",
};

const HIGHLIGHT_SECTION_TITLE_KEY_BY_ID: Record<
  typeof HIGHLIGHT_MACRO_SECTION_ORDER[number],
  Parameters<TextFn>[1]
> = {
  "current-context": "layout.highlightSettings.sections.currentContext.title",
  "urp-lighting": "layout.highlightSettings.sections.urpLighting.title",
  "gi-probe": "layout.highlightSettings.sections.giProbe.title",
  "renderer-features": "layout.highlightSettings.sections.rendererFeatures.title",
  "material-surface": "layout.highlightSettings.sections.materialSurface.title",
  "engine-platform": "layout.highlightSettings.sections.enginePlatform.title",
  "shader-graph": "layout.highlightSettings.sections.shaderGraph.title",
  "unity-settings": "layout.highlightSettings.sections.unitySettings.title",
  "post-processing": "layout.highlightSettings.sections.postProcessing.title",
  "pipeline-utility": "layout.highlightSettings.sections.pipelineUtility.title",
  "saved-custom": "layout.highlightSettings.sections.savedCustom.title",
};

const HIGHLIGHT_SECTION_EMPTY_KEY_BY_ID: Record<
  "current-context" | "saved-custom",
  Parameters<TextFn>[1]
> = {
  "current-context": "layout.highlightSettings.sections.currentContext.empty",
  "saved-custom": "layout.highlightSettings.sections.savedCustom.empty",
};

const HIGHLIGHT_MACRO_ROW_DESCRIPTION_KEY_BY_SECTION_ID: Record<
  typeof HIGHLIGHT_MACRO_SECTION_ORDER[number],
  Parameters<TextFn>[1]
> = {
  "current-context": "layout.highlightSettings.macroDescription.currentContext",
  "urp-lighting": "layout.highlightSettings.macroDescription.urpLighting",
  "gi-probe": "layout.highlightSettings.macroDescription.giProbe",
  "renderer-features": "layout.highlightSettings.macroDescription.rendererFeatures",
  "material-surface": "layout.highlightSettings.macroDescription.materialSurface",
  "engine-platform": "layout.highlightSettings.macroDescription.enginePlatform",
  "shader-graph": "layout.highlightSettings.macroDescription.shaderGraph",
  "unity-settings": "layout.highlightSettings.macroDescription.unitySettings",
  "post-processing": "layout.highlightSettings.macroDescription.postProcessing",
  "pipeline-utility": "layout.highlightSettings.macroDescription.pipelineUtility",
  "saved-custom": "layout.highlightSettings.macroDescription.savedCustom",
};

export function createHighlightSettingsSwitch(
  state: RuntimeState,
  text: TextFn,
  enabled: boolean,
  disabled: boolean,
  ariaLabel: string,
  onClick: () => void | Promise<void>,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "shader-ide-switch";
  button.disabled = disabled;
  button.setAttribute("aria-label", ariaLabel);
  button.setAttribute("aria-pressed", enabled ? "true" : "false");
  button.classList.toggle("is-enabled", enabled);

  const track = document.createElement("span");
  track.className = "shader-ide-switch-track";
  const thumb = document.createElement("span");
  thumb.className = "shader-ide-switch-thumb";
  track.appendChild(thumb);

  const label = document.createElement("span");
  label.className = "shader-ide-switch-label";
  label.textContent = text(state, enabled ? "layout.highlightSettings.state.on" : "layout.highlightSettings.state.off");

  button.appendChild(track);
  button.appendChild(label);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    void onClick();
  });
  return button;
}

type HighlightSectionId = typeof HIGHLIGHT_MACRO_SECTION_ORDER[number];

// Sections fold: "current context" starts open, the
// others closed. What the user opens or closes lasts for the page; a search
// opens every section with a match.
const sectionOpenOverride = new Map<HighlightSectionId, boolean>();

function createMacroSection(
  state: RuntimeState,
  text: TextFn,
  sectionId: HighlightSectionId,
  count: number,
  forceOpen: boolean,
): { sectionEl: HTMLDetailsElement; bodyEl: HTMLElement } {
  const sectionEl = document.createElement("details");
  sectionEl.className = "shader-ide-highlight-settings-macro-group";
  sectionEl.dataset.sectionId = sectionId;
  sectionEl.open = forceOpen || (sectionOpenOverride.get(sectionId) ?? sectionId === "current-context");
  sectionEl.addEventListener("toggle", () => {
    if (!forceOpen) sectionOpenOverride.set(sectionId, sectionEl.open);
  });

  const summaryEl = document.createElement("summary");
  summaryEl.className = "shader-ide-highlight-settings-macro-group-head";
  const titleEl = document.createElement("span");
  titleEl.className = "shader-ide-highlight-settings-macro-group-title";
  titleEl.textContent = text(state, HIGHLIGHT_SECTION_TITLE_KEY_BY_ID[sectionId]);
  const countEl = document.createElement("span");
  countEl.className = "shader-ide-highlight-settings-macro-group-count";
  countEl.textContent = String(count);
  summaryEl.appendChild(titleEl);
  summaryEl.appendChild(countEl);
  sectionEl.appendChild(summaryEl);

  const bodyEl = document.createElement("div");
  bodyEl.className = "shader-ide-highlight-settings-macro-group-body";
  sectionEl.appendChild(bodyEl);
  return { sectionEl, bodyEl };
}

// One row per keyword declaration of the current passes: a switch for
// `_ X` (or a single keyword), a choice for two or more keywords. The form
// itself allows one option per group.
function createKeywordGroupRow(
  state: RuntimeState,
  text: TextFn,
  callbacks: HighlightPreprocessUiCallbacks,
  group: KeywordContextGroup,
  reasonsOf: ReturnType<typeof keywordReasons>,
): HTMLElement {
  const keywords = group.options.filter((option) => option !== "_");
  const location = text(state, "layout.highlightSettings.group.declaredAt", {
    location: `${group.fileId.split("/").pop() ?? group.fileId}:${group.line}`,
  });
  const picked = keywords.find((keyword) => state.highlightEnabledMacros.has(keyword)) ?? "";
  // A group without "_" has no "none" variant: with nothing picked, Unity (and
  // the analysis, `effectiveKeywords`) uses its first keyword.
  const canTurnOff = group.options.includes("_");
  const selected = picked || (canTurnOff ? "" : keywords[0]);
  // A keyword of the group the user turned on or off against the rendering
  // environment says so; otherwise the line names the environment setting(s)
  // that turned the selected keyword on, or that would turn one on.
  const overrides = state.renderingEnvironment.overrides;
  const overridden = keywords.find((keyword) => keyword in overrides);
  const changed = overridden === undefined ? "" : text(state, "layout.highlightSettings.group.changed");
  const reasons = keywordReasonText(state, text, reasonsOf(keywords, picked || null), picked !== "");
  const from = overridden !== undefined
    ? text(state, overrides[overridden] ? "layout.highlightSettings.group.changed.on" : "layout.highlightSettings.group.changed.off", { keyword: overridden })
    : selected && !picked ? text(state, "layout.highlightSettings.group.defaultVariant") : reasons.short;
  if (keywords.length > 1) return createKeywordChoiceRow(state, text, callbacks, group, keywords, selected, location, from, changed);

  const keyword = keywords[0];
  const rowEl = document.createElement("div");
  rowEl.className = "shader-ide-highlight-settings-macro-row";
  rowEl.classList.toggle("is-on", Boolean(selected));
  const copyEl = document.createElement("div");
  copyEl.className = "shader-ide-highlight-settings-copy";
  const titleEl = document.createElement("p");
  titleEl.className = "shader-ide-highlight-settings-row-title";
  titleEl.textContent = keyword;
  if (changed) titleEl.append(" ", createRowBadge(changed));
  copyEl.appendChild(titleEl);
  if (from) {
    const fromEl = document.createElement("p");
    fromEl.className = "shader-ide-highlight-settings-row-source";
    fromEl.textContent = from;
    copyEl.appendChild(fromEl);
  }
  const toggleEl = createHighlightSettingsSwitch(
    state,
    text,
    Boolean(selected),
    state.highlightAnalysisBusy || !canTurnOff,
    text(state, "layout.highlightSettings.macros.toggle.aria", { macro: keyword }),
    () => callbacks.onSelectKeywordGroupOption(group.options, selected ? "_" : keyword),
  );
  rowEl.title = [keyword, group.directive, location, overridden === undefined && from ? reasons.full : from].filter(Boolean).join("\n");
  rowEl.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("button")) return;
    toggleEl.click();
  });
  rowEl.appendChild(copyEl);
  rowEl.appendChild(toggleEl);
  return rowEl;
}

// A group of two or more keywords is a selector row (highlight-selector-row.ts).
function createKeywordChoiceRow(
  state: RuntimeState,
  text: TextFn,
  callbacks: HighlightPreprocessUiCallbacks,
  group: KeywordContextGroup,
  keywords: readonly string[],
  selected: string,
  location: string,
  from: string,
  changed: string,
): HTMLElement {
  // "_" is Unity's "no keyword"; a group without it always has one keyword on.
  const canTurnOff = group.options.includes("_");
  const offLabel = text(state, "layout.highlightSettings.group.off");
  const groupLabel = text(state, "layout.highlightSettings.group.select.aria", { directive: group.directive });
  return createSelectorRow({
    key: `${group.fileId}:${group.line}:${group.options.join(" ")}`,
    title: selected || keywords.join(" · "),
    subtitle: from || undefined,
    placeholder: !selected,
    badge: changed || undefined,
    chip: selected ? `${keywords.indexOf(selected) + 1}/${keywords.length}` : offLabel,
    on: Boolean(selected),
    options: [
      ...(canTurnOff ? [{ value: "_", label: offLabel, muted: true }] : []),
      ...keywords.map((keyword) => ({ value: keyword, label: keyword })),
    ],
    selected: selected || "_",
    busy: state.highlightAnalysisBusy,
    ariaLabel: `${groupLabel}: ${selected || offLabel}`,
    tooltip: [...keywords, group.directive, location, from].filter(Boolean).join("\n"),
    meta: `${group.directive} · ${location}`,
    onSelect: (value) => callbacks.onSelectKeywordGroupOption(group.options, value),
  });
}

function getHighlightPresetLabel(
  state: RuntimeState,
  text: TextFn,
  presetId: HighlightMacroPresetId,
): string {
  return text(state, HIGHLIGHT_PRESET_LABEL_KEY_BY_ID[presetId]);
}

function renderSavedCustomHighlightMacroSection(
  state: RuntimeState,
  text: TextFn,
  callbacks: HighlightPreprocessUiCallbacks,
  container: HTMLElement,
): void {
  const savedCustomDraft = container.dataset.savedCustomDraft || "";
  const contextMacroSet = new Set(state.highlightContextMacros);
  const savedCustomMacros = normalizeMacroTokenList(
    [...state.highlightSavedCustomMacros].filter((name) => !contextMacroSet.has(name)),
  );

  container.replaceChildren();

  const { sectionEl: outerEl, bodyEl: sectionEl } = createMacroSection(state, text, "saved-custom", savedCustomMacros.length, false);

  const controlsEl = document.createElement("div");
  controlsEl.className = "shader-ide-highlight-settings-controls";
  const inputRowEl = document.createElement("div");
  inputRowEl.className = "shader-ide-highlight-settings-action-row shader-ide-highlight-settings-action-row--macro-input";

  const inputEl = document.createElement("input");
  inputEl.type = "text";
  inputEl.className = "shader-ide-search-input shader-ide-highlight-settings-text-input";
  inputEl.placeholder = text(state, "layout.highlightSettings.sections.savedCustom.addPlaceholder");
  inputEl.setAttribute("aria-label", text(state, "layout.highlightSettings.sections.savedCustom.addInputAria"));
  inputEl.autocomplete = "off";
  inputEl.spellcheck = false;
  inputEl.value = savedCustomDraft;
  inputEl.disabled = state.highlightAnalysisBusy;
  inputEl.addEventListener("input", () => {
    container.dataset.savedCustomDraft = inputEl.value;
  });
  const submitDraft = () => {
    const nextDraft = inputEl.value.trim();
    if (!nextDraft || state.highlightAnalysisBusy) return;
    container.dataset.savedCustomDraft = "";
    inputEl.value = "";
    void callbacks.onAddCustomHighlightMacro(nextDraft);
  };
  inputEl.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    submitDraft();
  });

  const addEl = document.createElement("button");
  addEl.type = "button";
  addEl.className = "shader-ide-btn shader-ide-btn--subtle";
  addEl.textContent = text(state, "layout.highlightSettings.sections.savedCustom.addButton");
  addEl.disabled = state.highlightAnalysisBusy;
  addEl.addEventListener("click", (event) => {
    event.stopPropagation();
    submitDraft();
  });

  inputRowEl.appendChild(inputEl);
  inputRowEl.appendChild(addEl);
  controlsEl.appendChild(inputRowEl);
  sectionEl.appendChild(controlsEl);

  if (savedCustomMacros.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "shader-ide-highlight-settings-empty";
    emptyEl.textContent = text(state, HIGHLIGHT_SECTION_EMPTY_KEY_BY_ID["saved-custom"]);
    sectionEl.appendChild(emptyEl);
    container.appendChild(outerEl);
    return;
  }

  const listEl = document.createElement("div");
  listEl.className = "shader-ide-highlight-settings-macro-list";
  const rowDescription = text(state, HIGHLIGHT_MACRO_ROW_DESCRIPTION_KEY_BY_SECTION_ID["saved-custom"]);
  for (const macroName of savedCustomMacros) {
    const rowEl = document.createElement("div");
    rowEl.className = "shader-ide-highlight-settings-macro-row";

    const copyEl = document.createElement("div");
    copyEl.className = "shader-ide-highlight-settings-copy";
    const rowTitleEl = document.createElement("p");
    rowTitleEl.className = "shader-ide-highlight-settings-row-title";
    rowTitleEl.textContent = macroName;
    const rowDescriptionEl = document.createElement("p");
    rowDescriptionEl.className = "shader-ide-highlight-settings-row-description";
    rowDescriptionEl.textContent = rowDescription;
    copyEl.appendChild(rowTitleEl);
    copyEl.appendChild(rowDescriptionEl);

    const enabled = state.highlightEnabledMacros.has(macroName);
    const toggleEl = createHighlightSettingsSwitch(
      state,
      text,
      enabled,
      state.highlightAnalysisBusy,
      text(state, "layout.highlightSettings.macros.toggle.aria", { macro: macroName }),
      () => callbacks.onToggleHighlightMacro(macroName),
    );

    const actionsEl = document.createElement("div");
    actionsEl.className = "shader-ide-highlight-settings-macro-row-actions";
    const removeEl = document.createElement("button");
    removeEl.type = "button";
    removeEl.className = "shader-ide-btn shader-ide-btn--subtle";
    removeEl.textContent = text(state, "layout.highlightSettings.sections.savedCustom.remove");
    removeEl.disabled = state.highlightAnalysisBusy;
    removeEl.addEventListener("click", (event) => {
      event.stopPropagation();
      void callbacks.onRemoveCustomHighlightMacro(macroName);
    });
    actionsEl.appendChild(toggleEl);
    actionsEl.appendChild(removeEl);

    rowEl.appendChild(copyEl);
    rowEl.appendChild(actionsEl);
    listEl.appendChild(rowEl);
  }
  sectionEl.appendChild(listEl);
  container.appendChild(outerEl);
}

export function renderHighlightMacroControls(
  state: RuntimeState,
  text: TextFn,
  callbacks: HighlightPreprocessUiCallbacks,
): void {
  syncHighlightMacroPresetId(state);

  const presetSelectEl = state.layout.highlightSettingsPresetSelectEl;
  const nextPresetOptions = [
    { presetId: "baseline-none" as HighlightMacroPresetId, label: getHighlightPresetLabel(state, text, "baseline-none") },
    { presetId: "custom" as HighlightMacroPresetId, label: getHighlightPresetLabel(state, text, "custom") },
    { presetId: "lit-default" as HighlightMacroPresetId, label: getHighlightPresetLabel(state, text, "lit-default") },
    ...HIGHLIGHT_MACRO_PRESETS
      .filter((preset) => preset.presetId !== "baseline-none" && preset.presetId !== "lit-default")
      .map((preset) => ({ presetId: preset.presetId as HighlightMacroPresetId, label: getHighlightPresetLabel(state, text, preset.presetId) })),
  ];
  const currentOptionsKey = nextPresetOptions.map((option) => `${option.presetId}:${option.label}`).join("|");
  if ((presetSelectEl.dataset.renderKey || "") !== currentOptionsKey) {
    presetSelectEl.replaceChildren();
    for (const option of nextPresetOptions) {
      const optionEl = document.createElement("option");
      optionEl.value = option.presetId;
      optionEl.textContent = option.label;
      presetSelectEl.appendChild(optionEl);
    }
    presetSelectEl.dataset.renderKey = currentOptionsKey;
  }
  presetSelectEl.value = nextPresetOptions.some((option) => option.presetId === state.highlightMacroPresetId)
    ? state.highlightMacroPresetId
    : "custom";
  presetSelectEl.disabled = state.highlightAnalysisBusy;

  renderSavedCustomHighlightMacroSection(
    state,
    text,
    callbacks,
    state.layout.highlightSettingsMacroSavedCustomEl,
  );

  const sectionsEl = state.layout.highlightSettingsMacroSectionsEl;
  const normalizedFilter = state.highlightMacroSearchQuery.trim().toLowerCase();
  const hasActiveFilter = normalizedFilter.length > 0;
  sectionsEl.replaceChildren();
  let renderedSectionCount = 0;

  for (const sectionId of HIGHLIGHT_MACRO_SECTION_ORDER) {
    if (sectionId === "saved-custom") {
      continue;
    }
    const matches = (name: string) => !hasActiveFilter || name.toLowerCase().includes(normalizedFilter);

    if (sectionId === "current-context") {
      const groups = state.highlightContextGroups.filter((group) => group.options.some((option) => option !== "_" && matches(option)));
      if (hasActiveFilter && groups.length === 0) continue;
      const { sectionEl, bodyEl } = createMacroSection(state, text, sectionId, groups.length, hasActiveFilter);
      if (state.highlightContextSourceFileIds.length > 0) {
        const sourceSummaryEl = document.createElement("p");
        sourceSummaryEl.className = "shader-ide-highlight-settings-macro-group-meta";
        sourceSummaryEl.textContent = text(state, "layout.highlightSettings.sections.currentContext.sources", {
          count: state.highlightContextSourceFileIds.length,
          files: state.highlightContextSourceFileIds.join(", "),
        });
        bodyEl.appendChild(sourceSummaryEl);
      }
      if (groups.length === 0) {
        const emptyEl = document.createElement("p");
        emptyEl.className = "shader-ide-highlight-settings-empty";
        emptyEl.textContent = text(state, HIGHLIGHT_SECTION_EMPTY_KEY_BY_ID[sectionId]);
        bodyEl.appendChild(emptyEl);
      } else {
        const listEl = document.createElement("div");
        listEl.className = "shader-ide-highlight-settings-macro-list";
        // The switches show what a forward pass has, so the reasons are those of one.
        const reasonsOf = keywordReasons(state.renderingEnvironment, state.renderingEnvironment.platform, "forward", NEWEST_URP);
        for (const group of groups) listEl.appendChild(createKeywordGroupRow(state, text, callbacks, group, reasonsOf));
        bodyEl.appendChild(listEl);
      }
      sectionsEl.appendChild(sectionEl);
      renderedSectionCount += 1;
      continue;
    }

    const macroNames = [...(KEYWORD_SECTIONS.find(({ id }) => id === sectionId)?.names || [])];
    const filteredMacroNames = macroNames.filter(matches);
    if (filteredMacroNames.length === 0) continue;
    const { sectionEl, bodyEl } = createMacroSection(state, text, sectionId, filteredMacroNames.length, hasActiveFilter);

    const listEl = document.createElement("div");
    listEl.className = "shader-ide-highlight-settings-macro-list";
    const rowDescription = text(state, HIGHLIGHT_MACRO_ROW_DESCRIPTION_KEY_BY_SECTION_ID[sectionId]);
    for (const macroName of filteredMacroNames) {
      const rowEl = document.createElement("div");
      rowEl.className = "shader-ide-highlight-settings-macro-row";

      const copyEl = document.createElement("div");
      copyEl.className = "shader-ide-highlight-settings-copy";
      const rowTitleEl = document.createElement("p");
      rowTitleEl.className = "shader-ide-highlight-settings-row-title";
      rowTitleEl.textContent = macroName;
      copyEl.appendChild(rowTitleEl);

      const enabled = state.highlightEnabledMacros.has(macroName);
      const toggleEl = createHighlightSettingsSwitch(
        state,
        text,
        enabled,
        state.highlightAnalysisBusy,
        text(state, "layout.highlightSettings.macros.toggle.aria", { macro: macroName }),
        () => callbacks.onToggleHighlightMacro(macroName),
      );

      // Compact list row (2026-11-27): the description is in the tooltip and
      // a click anywhere on the row flips the switch.
      rowEl.title = `${macroName}\n${rowDescription}`;
      rowEl.classList.toggle("is-on", enabled);
      rowEl.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest("button")) return;
        toggleEl.click();
      });
      rowEl.appendChild(copyEl);
      rowEl.appendChild(toggleEl);
      listEl.appendChild(rowEl);
    }
    bodyEl.appendChild(listEl);
    sectionsEl.appendChild(sectionEl);
    renderedSectionCount += 1;
  }

  if (hasActiveFilter && renderedSectionCount === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "shader-ide-highlight-settings-empty";
    emptyEl.textContent = text(state, "layout.highlightSettings.macros.search.emptyFiltered");
    sectionsEl.appendChild(emptyEl);
  }
}
