// Narrow (phone / small tablet) layout (2026-11-27). Below this width the side
// views are drawers over the editor (ui/side-views.ts).

export const NARROW_LAYOUT_QUERY = "(max-width: 980px)";

export function isNarrowLayout(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia(NARROW_LAYOUT_QUERY).matches;
}
