// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SYMBOLS, UNIVERSE } from "@/data/watchlist";
import { getUniverseFundamentals } from "./fundamentals";
import { getHistoricalPrices, getWatchlistPrices, SNAPSHOT_PROVIDER } from "./marketData";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("CI market snapshot mode", () => {
  it("never tries a provider, even with credentials and a zero price deadline", async () => {
    vi.stubEnv("FACTORFORGE_SNAPSHOT_ONLY", "1");
    vi.stubEnv("MARKET_LIVE_WAIT_MS", "0");
    vi.stubEnv("POLYGON_API_KEY", "test");
    vi.stubEnv("ALPHA_VANTAGE_API_KEY", "test");
    const fetch = vi.fn(async () => { throw new Error("unexpected network access"); });
    vi.stubGlobal("fetch", fetch);

    const [prices, fundamentals] = await Promise.all([getWatchlistPrices(), getUniverseFundamentals()]);
    expect(Object.keys(prices)).toEqual(DEFAULT_SYMBOLS);
    expect(Object.keys(fundamentals).sort()).toEqual(
      UNIVERSE.filter(({ kind }) => kind === "stock").map(({ symbol }) => symbol).sort(),
    );
    for (const row of Object.values(prices)) {
      expect(row).toMatchObject({ provider: SNAPSHOT_PROVIDER, isFallback: false, range: "3y" });
      expect(row.quality.ageDays).toBeGreaterThanOrEqual(0);
      expect(row.message).toMatch(/disabled/i);
    }
    expect(Object.values(fundamentals).every((r) => r.source === "snapshot")).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("cannot substitute three years of history for unsupported ranges or symbols", async () => {
    vi.stubEnv("FACTORFORGE_SNAPSHOT_ONLY", "1");
    const fetch = vi.fn(async () => { throw new Error("unexpected network access"); });
    vi.stubGlobal("fetch", fetch);
    await expect(getHistoricalPrices("AAPL", "1y")).resolves.toMatchObject({ range: "1y", isFallback: true });
    await expect(getHistoricalPrices("NOARCHIVE")).resolves.toMatchObject({ isFallback: true });
    expect(fetch).not.toHaveBeenCalled();
  });
});
