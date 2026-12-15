export type FetchJsonWithRetryOptions = {
  init?: RequestInit;
  cache?: RequestCache;
  retryCount?: number;
  retryBaseDelayMs?: number;
  isRetryableStatus?: (status: number) => boolean;
};

export function isRetryableHttpStatusDefault(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function waitDelay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, Math.max(0, Math.floor(ms)));
  });
}

export async function fetchJsonWithRetry<T>(
  url: string,
  options?: FetchJsonWithRetryOptions,
): Promise<T> {
  const retryCount = Math.max(0, Math.floor(Number(options?.retryCount || 0)));
  const retryBaseDelayMs = Math.max(0, Math.floor(Number(options?.retryBaseDelayMs || 180)));
  const isRetryableStatus = options?.isRetryableStatus || isRetryableHttpStatusDefault;

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        credentials: "same-origin",
        cache: options?.cache || "no-store",
        ...(options?.init || {}),
      });
    } catch (error) {
      if (attempt >= retryCount) throw error;
      // eslint-disable-next-line no-await-in-loop
      await waitDelay(retryBaseDelayMs * (attempt + 1));
      continue;
    }

    if (!response.ok) {
      const shouldRetry = attempt < retryCount && isRetryableStatus(response.status);
      if (!shouldRetry) {
        throw new Error(`failed to fetch: ${url} (${response.status})`);
      }
      // eslint-disable-next-line no-await-in-loop
      await waitDelay(retryBaseDelayMs * (attempt + 1));
      continue;
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      if (attempt >= retryCount) throw error;
      // eslint-disable-next-line no-await-in-loop
      await waitDelay(retryBaseDelayMs * (attempt + 1));
    }
  }

  throw new Error(`failed to fetch: ${url}`);
}

export async function fetchJsonNoStore<T>(url: string, init?: RequestInit): Promise<T> {
  return fetchJsonWithRetry<T>(url, {
    init,
    cache: "no-store",
    retryCount: 0,
  });
}
