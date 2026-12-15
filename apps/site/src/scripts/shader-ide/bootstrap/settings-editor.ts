import {
  DEFAULT_EDITOR_FONT_SIZE_PX,
  DEFAULT_EDITOR_ZOOM_PERCENT,
  DEFAULT_LINE_WRAP,
  EDITOR_ZOOM_NARROW_STORAGE_KEY,
  EDITOR_ZOOM_PRESETS,
  EDITOR_ZOOM_STORAGE_KEY,
  LINE_WRAP_STORAGE_KEY,
  MAX_EDITOR_ZOOM_PERCENT,
  MIN_EDITOR_FONT_SIZE_PX,
  MIN_EDITOR_ZOOM_PERCENT,
  MONACO_MIN_FONT_SIZE_PX,
  NARROW_DEFAULT_EDITOR_ZOOM_PERCENT,
  NARROW_MIN_EDITOR_ZOOM_PERCENT,
} from "./constants";
import { isNarrowLayout } from "../ui/narrow-layout";

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The zoom this screen starts with and returns to on reset: 50% on narrow screens, else 100%. */
export function defaultEditorZoomPercent(): number {
  return isNarrowLayout() ? NARROW_DEFAULT_EDITOR_ZOOM_PERCENT : DEFAULT_EDITOR_ZOOM_PERCENT;
}

/** The smallest zoom of this screen: 25% on narrow screens, else 50%. */
export function minEditorZoomPercent(): number {
  return isNarrowLayout() ? NARROW_MIN_EDITOR_ZOOM_PERCENT : MIN_EDITOR_ZOOM_PERCENT;
}

export function normalizeEditorZoomPercent(raw: unknown, fallback = defaultEditorZoomPercent()): number {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "string" && raw.trim().length === 0) return fallback;
  const parsed = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return clamp(Math.round(parsed), minEditorZoomPercent(), MAX_EDITOR_ZOOM_PERCENT);
}

/** The next preset above (direction 1) or below (-1) the current zoom; the same zoom at either end. */
export function stepEditorZoomPercent(current: number, direction: 1 | -1): number {
  if (direction > 0) return EDITOR_ZOOM_PRESETS.find((preset) => preset > current) ?? MAX_EDITOR_ZOOM_PERCENT;
  const min = minEditorZoomPercent();
  return [...EDITOR_ZOOM_PRESETS].reverse().find((preset) => preset < current && preset >= min) ?? min;
}

/**
 * Monaco's font for a zoom: half-pixel sizes, so the smaller presets stay
 * distinct. Below Monaco's 6px `fontSize` floor (narrow screens under about
 * 46%) the rest comes from Monaco's global EditorZoom, which scales every
 * font by 1 + level × 0.1.
 */
export function editorFontFromZoomPercent(percent: number): { fontSize: number; zoomLevel: number } {
  const pixels = Math.max(
    isNarrowLayout() ? 0 : MIN_EDITOR_FONT_SIZE_PX,
    Math.round((DEFAULT_EDITOR_FONT_SIZE_PX * percent * 2) / DEFAULT_EDITOR_ZOOM_PERCENT) / 2,
  );
  const fontSize = Math.max(MONACO_MIN_FONT_SIZE_PX, pixels);
  return { fontSize, zoomLevel: (pixels / fontSize - 1) * 10 };
}

const zoomStorageKey = () => (isNarrowLayout() ? EDITOR_ZOOM_NARROW_STORAGE_KEY : EDITOR_ZOOM_STORAGE_KEY);

export function loadStoredEditorZoomPercent(): number {
  try {
    return normalizeEditorZoomPercent(window.localStorage.getItem(zoomStorageKey()));
  } catch {
    return defaultEditorZoomPercent();
  }
}

/** Forget the zoom of both widths (settings reset): each starts at its default again. */
export function clearStoredEditorZoomPercents(): void {
  try {
    window.localStorage.removeItem(EDITOR_ZOOM_STORAGE_KEY);
    window.localStorage.removeItem(EDITOR_ZOOM_NARROW_STORAGE_KEY);
  } catch {
    // Ignore storage errors in private mode/restricted environments.
  }
}

export function storeEditorZoomPercent(percent: number): void {
  try {
    window.localStorage.setItem(zoomStorageKey(), String(normalizeEditorZoomPercent(percent)));
  } catch {
    // Ignore storage errors in private mode/restricted environments.
  }
}

export function readLineWrapEnabled(): boolean {
  try {
    const stored = window.localStorage.getItem(LINE_WRAP_STORAGE_KEY);
    return stored === null ? DEFAULT_LINE_WRAP : stored === "true";
  } catch {
    return DEFAULT_LINE_WRAP;
  }
}

export function persistLineWrapEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(LINE_WRAP_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage errors in private mode/restricted environments.
  }
}
