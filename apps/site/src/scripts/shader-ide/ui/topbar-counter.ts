import { fetchJsonNoStore } from "../../shared/http/fetch-json";

const SITE_COUNTER_API_PATH = "/api/site-counter";
const SITE_COUNTER_NUMBER_FORMAT = new Intl.NumberFormat("en-US");

function toCounterValue(value: unknown): number | null {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.trunc(number);
}

function formatTopbarCounterText(totalVisits: number | null, dailyVisits: number | null): string {
  const totalText = totalVisits === null ? "-" : SITE_COUNTER_NUMBER_FORMAT.format(totalVisits);
  const todayText = dailyVisits === null ? "-" : SITE_COUNTER_NUMBER_FORMAT.format(dailyVisits);
  return `total: ${totalText} today: ${todayText}`;
}

function setTopbarCounterText(
  topbarCounterEl: HTMLElement,
  payload?: { totalVisits?: unknown; dailyVisits?: unknown },
): void {
  const totalVisits = payload ? toCounterValue(payload.totalVisits) : null;
  const dailyVisits = payload ? toCounterValue(payload.dailyVisits) : null;
  topbarCounterEl.textContent = formatTopbarCounterText(totalVisits, dailyVisits);
}

export async function refreshTopbarCounter(topbarCounterEl: HTMLElement): Promise<void> {
  setTopbarCounterText(topbarCounterEl);
  try {
    const payload = await fetchJsonNoStore<{ totalVisits?: unknown; dailyVisits?: unknown }>(
      SITE_COUNTER_API_PATH,
      {
        headers: { Accept: "application/json" },
        keepalive: true,
      },
    );
    setTopbarCounterText(topbarCounterEl, payload);
  } catch {
    // Keep placeholder text on failure; counter is non-critical UX.
  }
}
