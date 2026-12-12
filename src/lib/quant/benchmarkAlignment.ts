import type { MarketPrice } from "@/types/market";

/** Both provider series are chronological. Carry closes across interior calendar gaps only. */
export function alignBenchmarkEquity(dates: string[], benchmark: MarketPrice[], capital: number): (number | null)[] {
  const quotes = benchmark.filter(({ close }) => Number.isFinite(close) && close > 0);
  const lastDate = quotes.at(-1)?.date;
  let index = 0;
  let close: number | null = null;
  let startingClose: number | null = null;

  return dates.map((date) => {
    while (index < quotes.length && quotes[index].date <= date) {
      close = quotes[index++].close;
    }
    if (close === null || !lastDate || date > lastDate) return null;
    startingClose ??= close;
    return capital * (close / startingClose);
  });
}

export function benchmarkReturnBetween(start: number | null, end: number | null): number | null {
  return start !== null && start > 0 && end !== null && end > 0 ? end / start - 1 : null;
}
