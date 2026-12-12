import type { MarketPrice } from "@/types/market";

export function utcSession(timestampMs: number): string | null {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return null;
  const date = new Date(timestampMs);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

/** Validate rounded execution prices before counting sessions or measuring freshness. */
export function normalizeDailyBars(rows: (MarketPrice | null)[]): MarketPrice[] {
  const today = new Date().toISOString().slice(0, 10);
  const byDate = new Map<string, MarketPrice>();
  for (const row of rows) {
    if (!row) continue;
    const { date, open, high, low, close, volume } = row;
    if (date > today || utcSession(Date.parse(date)) !== date) continue;
    if (![open, high, low, close, volume].every(Number.isFinite)) continue;
    if (volume < 0 || low <= 0 || low > Math.min(open, close) || high < Math.max(open, close)) continue;
    // A revised session replaces the earlier bar instead of creating a second fill.
    byDate.set(date, row);
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
