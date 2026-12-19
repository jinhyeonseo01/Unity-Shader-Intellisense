/** Synchronous tools and interactive hosts drive the same analysis steps. */
export function finishSteps<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export async function finishCooperatively<T>(
  steps: Generator<void, T>,
  yieldControl: () => Promise<void>,
  obsolete: () => boolean,
): Promise<T | null> {
  for (;;) {
    if (obsolete()) {
      steps.return(undefined as never);
      return null;
    }
    const step = steps.next();
    if (step.done) return step.value;
    await yieldControl();
  }
}
