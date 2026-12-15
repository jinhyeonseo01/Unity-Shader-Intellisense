export const RUNTIME_TRACE_STORAGE_KEY = "shader-ide.debug.runtimeTrace.v1";
export const RUNTIME_TRACE_QUERY_PARAM = "ideTrace";
export const DEFAULT_RUNTIME_TRACE_ENABLED = false;

type TraceHost = typeof globalThis & {
  __SHADER_IDE_RUNTIME_TRACE__?: boolean;
  __SHADER_IDE_RUNTIME_TRACE_EVENTS__?: Array<Record<string, unknown>>;
  location?: { href?: string };
};

declare global {
  interface Window {
    __SHADER_IDE_RUNTIME_TRACE__?: boolean;
    __SHADER_IDE_RUNTIME_TRACE_EVENTS__?: Array<Record<string, unknown>>;
  }
}

let runtimeTraceEnabledCache: boolean | null = null;
let runtimeTraceSequence = 0;
const MAX_RUNTIME_TRACE_EVENTS = 4000;

function truncateString(value: string, max = 160): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max)}…(${value.length})`;
}

function summarizeForTrace(
  value: unknown,
  depth = 0,
  options?: {
    maxObjectKeys?: number;
  },
): unknown {
  const maxObjectKeys = options?.maxObjectKeys ?? 12;
  if (value == null || typeof value === "boolean" || typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    return truncateString(value);
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: truncateString(value.stack || "", 260),
    };
  }
  if (Array.isArray(value)) {
    if (depth >= 2) {
      return { type: "array", length: value.length };
    }
    return {
      type: "array",
      length: value.length,
      sample: value.slice(0, 6).map((item) => summarizeForTrace(item, depth + 1, options)),
    };
  }
  if (value instanceof Set) {
    return {
      type: "set",
      size: value.size,
      sample: [...value].slice(0, 6).map((item) => summarizeForTrace(item, depth + 1, options)),
    };
  }
  if (value instanceof Map) {
    return {
      type: "map",
      size: value.size,
      sample: [...value.entries()].slice(0, 6).map(([key, nested]) => ({
        key: summarizeForTrace(key, depth + 1, options),
        value: summarizeForTrace(nested, depth + 1, options),
      })),
    };
  }
  if (typeof value === "object") {
    const objectValue = value as Record<string, unknown>;
    const summary: Record<string, unknown> = {};
    const keys = Object.keys(objectValue);
    const limitedKeys = Number.isFinite(maxObjectKeys) ? keys.slice(0, maxObjectKeys) : keys;
    for (const key of limitedKeys) {
      const nested = objectValue[key];
      if (key === "source" || key === "markdown" || key === "html" || key === "content") {
        summary[`${key}Length`] = String(nested || "").length;
        continue;
      }
      if (key === "documentSnapshot" && nested && typeof nested === "object") {
        const snapshot = nested as Record<string, unknown>;
        const sourceLength = snapshot.sourceLength;
        summary.documentSnapshot = {
          version: snapshot.version ?? null,
          sourceLength: typeof sourceLength === "number"
            ? sourceLength
            : String(snapshot.source || "").length,
        };
        continue;
      }
      summary[key] = depth >= 2
        ? truncateString(String(nested), 80)
        : summarizeForTrace(nested, depth + 1, options);
    }
    if (Number.isFinite(maxObjectKeys) && keys.length > limitedKeys.length) {
      summary.__truncatedKeys = keys.length - limitedKeys.length;
    }
    return summary;
  }
  return String(value);
}

function parseTraceToggle(raw: string | null | undefined): boolean | null {
  const normalized = String(raw || "").trim().toLowerCase();
  if (!normalized) return null;
  if (["1", "true", "on", "yes"].includes(normalized)) return true;
  if (["0", "false", "off", "no"].includes(normalized)) return false;
  return null;
}

export function isRuntimeTraceEnabled(): boolean {
  const host = globalThis as TraceHost;
  if (typeof host.__SHADER_IDE_RUNTIME_TRACE__ === "boolean") {
    runtimeTraceEnabledCache = host.__SHADER_IDE_RUNTIME_TRACE__;
    return runtimeTraceEnabledCache;
  }
  if (runtimeTraceEnabledCache !== null) {
    return runtimeTraceEnabledCache;
  }
  try {
    const href = typeof host.location?.href === "string" ? host.location.href : "";
    const url = new URL(href);
    const queryValue = parseTraceToggle(url.searchParams.get(RUNTIME_TRACE_QUERY_PARAM));
    if (queryValue !== null) {
      runtimeTraceEnabledCache = queryValue;
      return queryValue;
    }
  } catch {
    // Ignore invalid runtime URL state.
  }
  try {
    const storageValue = parseTraceToggle(window.localStorage.getItem(RUNTIME_TRACE_STORAGE_KEY));
    if (storageValue !== null) {
      runtimeTraceEnabledCache = storageValue;
      return storageValue;
    }
  } catch {
    // Ignore localStorage access failures and fall back to default.
  }
  runtimeTraceEnabledCache = DEFAULT_RUNTIME_TRACE_ENABLED;
  return runtimeTraceEnabledCache;
}

export function setRuntimeTraceEnabled(enabled: boolean): void {
  runtimeTraceEnabledCache = !!enabled;
  const host = globalThis as TraceHost;
  host.__SHADER_IDE_RUNTIME_TRACE__ = runtimeTraceEnabledCache;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RUNTIME_TRACE_STORAGE_KEY, runtimeTraceEnabledCache ? "1" : "0");
  } catch {
    // Ignore storage failures; runtime cache still takes effect for this page.
  }
}

export function traceRuntime(
  category: string,
  event: string,
  detail?: Record<string, unknown>,
): void {
  if (!isRuntimeTraceEnabled()) return;
  runtimeTraceSequence += 1;
  const atPerfMs = Math.round(performance.now() * 10) / 10;
  const payload: Record<string, unknown> = {
    seq: runtimeTraceSequence,
    at: new Date().toISOString(),
    atPerfMs,
    category,
    event,
  };
  if (detail && Object.keys(detail).length > 0) {
    payload.detail = summarizeForTrace(detail, 0, { maxObjectKeys: Number.POSITIVE_INFINITY });
  }
  const host = globalThis as TraceHost;
  const traceEvents = host.__SHADER_IDE_RUNTIME_TRACE_EVENTS__ || [];
  traceEvents.push(payload);
  if (traceEvents.length > MAX_RUNTIME_TRACE_EVENTS) {
    traceEvents.splice(0, traceEvents.length - MAX_RUNTIME_TRACE_EVENTS);
  }
  host.__SHADER_IDE_RUNTIME_TRACE_EVENTS__ = traceEvents;
  const consolePayload: Record<string, unknown> = {
    ...payload,
    detail: detail && Object.keys(detail).length > 0
      ? summarizeForTrace(detail, 0, { maxObjectKeys: 12 })
      : undefined,
  };
  console.log("[shader-ide][trace]", consolePayload);
}

export function traceRuntimeError(
  category: string,
  event: string,
  error: unknown,
  detail?: Record<string, unknown>,
): void {
  if (!isRuntimeTraceEnabled()) return;
  traceRuntime(category, event, {
    ...(detail || {}),
    error,
  });
}
