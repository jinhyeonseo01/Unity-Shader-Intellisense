// The rendering environment section. Platform and quality preset on top, then
// the settings by where Unity decides them: a quality level, the whole project
// or, assumed, the scene. Setting names are Unity's inspector labels (English
// in the editor too); the scene assumptions and the frame are this tool's own
// words, so they are translated.
// Rules: rendering-environment.ts; evidence: docs/reviews/urp-settings-keywords-2026-12-01.md.
import { environmentBrief, type EnvironmentScope } from "@clerin/shader-engine/profile/environment-fields";
import { UNITY_PLATFORM_IDS, unityPlatformSource } from "@clerin/shader-engine/unit/unity-pass-unit";
import type { HighlightPreprocessUiCallbacks } from "./highlight-preprocess-ui-types";
import { createHighlightSettingsSwitch } from "./highlight-preprocess-ui-macros";
import { createSelectorRow } from "./highlight-selector-row";
import {
  SECTIONS,
  valuesOf,
  withValue,
  type Control,
  type Section,
} from "./rendering-environment-controls";
import {
  RENDERING_QUALITY_PRESETS,
  detectRenderingQualityPresetId,
  environmentKeywords,
} from "./rendering-environment-state";
import type { RuntimeState } from "./runtime-state-types";
import type { TextFn } from "./controller-types";

// The three large groups start open and the places in them folded, with a line
// that sums each up: the preset row above covers the usual case.
const sectionOpen = new Map<string, boolean>();

function createSwitchRow(state: RuntimeState, text: TextFn, label: string, on: boolean, onToggle: () => void): HTMLElement {
  const rowEl = document.createElement("div");
  rowEl.className = "shader-ide-highlight-settings-macro-row";
  rowEl.classList.toggle("is-on", on);
  const copyEl = document.createElement("div");
  copyEl.className = "shader-ide-highlight-settings-copy";
  const titleEl = document.createElement("p");
  titleEl.className = "shader-ide-highlight-settings-row-title";
  titleEl.textContent = label;
  copyEl.appendChild(titleEl);
  const toggleEl = createHighlightSettingsSwitch(state, text, on, state.highlightAnalysisBusy, label, onToggle);
  rowEl.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("button")) return;
    toggleEl.click();
  });
  rowEl.append(copyEl, toggleEl);
  return rowEl;
}

function createControlRow(state: RuntimeState, text: TextFn, callbacks: HighlightPreprocessUiCallbacks, control: Control): HTMLElement {
  const env = state.renderingEnvironment;
  const label = control.labelKey ? text(state, control.label as never) : control.label;
  const current = valuesOf(env, control.group)[control.key];
  const commit = (value: string | number | boolean) => callbacks.onChangeRenderingEnvironment(withValue(env, control.group, control.key, value));
  if (!control.options) return createSwitchRow(state, text, label, Boolean(current), () => commit(!current));
  const selected = String(current);
  const selectedLabel = control.options.find(([value]) => value === selected)?.[1] ?? selected;
  return createSelectorRow({
    key: `env:${control.group}:${control.key}`,
    title: label,
    chip: selectedLabel,
    on: selected !== "none" && selected !== "disabled",
    options: control.options.map(([value, optionLabel]) => ({ value, label: optionLabel, muted: value === "none" })),
    selected,
    busy: state.highlightAnalysisBusy,
    ariaLabel: `${label}: ${selectedLabel}`,
    onSelect: (value) => commit(typeof current === "number" ? Number(value) : value),
  });
}

function createGroup(id: string, title: string, { brief = "", open = false, sought }: { brief?: string; open?: boolean; sought: boolean }): { groupEl: HTMLElement; bodyEl: HTMLElement } {
  const groupEl = document.createElement("details");
  groupEl.className = "shader-ide-highlight-settings-macro-group";
  groupEl.open = sought || (sectionOpen.get(id) ?? open);
  const summaryEl = document.createElement("summary");
  summaryEl.className = "shader-ide-highlight-settings-macro-group-head";
  // What a search opens is not kept, so this reads the click and not the state.
  summaryEl.addEventListener("click", () => {
    if (!sought) sectionOpen.set(id, !groupEl.open);
  });
  const titleEl = document.createElement("span");
  titleEl.className = "shader-ide-highlight-settings-macro-group-title";
  titleEl.textContent = title;
  summaryEl.appendChild(titleEl);
  if (brief) {
    const briefEl = document.createElement("span");
    briefEl.className = "shader-ide-rendering-environment-brief";
    briefEl.textContent = brief;
    briefEl.title = brief;
    summaryEl.appendChild(briefEl);
  }
  const bodyEl = document.createElement("div");
  bodyEl.className = "shader-ide-highlight-settings-macro-group-body";
  groupEl.append(summaryEl, bodyEl);
  return { groupEl, bodyEl };
}

const SCOPES: readonly Exclude<EnvironmentScope, "platform">[] = ["level", "project", "scene"];

function renderPlaces(state: RuntimeState, text: TextFn, callbacks: HighlightPreprocessUiCallbacks, hostEl: HTMLElement): void {
  const env = state.renderingEnvironment;
  const find = state.environmentSearchQuery.trim().toLowerCase();
  const labelOf = (control: Control) => (control.labelKey ? text(state, control.label as never) : control.label);
  const shownIn = (section: Section) => section.controls.filter((control) => !control.visible || control.visible(env));
  const briefOf = (section: Section) => {
    const parts = environmentBrief(shownIn(section), ({ group, key }) => valuesOf(env, group)[key]);
    const nameOf = (key: string) => text(state, `layout.highlightSettings.environment.${key}` as never);
    return parts.map(({ key, label, value }) => [label ?? nameOf(key), value].filter(Boolean).join(" ")).join(", ") || text(state, "layout.highlightSettings.environment.brief.none");
  };
  hostEl.replaceChildren();
  for (const scope of SCOPES) {
    const { groupEl, bodyEl } = createGroup(`scope:${scope}`, text(state, `layout.highlightSettings.environment.scope.${scope}`), { open: true, sought: find !== "" });
    for (const section of SECTIONS.filter((candidate) => candidate.scope === scope)) {
      const controls = shownIn(section).filter((control) => labelOf(control).toLowerCase().includes(find));
      if (controls.length === 0) continue;
      const place = createGroup(section.id, section.titleKey ? text(state, section.title as never) : section.title, { brief: briefOf(section), sought: find !== "" });
      place.groupEl.classList.add("shader-ide-rendering-environment-place");
      const listEl = document.createElement("div");
      listEl.className = "shader-ide-highlight-settings-macro-list";
      listEl.append(...controls.map((control) => createControlRow(state, text, callbacks, control)));
      place.bodyEl.appendChild(listEl);
      bodyEl.appendChild(place.groupEl);
    }
    if (bodyEl.childElementCount > 0) hostEl.appendChild(groupEl);
  }
  if (hostEl.childElementCount > 0) return;
  const emptyEl = document.createElement("p");
  emptyEl.className = "shader-ide-highlight-settings-empty";
  emptyEl.textContent = text(state, "layout.highlightSettings.environment.search.empty");
  hostEl.appendChild(emptyEl);
}

// The keyword line of the analyzer summary: how many keywords the rendering
// environment turns on and how many of them the user changed by hand, with a
// way back to the environment's values.
function renderKeywordSummary(state: RuntimeState, text: TextFn, callbacks: HighlightPreprocessUiCallbacks): void {
  const env = state.renderingEnvironment;
  const hostEl = state.layout.analyzerKeywordSummaryEl;
  const fromEnvironment = [...environmentKeywords(env, "forward")].filter((name) => env.overrides[name] !== true).length;
  const changed = Object.keys(env.overrides).length;
  const countEl = document.createElement("span");
  countEl.textContent = text(state, "layout.highlightSettings.analyzer.keywordSummary", { count: fromEnvironment });
  hostEl.replaceChildren(countEl);
  if (changed === 0) return;
  const changedEl = document.createElement("span");
  changedEl.className = "shader-ide-analyzer-summary-changed";
  changedEl.textContent = text(state, "layout.highlightSettings.analyzer.keywordSummary.changed", { count: changed });
  changedEl.title = Object.entries(env.overrides).map(([name, on]) => `${on ? "+" : "−"}${name}`).join("\n");
  const revertEl = document.createElement("button");
  revertEl.type = "button";
  revertEl.className = "shader-ide-btn shader-ide-btn--subtle";
  revertEl.disabled = state.highlightAnalysisBusy;
  revertEl.textContent = text(state, "layout.highlightSettings.analyzer.keywordSummary.revert");
  // Reverting goes through the keyword set: the environment's own keywords come back.
  revertEl.addEventListener("click", () => void callbacks.onChangeRenderingEnvironment({ ...env, overrides: {} }));
  hostEl.append(changedEl, revertEl);
}

export function renderRenderingEnvironmentControls(
  state: RuntimeState,
  text: TextFn,
  callbacks: HighlightPreprocessUiCallbacks,
): void {
  const hostEl = state.layout.highlightSettingsEnvironmentEl;
  const env = state.renderingEnvironment;
  hostEl.replaceChildren();

  const topEl = document.createElement("div");
  topEl.className = "shader-ide-highlight-settings-macro-list";
  const inferred = (id: string) => unityPlatformSource(id) === "inferred";
  const platformLabel = (id: string) => (inferred(id) ? text(state, "layout.highlightSettings.environment.platform.inferred", { id }) : id);
  const platformTitle = text(state, "layout.highlightSettings.environment.platform");
  topEl.appendChild(createSelectorRow({
    key: "env:platform",
    title: platformTitle,
    chip: env.platform,
    on: true,
    options: UNITY_PLATFORM_IDS.map((id) => ({ value: id, label: platformLabel(id) })),
    selected: env.platform,
    busy: state.highlightAnalysisBusy,
    ariaLabel: `${platformTitle}: ${platformLabel(env.platform)}`,
    onSelect: (platform) => callbacks.onChangeRenderingEnvironment({ ...env, platform }),
  }));
  const presetId = detectRenderingQualityPresetId(env.settings);
  // URP asset and rendering path names stay in English (Unity's own names).
  const presetChips: Record<string, string> = {
    pc: "PC Forward+",
    "pc-forward": "PC Forward",
    "pc-deferred": "PC Deferred",
    "pc-deferred-plus": "PC Deferred+",
    mobile: "Mobile Forward",
  };
  const presetLabel = (id: string) =>
    id === "pc" ? "PC Forward+ (PC_RPAsset)"
      : id === "mobile" ? "Mobile Forward (Mobile_RPAsset)"
        : presetChips[id] ?? text(state, id === "off" ? "layout.highlightSettings.environment.quality.off" : "layout.highlightSettings.environment.quality.custom");
  const qualityTitle = text(state, "layout.highlightSettings.environment.quality");
  topEl.appendChild(createSelectorRow({
    key: "env:quality",
    title: qualityTitle,
    chip: presetChips[presetId] ?? presetLabel(presetId),
    on: true,
    options: [...Object.keys(RENDERING_QUALITY_PRESETS), ...(presetId === "custom" ? ["custom"] : [])].map((id) => ({ value: id, label: presetLabel(id) })),
    selected: presetId,
    busy: state.highlightAnalysisBusy,
    ariaLabel: `${qualityTitle}: ${presetLabel(presetId)}`,
    onSelect: (id) => {
      const preset = RENDERING_QUALITY_PRESETS[id as keyof typeof RENDERING_QUALITY_PRESETS];
      if (preset) void callbacks.onChangeRenderingEnvironment({ ...env, settings: { ...preset } });
    },
  }));
  for (const control of SECTIONS.filter(({ scope }) => scope === "platform").flatMap(({ controls }) => controls)) {
    topEl.appendChild(createControlRow(state, text, callbacks, control));
  }
  hostEl.appendChild(topEl);

  renderPlaces(state, text, callbacks, state.layout.highlightSettingsEnvironmentPlacesEl);
  renderKeywordSummary(state, text, callbacks);
}
