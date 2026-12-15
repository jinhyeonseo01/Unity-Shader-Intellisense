// Work in progress that the user waits for: index loads,
// source fetches, worker analyses. Producers call `trackActivity` (no amount
// known) or `trackProgress` (they report how much is done). The toolbar shows
// the newest task's label, its amount ("23/125 · 18%", or "1.2/3.4 MB · 35%"),
// a bar along the toolbar's bottom edge (filled to the share when the total is
// known, sliding when it is not) and "+N" when other tasks run too.
// Tasks that finish within SHOW_DELAY_MS never show (no flicker). No time
// estimates: the amounts are counts the user can check.
//
// `setActivityNotice` shows one persistent message with an action button
// (index unavailable → retry, index outdated → reload).

import type { ViewerTextKey } from "../i18n-types";

export type ActivityLabel = { key: ViewerTextKey; params?: Record<string, string | number> };
export type ActivityNotice = {
  key: ViewerTextKey;
  params?: Record<string, string | number>;
  actionKey: ViewerTextKey;
  action: () => void;
  error?: boolean;
};
/** What a progress amount counts: items (files, includes) or bytes. */
export type ActivityUnit = "count" | "bytes";
/** Reports how much of a task is done; `total` is optional (unknown totals show the count only). */
export type ActivityReport = (done: number, total?: number | null) => void;

const SHOW_DELAY_MS = 200;
/** Progress repaints at most this often (10 per second). */
const PROGRESS_FRAME_MS = 100;
/** How long a finished task stays at 100% before it goes. */
const FINISH_HOLD_MS = 150;

type Task = {
  id: number;
  label: ActivityLabel;
  unit: ActivityUnit;
  visible: boolean;
  done: number;
  total: number | null;
};
const tasks: Task[] = [];
let nextId = 1;
let notice: ActivityNotice | null = null;
let render: () => void = () => undefined;
let progressFrame: ReturnType<typeof setTimeout> | null = null;

function scheduleProgressRender(): void {
  if (progressFrame) return;
  progressFrame = setTimeout(() => {
    progressFrame = null;
    render();
  }, PROGRESS_FRAME_MS);
}

function startTask(label: ActivityLabel, unit: ActivityUnit): { task: Task; finish: () => void } {
  const task: Task = { id: nextId++, label, unit, visible: false, done: 0, total: null };
  tasks.push(task);
  const timer = setTimeout(() => {
    task.visible = true;
    render();
  }, SHOW_DELAY_MS);
  const remove = () => {
    const i = tasks.indexOf(task);
    if (i >= 0) tasks.splice(i, 1);
    if (task.visible) render();
  };
  const finish = () => {
    clearTimeout(timer);
    // A known total ends at 100% (it may be an upper bound that ends early, or
    // the last amount may still wait for its repaint): show the full bar for a
    // moment instead of vanishing at "48%" or "99%".
    if (task.visible && task.total !== null) {
      task.done = task.total;
      render();
      setTimeout(remove, FINISH_HOLD_MS);
      return;
    }
    remove();
  };
  return { task, finish };
}

export function trackActivity<T>(label: ActivityLabel, work: Promise<T>): Promise<T> {
  const { finish } = startTask(label, "count");
  work.then(finish, finish);
  return work;
}

/** Moves a task to its next step: a new label, and its amount starts over (unknown). */
export type ActivityRelabel = (label: ActivityLabel) => void;

/**
 * Runs `run` as a task whose amount it reports. Amounts only grow (a smaller
 * `done` is ignored) and never pass the total; a total that turns out to be an
 * upper bound simply ends early when the work resolves. `relabel` starts the
 * task's next step (e.g. "loading includes 23/125" → "analyzing").
 */
export function trackProgress<T>(
  label: ActivityLabel,
  unit: ActivityUnit,
  run: (report: ActivityReport, relabel: ActivityRelabel) => Promise<T>,
): Promise<T> {
  const { task, finish } = startTask(label, unit);
  const report: ActivityReport = (done, total) => {
    if (typeof total === "number" && Number.isFinite(total) && total > 0) task.total = Math.max(task.total ?? 0, total);
    const next = task.total === null ? done : Math.min(done, task.total);
    if (!(next > task.done)) return;
    task.done = next;
    if (task.visible) scheduleProgressRender();
  };
  const relabel: ActivityRelabel = (next) => {
    task.label = next;
    task.done = 0;
    task.total = null;
    if (task.visible) render();
  };
  let work: Promise<T>;
  try {
    work = run(report, relabel);
  } catch (error) {
    work = Promise.reject(error);
  }
  work.then(finish, finish);
  return work;
}

export function setActivityNotice(next: ActivityNotice | null): void {
  notice = next;
  render();
}

/** Clears `owned` if it is still the notice shown (another may have replaced it). */
export function clearActivityNotice(owned: ActivityNotice): void {
  if (notice !== owned) return;
  notice = null;
  render();
}

function formatBytes(bytes: number, total: number): string {
  const mb = total >= 1024 * 1024;
  const value = mb ? bytes / (1024 * 1024) : bytes / 1024;
  return mb ? value.toFixed(1) : String(Math.round(value));
}

/** "23/125 · 18%", "1.2/3.4 MB · 35%", or "23" when the total is unknown. */
export function formatActivityAmount(done: number, total: number | null, unit: ActivityUnit): string {
  if (unit === "bytes") {
    if (total === null) return done >= 1024 * 1024 ? `${(done / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(done / 1024)} KB`;
    const suffix = total >= 1024 * 1024 ? "MB" : "KB";
    return `${formatBytes(done, total)}/${formatBytes(total, total)} ${suffix} · ${Math.floor((done / total) * 100)}%`;
  }
  if (total === null) return String(done);
  return `${done}/${total} · ${Math.floor((done / total) * 100)}%`;
}

/** Binds the toolbar element (`[data-ide-activity]`); `text` translates labels in the current locale. */
export function mountActivityView(root: HTMLElement, text: (key: ViewerTextKey, params?: Record<string, string | number>) => string): void {
  const bar = root.querySelector<HTMLElement>("[data-ide-activity-bar]");
  const label = root.querySelector<HTMLElement>("[data-ide-activity-label]");
  const amount = root.querySelector<HTMLElement>("[data-ide-activity-amount]");
  const more = root.querySelector<HTMLElement>("[data-ide-activity-more]");
  const button = root.querySelector<HTMLButtonElement>("[data-ide-activity-action]");
  if (!bar || !label || !amount || !more || !button) return;
  button.addEventListener("click", () => notice?.action());
  render = () => {
    const shown = tasks.filter((task) => task.visible);
    const newest = shown[shown.length - 1];
    bar.hidden = !newest;
    root.classList.toggle("is-error", !!notice?.error);
    const determinate = !!newest && newest.total !== null;
    bar.classList.toggle("is-determinate", determinate);
    if (determinate) {
      const share = Math.min(1, newest.done / (newest.total as number));
      bar.style.setProperty("--ide-activity-share", share.toFixed(3));
      bar.setAttribute("aria-valuemax", String(newest.total));
      bar.setAttribute("aria-valuenow", String(newest.done));
    } else {
      bar.style.removeProperty("--ide-activity-share");
      bar.removeAttribute("aria-valuemax");
      bar.removeAttribute("aria-valuenow");
    }
    // The label is the live region's text: it changes when the task changes,
    // not on every amount (the amount is aria-hidden; the bar carries the value).
    if (notice) {
      label.textContent = text(notice.key, notice.params);
      button.textContent = text(notice.actionKey);
      button.hidden = false;
    } else {
      const next = newest ? text(newest.label.key, newest.label.params) : "";
      if (label.textContent !== next) label.textContent = next;
      bar.setAttribute("aria-label", next);
      button.hidden = true;
    }
    const showAmount = !notice && !!newest && (newest.total !== null || newest.done > 0);
    amount.hidden = !showAmount;
    root.classList.toggle("has-amount", showAmount);
    // Narrow toolbars hide the name next to an amount; it stays on hover.
    amount.title = showAmount ? label.textContent ?? "" : "";
    amount.textContent = showAmount ? formatActivityAmount(newest.done, newest.total, newest.unit) : "";
    const others = notice ? [] : shown.slice(0, -1);
    more.hidden = others.length === 0;
    more.textContent = others.length ? `+${others.length}` : "";
    more.title = others.map((task) => text(task.label.key, task.label.params)).join("\n");
    root.hidden = !newest && !notice;
  };
  render();
}
