// The controls that the pages of the extension have in common: how they look
// and the text that makes one.
import { escapeHtml as h } from "./page";

export const CONTROL_STYLE = `
[hidden] { display: none !important; }
button, select, input { font: inherit; }
button:disabled, select:disabled, input:disabled { opacity: 0.55; cursor: default; }
.warn { color: var(--vscode-editorWarning-foreground); }
.error { color: var(--vscode-editorError-foreground); }
.ok { color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
.link { padding: 0; color: var(--vscode-textLink-foreground); background: none; border: 0; text-align: left; }
.link:hover { background: none; text-decoration: underline; }
.busy i::before { content: ""; display: inline-block; width: 0.6em; height: 0.6em; border: 1.5px solid var(--vscode-descriptionForeground); border-top-color: transparent; border-radius: 50%; animation: turn 1s linear infinite; }
@keyframes turn { to { transform: rotate(1turn); } }
.switch { appearance: none; flex: none; box-sizing: border-box; position: relative; width: 28px; height: 16px; margin: 0; border: 1px solid var(--vscode-contrastBorder, transparent); border-radius: 8px; background: var(--vscode-scrollbarSlider-hoverBackground); cursor: pointer; }
.switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; border-radius: 50%; background: var(--vscode-button-foreground); }
.switch:checked { background: var(--vscode-button-background); }
.switch:checked::after { left: 14px; }
.vscode-high-contrast .switch { background: transparent; }
.vscode-high-contrast .switch::after { background: var(--vscode-foreground); }
.vscode-high-contrast .switch:checked { background: var(--vscode-foreground); }
.vscode-high-contrast .switch:checked::after { background: var(--vscode-editor-background); }
@media (prefers-reduced-motion: reduce) { .busy i::before { animation: none; } }
`;

/** Of a page that fills an editor tab. */
export const TAB_STYLE = `body { padding: 0; }
#root { --line: var(--vscode-panel-border, var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent))); --dim: var(--vscode-descriptionForeground); }
.primary { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
.primary:hover { background: var(--vscode-button-hoverBackground); }
`;

export type StatusKind = "ok" | "busy" | "none" | "warning" | "error";
/** The mark before a line about a state; a page turns the empty one of `busy` into a turning ring. */
export const STATUS_ICONS: Record<StatusKind, string> = { ok: "✓", busy: "", none: "–", warning: "⚠", error: "✕" };
export const STATUS_CLASSES: Record<StatusKind, string> = { ok: "ok", busy: "busy", none: "", warning: "warn", error: "error" };

export const attribute = (name: string, on: boolean) => (on ? ` ${name}` : "");
export const link = (action: string, text: string, { key = "", mine = false, title = "" } = {}) =>
  `<button class="link${mine ? " mine" : ""}" data-action="${action}" data-key="${h(key)}"${title && ` title="${h(title)}"`}>${h(text)}</button>`;
export const options = (values: (readonly [string | number, string])[], selected: string | number | boolean | null) =>
  values.map(([value, text]) => `<option value="${h(String(value))}"${attribute("selected", value === selected)}>${h(text)}</option>`).join("");
export const switchHtml = (key: string, label: string, on: boolean, disabled: boolean, id = "") =>
  `<input type="checkbox" role="switch" class="switch"${id && ` id="${h(id)}"`} data-key="${h(key)}" aria-label="${h(label)}"${attribute("checked", on)}${attribute("disabled", disabled)}>`;

/** A choice of one, with lines about it under its name. `name`, `lines` and `end`: HTML. */
export const optionHtml = (key: string, value: string, name: string, lines: string[], { chosen, live, end = "" }: { chosen: boolean; live: boolean; end?: string }) =>
  `<label class="option"><input type="radio" name="${key}" data-key="${key}" value="${h(value)}"${attribute("checked", chosen)}${attribute("disabled", !live)}>
<span>${name}</span>${end}${lines.map((line) => `<small class="line">${line}</small>`).join("")}</label>`;

type ButtonOptions = { key?: string; className?: string; pressed?: boolean | null; disabled?: boolean; title?: string };
export const button = (action: string, text: string, { key = "", className = "", pressed = null, disabled = false, title = "" }: ButtonOptions = {}) =>
  `<button data-action="${action}" data-key="${h(key)}"${className && ` class="${className}"`}${pressed === null ? "" : ` aria-pressed="${pressed}"`}${title && ` title="${h(title)}"`}${attribute("disabled", disabled)}>${h(text)}</button>`;

/** Those of one part of a page, whose actions start with its name. */
export const buttonsOf = (part: string) => (action: string, text: string, options?: ButtonOptions) => button(`${part}:${action}`, text, options);
