// What a page exchanges with the graph it holds: the texts it gives, and the state it keeps.

import type { ReferenceGraphSettings } from "./graph-settings";

export type GraphTextKey =
  | "toolbar.aria" | "history.back" | "history.forward" | "depth.up" | "depth.down" | "depth.less" | "depth.more"
  | "pass.label" | "pass.all" | "toggle.redundant" | "toggle.redundant.title" | "toggle.groups" | "toggle.groups.title"
  | "zoom.in" | "zoom.out" | "zoom.reset" | "zoom.fit" | "zoom.focus" | "canvas.aria" | "column.includes" | "column.includers"
  | "badge.down" | "badge.up" | "badge.collapse" | "folder.aria" | "more" | "status.summary" | "status.selected"
  | "menu.focus" | "menu.copyPath" | "menu.path" | "crumbs.find" | "view.label" | "view.neighbors" | "view.structure"
  | "direction.label" | "direction.lr" | "direction.tb" | "status.structure" | "status.path" | "status.collapsed"
  | "path.clear" | "loading" | "tree.again";

/** The world's offset on the canvas, in pixels, and its zoom. */
export type Viewport = { x: number; y: number; scale: number };

/** Everything a page needs to draw the same graph again. */
export type GraphViewState = {
  focus: string;
  settings: ReferenceGraphSettings;
  /** Pass of a `.shader` focus, by name. */
  pass: string | null;
  /** The files centered before this one, and after it. */
  back: string[];
  forward: string[];
  selected: string | null;
  /** Null: not placed yet. */
  viewport: Viewport | null;
};
