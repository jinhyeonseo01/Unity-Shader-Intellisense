// Toolbar activity with amounts: formatting, the 200 ms delay,
// amounts that only grow and stay within the total, the bar's value, "+N" for
// other tasks, and the label (the live region's text) staying put while only
// the amount changes.
import {
  formatActivityAmount,
  mountActivityView,
  trackActivity,
  trackProgress,
  type ActivityRelabel,
  type ActivityReport,
} from "../../../apps/site/src/scripts/shader-ide/viewer/activity";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// Reads text through a call so assertions do not narrow it for later checks.
const textOf = (element: { textContent: string }): string => element.textContent;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class FakeElement {
  hidden = false;
  textContent = "";
  title = "";
  readonly attributes = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly styleProps = new Map<string, string>();
  readonly children = new Map<string, FakeElement>();
  labelWrites = 0;
  classList = {
    toggle: (name: string, on: boolean) => (on ? this.classes.add(name) : this.classes.delete(name)),
  };
  style = {
    setProperty: (name: string, value: string) => this.styleProps.set(name, value),
    removeProperty: (name: string) => this.styleProps.delete(name),
  };
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  addEventListener(): void {}
  querySelector(selector: string): FakeElement | null {
    return this.children.get(selector) ?? null;
  }
}

function makeView() {
  const root = new FakeElement();
  const parts = {
    bar: new FakeElement(),
    label: new FakeElement(),
    amount: new FakeElement(),
    more: new FakeElement(),
    button: new FakeElement(),
  };
  root.children.set("[data-ide-activity-bar]", parts.bar);
  root.children.set("[data-ide-activity-label]", parts.label);
  root.children.set("[data-ide-activity-amount]", parts.amount);
  root.children.set("[data-ide-activity-more]", parts.more);
  root.children.set("[data-ide-activity-action]", parts.button);
  // Count writes to the label: it is the live region's text.
  let labelText = "";
  Object.defineProperty(parts.label, "textContent", {
    get: () => labelText,
    set: (value: string) => {
      labelText = value;
      parts.label.labelWrites += 1;
    },
  });
  mountActivityView(root as unknown as HTMLElement, (key, params) => `${key}${params ? JSON.stringify(params) : ""}`);
  return { root, ...parts };
}

async function main(): Promise<void> {
  // Formatting
  assert(formatActivityAmount(23, 125, "count") === "23/125 · 18%", "count with total");
  assert(formatActivityAmount(7, null, "count") === "7", "count without total");
  assert(formatActivityAmount(125, 125, "count") === "125/125 · 100%", "count at the end");
  assert(formatActivityAmount(1258291, 3565158, "bytes") === "1.2/3.4 MB · 35%", `bytes MB: ${formatActivityAmount(1258291, 3565158, "bytes")}`);
  assert(formatActivityAmount(51200, 337920, "bytes") === "50/330 KB · 15%", `bytes KB: ${formatActivityAmount(51200, 337920, "bytes")}`);
  assert(formatActivityAmount(2048, null, "bytes") === "2 KB", "bytes without total");

  const view = makeView();
  assert(view.root.hidden, "hidden with no task");

  // A task that ends within the delay never shows.
  await trackActivity({ key: "activity.index.manifest" }, sleep(50));
  await sleep(220);
  assert(view.root.hidden, "a task under 200 ms stays hidden");

  // A progress task: shows after the delay with its amount and a filled bar.
  let report!: ActivityReport;
  let relabel!: ActivityRelabel;
  let finish!: () => void;
  const work = trackProgress({ key: "activity.analyze", params: { file: "Lit.shader" } }, "count", (r, l) => {
    report = r;
    relabel = l;
    return new Promise<void>((resolve) => (finish = resolve));
  });
  report(3, 125);
  await sleep(230);
  assert(!view.root.hidden, "shown after the delay");
  assert(textOf(view.amount) === "3/125 · 2%", `amount: ${view.amount.textContent}`);
  assert(view.bar.classes.has("is-determinate"), "bar is determinate with a total");
  assert(view.bar.attributes.get("aria-valuenow") === "3" && view.bar.attributes.get("aria-valuemax") === "125", "bar value");
  const writesAfterShow = view.label.labelWrites;

  // Amounts only grow, stay within the total, and repaint at most every 100 ms.
  report(60, 125);
  report(40, 125);
  report(500, 125);
  await sleep(130);
  assert(textOf(view.amount) === "125/125 · 100%", `clamped and monotonic: ${view.amount.textContent}`);
  assert(view.label.labelWrites === writesAfterShow, "the label is not rewritten when only the amount changes");

  // A second task: "+1" with its name in the title; the newest is shown.
  let finishOther!: () => void;
  const other = trackActivity({ key: "activity.index.search" }, new Promise<void>((resolve) => (finishOther = resolve)));
  await sleep(230);
  assert(textOf(view.more) === "+1" && !view.more.hidden, `badge: ${view.more.textContent}`);
  assert(view.more.title.includes("activity.analyze"), "badge title lists the other task");
  assert(view.amount.hidden, "the newest task (no amount) hides the amount");
  assert(!view.bar.classes.has("is-determinate"), "the newest task without a total slides");
  finishOther();
  await other;
  await sleep(10);
  assert(view.more.hidden, "badge hidden with one task");

  // The next step: a new label, the amount starts over (unknown).
  relabel({ key: "activity.index.unit" });
  await sleep(10);
  assert(view.label.textContent === "activity.index.unit", `relabel: ${view.label.textContent}`);
  assert(view.amount.hidden && !view.bar.classes.has("is-determinate"), "relabel clears the amount");

  finish();
  await work;
  await sleep(10);
  assert(view.root.hidden, "hidden after the last task");

  // A total that was an upper bound: the task ends at 100% for a moment.
  const early = trackProgress({ key: "activity.index.source" }, "count", async (r) => {
    r(2, 10);
    await sleep(320);
  });
  await early;
  assert(textOf(view.amount) === "10/10 · 100%" && !view.root.hidden, `ends at 100%: ${view.amount.textContent}`);
  await sleep(200);
  assert(view.root.hidden, "hidden after the 100% moment");

  // A count without a total shows the count only.
  const counting = trackProgress({ key: "activity.index.source" }, "count", async (r) => {
    await sleep(220);
    r(4);
    await sleep(200);
  });
  await sleep(360);
  assert(textOf(view.amount) === "4" && !view.bar.classes.has("is-determinate"), `count only: ${view.amount.textContent}`);
  await counting;

  process.stdout.write("[check-activity-progress] ok\n");
}

main().catch((error) => {
  process.stderr.write(`[check-activity-progress] error: ${String(error?.stack ?? error)}\n`);
  process.exitCode = 1;
});
