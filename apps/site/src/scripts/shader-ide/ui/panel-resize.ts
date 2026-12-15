// Width handles of side panels. Since 2026-12-01
// there is one: the side view slot (files, outline, tools) has it on its right
// edge. Dragging sets --ide-<panel>-width on the shell; double-click restores
// the default. Widths are kept per browser. A collapsed slot hides its handle (CSS).

const LIMITS = { side: [180, 900] } as const;
// Width without a saved value: `--ide-side-width` falls back to 21rem (shader-ide.css).
const DEFAULT_WIDTH_REM: Record<keyof typeof LIMITS, number> = { side: 21 };
const defaultWidthPx = (name: keyof typeof LIMITS) =>
  DEFAULT_WIDTH_REM[name] * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
const LEFT_EDGE: ReadonlySet<string> = new Set<string>();
const STORAGE_KEY = "shader-ide.layout.panel-widths.v1";

type PanelName = keyof typeof LIMITS;

function readWidths(): Partial<Record<PanelName, number>> {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Record<PanelName | "files", number>>;
    // Before the shared slot, the file panel had its own width.
    return { side: stored.side ?? stored.files };
  } catch {
    return {};
  }
}

function writeWidths(widths: Partial<Record<PanelName, number>>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(widths));
  } catch {
    // storage unavailable: the width lasts for this page only
  }
}

const cssVar = (name: PanelName) => `--ide-${name}-width`;

/** Saved panel widths onto the shell as soon as it is drawn (no width jump when the handles mount). */
export function applyStoredPanelWidths(shellEl: HTMLElement): void {
  const widths = readWidths();
  for (const name of Object.keys(LIMITS) as PanelName[]) {
    const saved = widths[name];
    if (saved) shellEl.style.setProperty(cssVar(name), `${saved}px`);
  }
}

export type PanelResizers = {
  /** Every panel back to its default width (as a double-click on each handle). */
  reset: () => void;
};

export function mountPanelResizers(shellEl: HTMLElement, panels: Partial<Record<PanelName, HTMLElement>>, labels: { resize: string }): PanelResizers {
  const widths = readWidths();
  const resets: Array<() => void> = [];
  for (const name of Object.keys(panels) as PanelName[]) {
    const saved = widths[name];
    if (saved) shellEl.style.setProperty(cssVar(name), `${saved}px`);

    const panel = panels[name]!;
    const leftEdge = LEFT_EDGE.has(name);
    const handle = document.createElement("div");
    handle.className = `shader-ide-panel-resizer${leftEdge ? " shader-ide-panel-resizer--left" : ""}`;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-label", labels.resize);
    handle.title = labels.resize;
    handle.tabIndex = 0;
    // A focusable separator is a window splitter: it reports the panel width.
    const [min, max] = LIMITS[name];
    handle.setAttribute("aria-valuemin", String(min));
    handle.setAttribute("aria-valuemax", String(max));
    const showWidth = (width: number) => handle.setAttribute("aria-valuenow", String(Math.round(width)));
    showWidth(saved || defaultWidthPx(name));
    panel.appendChild(handle);

    const apply = (px: number) => {
      const width = Math.round(Math.max(min, Math.min(max, px)));
      shellEl.style.setProperty(cssVar(name), `${width}px`);
      widths[name] = width;
      showWidth(width);
      return width;
    };

    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      const rect = panel.getBoundingClientRect();
      shellEl.classList.add("is-resizing");
      const move = (e: PointerEvent) => apply(leftEdge ? rect.right - e.clientX : e.clientX - rect.left);
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
        shellEl.classList.remove("is-resizing");
        writeWidths(widths);
        window.dispatchEvent(new Event("resize")); // Monaco relayout
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
    const reset = () => {
      shellEl.style.removeProperty(cssVar(name));
      delete widths[name];
      showWidth(defaultWidthPx(name));
    };
    resets.push(reset);
    handle.addEventListener("dblclick", () => {
      reset();
      writeWidths(widths);
      window.dispatchEvent(new Event("resize"));
    });
    handle.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const grow = (event.key === "ArrowRight") !== leftEdge;
      apply(panel.getBoundingClientRect().width + (grow ? 16 : -16));
      writeWidths(widths);
      window.dispatchEvent(new Event("resize"));
    });
  }
  return {
    reset: () => {
      for (const reset of resets) reset();
      writeWidths(widths);
      window.dispatchEvent(new Event("resize"));
    },
  };
}
