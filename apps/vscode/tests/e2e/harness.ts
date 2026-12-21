// A small runner for the tests that run inside VS Code (index.ts): the tests
// run one after another in the order they were registered, each with a time
// limit, and the run fails when any of them fails.

type Test = { name: string; body: () => Promise<void> };

const tests: Test[] = [];
const TIME_LIMIT_MS = 30_000;

export function test(name: string, body: () => Promise<void>): void {
  tests.push({ name, body });
}

export async function runRegisteredTests(): Promise<void> {
  let failed = 0;
  for (const { name, body } of tests) {
    const started = Date.now();
    try {
      await withTimeLimit(body(), TIME_LIMIT_MS);
      console.log(`[e2e] ok ${name} (${Date.now() - started} ms)`);
    } catch (error) {
      failed++;
      console.error(`[e2e] FAIL ${name}\n${error instanceof Error ? error.stack : String(error)}`);
    }
  }
  if (failed > 0) throw new Error(`${failed} of ${tests.length} e2e tests failed`);
}

/** Reads until `accept` takes the value: the server answers editor events asynchronously. */
export async function waitFor<T>(read: () => Thenable<T>, accept: (value: T) => boolean, what: string, timeoutMs = 10_000,
  intervalMs = 100,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (accept(value)) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting until ${what}; last value: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

function withTimeLimit(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Took longer than ${ms} ms`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
