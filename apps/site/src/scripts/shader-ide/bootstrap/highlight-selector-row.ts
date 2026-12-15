// Selector rows (2026-12-01): a choice among several values drawn like the
// switch rows (name on the left, control on the right). The control is a chip
// with the current value and a chevron; clicking the row opens the values
// under it as a radio list. Used by keyword groups and the rendering
// environment. Which row is open, and where the keyboard focus was, survive
// re-renders (choosing a value re-runs the analysis and re-renders the panel).

export type SelectorOption = { value: string; label: string; muted?: boolean };
export type SelectorRowInput = {
  key: string; // stable across re-renders
  title: string;
  subtitle?: string; // a line under the title
  placeholder?: boolean; // title is a hint (nothing chosen), drawn muted
  badge?: string; // a tag after the title
  chip: string;
  on: boolean; // chip drawn like an enabled switch
  options: readonly SelectorOption[];
  selected: string;
  busy: boolean;
  ariaLabel: string;
  tooltip?: string;
  meta?: string; // caption under the open list
  onSelect: (value: string) => void | Promise<void>;
};

// A tag after a row's title, such as the mark on a keyword the user changed.
export function createRowBadge(label: string): HTMLElement {
  const badgeEl = document.createElement("span");
  badgeEl.className = "shader-ide-row-badge";
  badgeEl.textContent = label;
  return badgeEl;
}

let openKey: string | null = null;
let focusKey: string | null = null;

export function createSelectorRow(input: SelectorRowInput): HTMLElement {
  const { key, busy } = input;
  const isOpen = openKey === key;
  const panelId = `ide-choice-${key.replace(/[^A-Za-z0-9_-]/g, "-")}`;
  const rerender = () => wrapEl.replaceWith(createSelectorRow(input));

  const wrapEl = document.createElement("div");
  wrapEl.className = "shader-ide-highlight-settings-macro-choice";
  wrapEl.classList.toggle("is-open", isOpen);

  const headEl = document.createElement("button");
  headEl.type = "button";
  headEl.className = "shader-ide-highlight-settings-macro-row shader-ide-highlight-settings-macro-row--choice";
  headEl.classList.toggle("is-on", input.on);
  headEl.disabled = busy;
  if (input.tooltip) headEl.title = input.tooltip;
  headEl.setAttribute("aria-expanded", isOpen ? "true" : "false");
  headEl.setAttribute("aria-controls", panelId);
  headEl.setAttribute("aria-label", input.ariaLabel);

  const titleEl = document.createElement("span");
  titleEl.className = "shader-ide-highlight-settings-row-title";
  titleEl.classList.toggle("is-placeholder", Boolean(input.placeholder));
  titleEl.textContent = input.title;
  if (input.badge) titleEl.append(" ", createRowBadge(input.badge));

  const chipEl = document.createElement("span");
  chipEl.className = "shader-ide-choice-chip";
  chipEl.setAttribute("aria-hidden", "true");
  const chipValueEl = document.createElement("span");
  chipValueEl.className = "shader-ide-choice-chip-value";
  chipValueEl.textContent = input.chip;
  const chevronEl = document.createElement("span");
  chevronEl.className = "shader-ide-choice-chip-chevron";
  chipEl.append(chipValueEl, chevronEl);

  if (input.subtitle) {
    const copyEl = document.createElement("span");
    copyEl.className = "shader-ide-highlight-settings-copy";
    const subtitleEl = document.createElement("span");
    subtitleEl.className = "shader-ide-highlight-settings-row-source";
    subtitleEl.textContent = input.subtitle;
    copyEl.append(titleEl, subtitleEl);
    headEl.append(copyEl, chipEl);
  } else {
    headEl.append(titleEl, chipEl);
  }
  headEl.addEventListener("click", () => {
    openKey = isOpen ? null : key;
    focusKey = key;
    // Re-render this row only: opening does not re-run the analysis.
    rerender();
  });
  wrapEl.appendChild(headEl);

  if (isOpen) {
    const panelEl = document.createElement("div");
    panelEl.className = "shader-ide-choice-panel";
    panelEl.id = panelId;
    panelEl.setAttribute("role", "radiogroup");
    panelEl.setAttribute("aria-label", input.ariaLabel);
    const optionEls: HTMLButtonElement[] = [];
    for (const option of input.options) {
      const checked = option.value === input.selected;
      const optionEl = document.createElement("button");
      optionEl.type = "button";
      optionEl.className = "shader-ide-choice-option";
      optionEl.classList.toggle("is-checked", checked);
      optionEl.classList.toggle("is-off", Boolean(option.muted));
      optionEl.disabled = busy;
      optionEl.setAttribute("role", "radio");
      optionEl.setAttribute("aria-checked", checked ? "true" : "false");
      optionEl.tabIndex = checked ? 0 : -1;
      const nameEl = document.createElement("span");
      nameEl.className = "shader-ide-choice-option-name";
      nameEl.textContent = option.label;
      const radioEl = document.createElement("span");
      radioEl.className = "shader-ide-choice-radio";
      radioEl.setAttribute("aria-hidden", "true");
      optionEl.append(nameEl, radioEl);
      optionEl.addEventListener("click", () => {
        openKey = null;
        focusKey = key;
        if (checked) {
          rerender();
          return;
        }
        void input.onSelect(option.value);
      });
      optionEls.push(optionEl);
      panelEl.appendChild(optionEl);
    }
    // Arrow keys move between values (choosing re-runs the analysis, so it
    // waits for Enter / Space); Escape closes the list.
    panelEl.addEventListener("keydown", (event) => {
      const index = optionEls.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = optionEls[(index + (event.key === "ArrowDown" ? 1 : optionEls.length - 1)) % optionEls.length];
        for (const el of optionEls) el.tabIndex = el === next ? 0 : -1;
        next.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        headEl.click();
      }
    });
    if (input.meta) {
      const metaEl = document.createElement("p");
      metaEl.className = "shader-ide-choice-meta";
      metaEl.textContent = input.meta;
      panelEl.appendChild(metaEl);
    }
    wrapEl.appendChild(panelEl);
  }

  // Keep the keyboard focus on this row across re-renders. While the analysis
  // runs the row is disabled and other renders replace it, so the key stays
  // until a render that is still on the page takes the focus.
  if (focusKey === key && !busy) {
    requestAnimationFrame(() => {
      if (focusKey !== key || !wrapEl.isConnected) return;
      focusKey = null;
      const target = wrapEl.querySelector<HTMLButtonElement>(".shader-ide-choice-option.is-checked") ?? headEl;
      target.focus({ preventScroll: true });
    });
  }
  return wrapEl;
}
