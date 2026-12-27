import type { HistoricalPriceResult, PriceRange } from "@/types/market";
import { DEFAULT_SYMBOLS } from "@/data/watchlist";
import fixtureSnapshot from "@/__fixtures__/yahoo-snapshot.json";
import { fetchHistoricalPricesComposite } from "./providers/composite";
import { buildFallbackPrices } from "./providers/fallback";
import { priceFreshness } from "./freshness";

const LIVE_DATA_WAIT_MS = 2_000;
const WATCHLIST_PRICE_CACHE_MAX_AGE_MS = 5 * 60 * 1000;
export const SNAPSHOT_PROVIDER = "Yahoo Finance chart API snapshot";

interface CachedWatchlistPrices {
  expiresAt: number;
  promise: Promise<Record<string, HistoricalPriceResult>>;
  cursor: { nextIndex: number };
}

const watchlistPriceCacheKey = "__factorforgeWatchlistPriceCache";
const globalWatchlistPriceCache = globalThis as typeof globalThis & {
  __factorforgeWatchlistPriceCache?: Map<string, CachedWatchlistPrices>;
};
const watchlistPriceCache =
  globalWatchlistPriceCache[watchlistPriceCacheKey] ?? new Map<string, CachedWatchlistPrices>();
globalWatchlistPriceCache[watchlistPriceCacheKey] = watchlistPriceCache;

export async function getHistoricalPrices(
  symbol: string,
  range: PriceRange = "3y",
  signal?: AbortSignal,
): Promise<HistoricalPriceResult> {
  const normalized = symbol.trim().toUpperCase();
  if (process.env.FACTORFORGE_SNAPSHOT_ONLY === "1") {
    const reason = "Live requests disabled by snapshot mode.";
    const archived = range === "3y" ? snapshotForSymbol(normalized, reason) : undefined;
    return archived ?? buildFallbackPrices(normalized, range, `${reason} No matching archive. Using synthetic bars.`);
  }
  const result = await fetchHistoricalPricesComposite(normalized, range, signal);
  if (result.isFallback) {
    return range === "3y" ? snapshotForSymbol(normalized, "Live providers were unavailable.") ?? result : result;
  }
  return { ...result, quality: { ...result.quality, ...priceFreshness(result.quality.lastDate) } };
}

// Fan-out fetches respect a small concurrency cap. The fallback providers
// (Polygon / Alpha Vantage free tiers) rate-limit aggressively — ~5 requests/min —
// so blasting all watchlist symbols at once with Promise.all tends to trigger 429s the
// moment Yahoo is unavailable. A cap of 8 keeps live Yahoo demos crisp while
// still avoiding an unbounded burst. Override with MARKET_FETCH_CONCURRENCY.
function fetchConcurrency(): number {
  const raw = Number(process.env.MARKET_FETCH_CONCURRENCY);
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 8;
}

function liveDataWaitMs(): number {
  const raw = Number(process.env.MARKET_LIVE_WAIT_MS);
  if (Number.isFinite(raw) && raw >= 0) return Math.floor(raw);
  return LIVE_DATA_WAIT_MS;
}

export async function getWatchlistPrices(range: PriceRange = "3y") {
  const concurrency = fetchConcurrency();
  const snapshots = process.env.FACTORFORGE_SNAPSHOT_ONLY === "1";
  const waitMs = range === "3y" && !snapshots ? liveDataWaitMs() : 0;
  const cacheKey = `${range}::${concurrency}::${waitMs}::${snapshots}`;
  const now = Date.now();
  const cached = watchlistPriceCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.promise;

  const cursor = { nextIndex: cached?.cursor?.nextIndex ?? 0 };
  const promise = getWatchlistPricesUncached(range, concurrency, waitMs, cursor);
  // Share even a refresh with a configured deadline longer than the cache TTL.
  const entry = { expiresAt: waitMs > 0 ? Infinity : now + WATCHLIST_PRICE_CACHE_MAX_AGE_MS, promise, cursor };
  watchlistPriceCache.set(cacheKey, entry);

  try {
    const rows = await promise;
    if (waitMs > 0) entry.expiresAt = Date.now() + WATCHLIST_PRICE_CACHE_MAX_AGE_MS;
    return rows;
  } catch (error) {
    if (watchlistPriceCache.get(cacheKey) === entry) watchlistPriceCache.delete(cacheKey);
    throw error;
  }
}

async function getWatchlistPricesUncached(
  range: PriceRange,
  concurrency: number,
  waitMs: number,
  cursor: CachedWatchlistPrices["cursor"],
): Promise<Record<string, HistoricalPriceResult>> {
  const completed = new Map<string, HistoricalPriceResult>();
  const started = new Set<string>();
  const cancellation = waitMs > 0 ? new AbortController() : undefined;
  let remaining = DEFAULT_SYMBOLS.length;
  let closed = false;
  async function loadSymbols() {
    while (!closed && remaining > 0) {
      remaining--;
      const symbol = DEFAULT_SYMBOLS[cursor.nextIndex];
      cursor.nextIndex = (cursor.nextIndex + 1) % DEFAULT_SYMBOLS.length;
      started.add(symbol);
      const row = await getHistoricalPrices(symbol, range, cancellation?.signal);
      if (!closed) completed.set(symbol, row);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, DEFAULT_SYMBOLS.length) }, loadSymbols);
  const finished = Promise.all(workers);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (waitMs > 0) {
      const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, waitMs); });
      await Promise.race([finished, deadline]);
    } else {
      await finished;
    }
  } finally {
    closed = true;
    clearTimeout(timer);
    if (started.size > completed.size) cancellation?.abort();
  }

  // Preserve completed requests and watchlist order. A slow symbol can only
  // change its own provenance; late completions cannot mutate cached rows.
  return Object.fromEntries(DEFAULT_SYMBOLS.map((symbol) => {
    const row = completed.get(symbol);
    if (row) return [symbol, row];
    const reason = started.has(symbol)
      ? `Provider request timed out at the ${waitMs} ms page deadline.`
      : `Provider request was not started before the ${waitMs} ms page deadline.`;
    return [symbol, snapshotForSymbol(symbol, reason)
      ?? buildFallbackPrices(symbol, range, `${reason} No committed history for this symbol; using synthetic bars.`)];
  }));
}

function snapshotForSymbol(symbol: string, reason: string, now: Date = new Date()): HistoricalPriceResult | undefined {
  const result = (fixtureSnapshot as Record<string, HistoricalPriceResult | undefined>)[symbol];
  if (!result) return undefined;
  const { ageDays, stale } = priceFreshness(result.quality.lastDate, now);
  const ageNote = stale ? ` STALE: last bar ${result.quality.lastDate} is ${ageDays} days old.` : "";
  return {
    ...result,
    provider: SNAPSHOT_PROVIDER,
    message: `${reason} Using the committed Yahoo price history.${ageNote}`,
    quality: { ...result.quality, ageDays, stale },
  };
}

export function buildSnapshotPrices(waitMs: number, now: Date = new Date()): HistoricalPriceResult[] {
  return DEFAULT_SYMBOLS.map((symbol) => {
    const row = snapshotForSymbol(symbol, `No observed provider response within the ${waitMs} ms page budget.`, now);
    if (!row) throw new Error(`Missing committed Yahoo snapshot for ${symbol}`);
    return row;
  });
}
