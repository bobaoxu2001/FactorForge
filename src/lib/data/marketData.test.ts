import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoricalPriceResult } from "@/types/market";

// Exercises the watchlist fan-out layer above the composite provider:
// mixed-provider universes, partial-universe fallbacks, cache behavior after a
// rejection, and the concurrency cap. The composite provider itself is mocked
// per symbol so every scenario is deterministic and offline.

const CACHE_KEY = "__factorforgeWatchlistPriceCache";

function makeResult(
  symbol: string,
  source: HistoricalPriceResult["quality"]["source"],
  overrides: Partial<HistoricalPriceResult> = {},
): HistoricalPriceResult {
  const isFallback = source === "fallback";
  return {
    symbol,
    range: "3y",
    prices: Array.from({ length: 30 }, (_, i) => ({
      date: new Date(2024, 0, 2 + i).toISOString().slice(0, 10),
      open: 100,
      high: 100,
      low: 100,
      close: 100 + i,
      volume: 1_000_000,
    })),
    provider: source,
    isFallback,
    status: isFallback ? "fallback" : "ok",
    message: isFallback ? "synthetic" : "ok",
    updatedAt: "",
    quality: { adjusted: !isFallback, source, fetchedAt: "", rows: 30, firstDate: "", lastDate: "" },
    ...overrides,
  };
}

describe("getWatchlistPrices — watchlist fan-out", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as Record<string, unknown> & typeof globalThis)[CACHE_KEY as never];
    // Skip the snapshot race so the mocked composite results are what we assert on.
    process.env.MARKET_LIVE_WAIT_MS = "0";
    delete process.env.MARKET_FETCH_CONCURRENCY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    delete (globalThis as Record<string, unknown> & typeof globalThis)[CACHE_KEY as never];
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps per-symbol provider labels in a mixed-provider universe", async () => {
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAA", "BBB", "CCC"] }));
    const bySymbol: Record<string, HistoricalPriceResult> = {
      AAA: makeResult("AAA", "yahoo"),
      BBB: makeResult("BBB", "polygon"),
      CCC: makeResult("CCC", "fallback"),
    };
    vi.doMock("./providers/composite", () => ({
      fetchHistoricalPricesComposite: vi.fn(async (symbol: string) => bySymbol[symbol]),
    }));

    const mod = await import("./marketData");
    const prices = await mod.getWatchlistPrices("3y");

    expect(Object.keys(prices).sort()).toEqual(["AAA", "BBB", "CCC"]);
    expect(prices.AAA.quality.source).toBe("yahoo");
    expect(prices.BBB.quality.source).toBe("polygon");
    expect(prices.CCC.quality.source).toBe("fallback");
    // Partial universe: only the symbol that exhausted real providers is
    // labeled fallback — a fallback neighbor never taints real results.
    expect(prices.AAA.isFallback).toBe(false);
    expect(prices.BBB.isFallback).toBe(false);
    expect(prices.CCC.isFallback).toBe(true);
  });

  it("serves every symbol even when the whole universe degrades to fallback", async () => {
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAA", "BBB"] }));
    vi.doMock("./providers/composite", () => ({
      fetchHistoricalPricesComposite: vi.fn(async (symbol: string) => makeResult(symbol, "fallback")),
    }));

    const mod = await import("./marketData");
    const prices = await mod.getWatchlistPrices("3y");

    expect(Object.keys(prices)).toHaveLength(2);
    expect(Object.values(prices).every((r) => r.isFallback)).toBe(true);
    expect(Object.values(prices).every((r) => r.status === "fallback")).toBe(true);
  });

  it("caches the fan-out and does not refetch within the TTL", async () => {
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAA", "BBB"] }));
    const fetchFn = vi.fn(async (symbol: string) => makeResult(symbol, "yahoo"));
    vi.doMock("./providers/composite", () => ({ fetchHistoricalPricesComposite: fetchFn }));

    const mod = await import("./marketData");
    await mod.getWatchlistPrices("3y");
    await mod.getWatchlistPrices("3y");

    expect(fetchFn).toHaveBeenCalledTimes(2); // once per symbol, not per call
  });

  it("uses observed archive prices when providers fail quickly, without substituting a different range", async () => {
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAPL", "NOARCHIVE"] }));
    vi.doMock("./providers/composite", () => ({
      fetchHistoricalPricesComposite: vi.fn(async (symbol: string, range: HistoricalPriceResult["range"]) =>
        makeResult(symbol, "fallback", { range })),
    }));
    const { getWatchlistPrices } = await import("./marketData");
    const threeYears = await getWatchlistPrices("3y");
    expect(threeYears.AAPL.provider).toContain("snapshot");
    expect(threeYears.AAPL.isFallback).toBe(false);
    expect(threeYears.AAPL.message).toMatch(/unavailable/i);
    expect(threeYears.NOARCHIVE.isFallback).toBe(true);
    const oneYear = await getWatchlistPrices("1y");
    expect(oneYear.AAPL).toMatchObject({ range: "1y", isFallback: true });
  });

  it("keeps completed symbols at the shared deadline and labels the remainder independently", async () => {
    process.env.MARKET_LIVE_WAIT_MS = "50";
    process.env.MARKET_FETCH_CONCURRENCY = "1";
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAPL", "SPY", "MSFT", "NOARCHIVE"] }));
    let finishSlow!: (value: HistoricalPriceResult) => void;
    const slow = new Promise<HistoricalPriceResult>((resolve) => { finishSlow = resolve; });
    const real = makeResult("AAPL", "polygon");
    real.quality.lastDate = "2025-01-01";
    const fetchFn = vi.fn(async (symbol: string) => symbol === "AAPL" ? real : slow);
    vi.doMock("./providers/composite", () => ({ fetchHistoricalPricesComposite: fetchFn }));
    const { getWatchlistPrices } = await import("./marketData");
    vi.useFakeTimers({ now: new Date("2025-01-12T00:00:00Z") });
    const request = getWatchlistPrices();
    await vi.advanceTimersByTimeAsync(50);
    const rows = await request;
    expect(rows.AAPL).toMatchObject({ provider: "polygon", quality: { ageDays: 11, stale: true } });
    for (const symbol of ["SPY", "MSFT"]) {
      expect(rows[symbol].isFallback).toBe(false);
      expect(rows[symbol].provider).toContain("snapshot");
      expect(rows[symbol].message).toContain("50 ms");
    }
    expect(rows.NOARCHIVE).toMatchObject({ isFallback: true, quality: { source: "fallback" } });
    finishSlow(makeResult("SPY", "yahoo"));
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchFn.mock.calls.map(([symbol]) => symbol)).toEqual(["AAPL", "SPY"]);
    expect((await getWatchlistPrices()).SPY.provider).toContain("snapshot");
  });

  it("does not poison the cache when the fan-out rejects", async () => {
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAA"] }));
    const fetchFn = vi
      .fn<(symbol: string) => Promise<HistoricalPriceResult>>()
      .mockRejectedValueOnce(new Error("transient network explosion"))
      .mockImplementation(async (symbol: string) => makeResult(symbol, "yahoo"));
    vi.doMock("./providers/composite", () => ({ fetchHistoricalPricesComposite: fetchFn }));

    const mod = await import("./marketData");
    await expect(mod.getWatchlistPrices("3y")).rejects.toThrow("transient network explosion");

    // The failed promise must have been evicted so the next call retries.
    const prices = await mod.getWatchlistPrices("3y");
    expect(prices.AAA.quality.source).toBe("yahoo");
  });

  it.each(["yahoo", "polygon", "alphaVantage"])(
    "rotates a single busy slot across refreshes and cancels the stalled %s HTTP request",
    async (slowTier) => {
      process.env.MARKET_LIVE_WAIT_MS = "25";
      process.env.MARKET_FETCH_CONCURRENCY = "1";
      process.env.POLYGON_API_KEY = "offline-test";
      process.env.ALPHA_VANTAGE_API_KEY = "offline-test";
      vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAPL", "SPY", "QQQ"] }));
      vi.doUnmock("./providers/composite");
      const requests: string[] = [];
      const tickers: string[] = [];
      let active = 0;
      let peak = 0;
      const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const tier = url.hostname.includes("yahoo") ? "yahoo" : url.hostname.includes("polygon") ? "polygon" : "alphaVantage";
        requests.push(tier);
        if (tier === "yahoo") tickers.push(url.pathname.split("/").at(-1)!);
        if (tier !== slowTier) return new Response(null, { status: 503 });
        active++;
        peak = Math.max(peak, active);
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            active--;
            reject(init.signal!.reason);
          }, { once: true });
        });
      });
      vi.stubGlobal("fetch", fetchStub);
      const { getWatchlistPrices } = await import("./marketData");
      vi.useFakeTimers();
      const tiers = ["yahoo", "polygon", "alphaVantage"];
      const expectedTiers = tiers.slice(0, tiers.indexOf(slowTier) + 1);
      const previous = [];
      for (const symbol of ["AAPL", "SPY", "QQQ", "AAPL"]) {
        const first = getWatchlistPrices();
        const sameRefresh = getWatchlistPrices();
        await vi.advanceTimersByTimeAsync(25);
        const rows = await first;
        expect(await sameRefresh).toBe(rows);
        expect(await getWatchlistPrices()).toBe(rows);
        expect(Object.keys(rows)).toEqual(["AAPL", "SPY", "QQQ"]);
        expect(rows[symbol].message).toMatch(/timed out/i);
        for (const row of Object.values(rows).filter((row) => row.symbol !== symbol)) {
          expect(row.message).toMatch(/not started/i);
        }
        expect(active).toBe(0);
        expect(requests.splice(0)).toEqual(expectedTiers);
        previous.push(rows);
        await vi.advanceTimersByTimeAsync(5 * 60_000 + 1);
      }
      expect(peak).toBe(1);
      expect(tickers).toEqual(["AAPL", "SPY", "QQQ", "AAPL"]);
      expect(previous[0].SPY.message).toMatch(/not started/i);
      expect(previous[1].SPY.message).toMatch(/timed out/i);
    },
  );

  it("respects MARKET_FETCH_CONCURRENCY as a cap on in-flight fetches", async () => {
    process.env.MARKET_FETCH_CONCURRENCY = "1";
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAA", "BBB", "CCC", "DDD"] }));

    let inFlight = 0;
    let maxInFlight = 0;
    vi.doMock("./providers/composite", () => ({
      fetchHistoricalPricesComposite: vi.fn(async (symbol: string) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        return makeResult(symbol, "yahoo");
      }),
    }));

    const mod = await import("./marketData");
    const prices = await mod.getWatchlistPrices("3y");

    expect(Object.keys(prices)).toHaveLength(4);
    expect(maxInFlight).toBe(1);
  });

  it("shares an unfinished refresh even when its deadline is longer than the cache TTL", async () => {
    const sixMinutes = 6 * 60_000;
    process.env.MARKET_LIVE_WAIT_MS = String(sixMinutes);
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAPL"] }));
    const fetchFn = vi.fn(() => new Promise<HistoricalPriceResult>(() => {}));
    vi.doMock("./providers/composite", () => ({ fetchHistoricalPricesComposite: fetchFn }));
    const { getWatchlistPrices } = await import("./marketData");
    vi.useFakeTimers();
    const earlier = getWatchlistPrices();
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1);
    const later = getWatchlistPrices();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await later).toBe(await earlier);
    expect((await getWatchlistPrices()).AAPL.message).toMatch(/timed out/i);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("falls back to the committed snapshot when live providers exceed the wait budget", async () => {
    // Both symbols have committed history, so neither needs synthetic bars.
    process.env.MARKET_LIVE_WAIT_MS = "1";
    vi.doMock("@/data/watchlist", () => ({ DEFAULT_SYMBOLS: ["AAPL", "SPY"] }));
    vi.doMock("./providers/composite", () => ({
      fetchHistoricalPricesComposite: vi.fn(() => new Promise<HistoricalPriceResult>(() => {})),
    }));

    const mod = await import("./marketData");
    const prices = await mod.getWatchlistPrices("3y");

    const results = Object.values(prices);
    expect(results.length).toBeGreaterThan(0);
    // Snapshot data is real (not synthetic) and labeled as the snapshot source.
    expect(results.every((r) => !r.isFallback)).toBe(true);
    expect(results.every((r) => r.provider.includes("snapshot"))).toBe(true);
    expect(results.every((r) => r.quality.source === "yahoo")).toBe(true);
  });
});
