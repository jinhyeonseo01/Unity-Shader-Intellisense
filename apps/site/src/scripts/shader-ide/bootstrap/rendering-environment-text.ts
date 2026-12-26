// What the rendering environment's parts that Unity has no name for are called,
// and how the settings behind an environment keyword read.
import type { KeywordReason } from "@clerin/shader-engine/profile/environment-reasons";
import { reasonsText } from "@clerin/shader-engine/profile/environment-text";
import type { RuntimeState } from "./runtime-state-types";
import type { TextFn } from "./controller-types";

/** `key`: `platform`, that of a scene assumption, or `section.<id>` for a section. */
export const settingName = (state: RuntimeState, text: TextFn, key: string): string => text(state, `layout.highlightSettings.environment.${key}` as never);

/** "On · Soft Shadows +1", or what would turn a keyword that is off on ("" without a reason). `full` names all of them. */
export function keywordReasonText(state: RuntimeState, text: TextFn, reasons: readonly KeywordReason[], on: boolean): { short: string; full: string } {
  if (reasons.length === 0) return { short: "", full: "" };
  const { short, full } = reasonsText(reasons, { nameOf: (key) => settingName(state, text, key), off: text(state, "layout.highlightSettings.state.off") });
  const sentence = (list: string) => text(state, on ? "layout.highlightSettings.environment.source" : "layout.highlightSettings.environment.source.off", { list });
  return { short: sentence(short), full: sentence(full) };
}
