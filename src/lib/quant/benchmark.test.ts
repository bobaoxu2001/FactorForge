import { describe, expect, it } from "vitest";
import type { HistoricalPriceResult } from "@/types/market";
import { STRATEGY_CATALOG } from "@/data/strategyCatalog";
import { evaluateWalkForward } from "./walkForward";
import { chooseBenchmark, runStrategyOnMarket } from "./strategies";

function priceResult(symbol: string, base = 100, days = 100): HistoricalPriceResult {
  const prices = Array.from({ length: days }, (_, i) => {
    const close = base * (1 + i * 0.001);
    return {
      date: new Date(2023, 0, 2 + i).toISOString().slice(0, 10),
      open: close,
      high: close,
      low: close,
      close,
      volume: 1_000_000,
    };
  });
  return {
    symbol,
    range: "3y",
    prices,
    provider: "test",
    isFallback: false,
    status: "ok",
    message: "test",
    updatedAt: "",
    quality: {
      adjusted: true,
      source: "yahoo",
      fetchedAt: "",
      rows: days,
      firstDate: prices[0].date,
      lastDate: prices[days - 1].date,
    },
  };
}

const universe: Record<string, HistoricalPriceResult> = {
  SPY: priceResult("SPY"),
  QQQ: priceResult("QQQ", 200),
  AAPL: priceResult("AAPL", 150),
  MSFT: priceResult("MSFT", 300),
  NVDA: priceResult("NVDA", 400),
  JPM: priceResult("JPM", 120),
};

describe("chooseBenchmark — type-aware benchmark selection", () => {
  it("picks QQQ for momentum strategies", () => {
    const bench = chooseBenchmark("AAPL", universe, { strategyType: "momentum", selfSymbol: "AAPL" });
    expect(bench?.symbol).toBe("QQQ");
  });

  it("picks QQQ for breakout strategies", () => {
    const bench = chooseBenchmark("NVDA", universe, { strategyType: "breakout", selfSymbol: "NVDA" });
    expect(bench?.symbol).toBe("QQQ");
  });

  it("picks SPY for mean reversion strategies", () => {
    const bench = chooseBenchmark("AAPL", universe, { strategyType: "mean reversion", selfSymbol: "AAPL" });
    expect(bench?.symbol).toBe("SPY");
  });

  it("synthesizes an equal-weight basket for rotation strategies", () => {
    const bench = chooseBenchmark("SPY", universe, { strategyType: "rotation", selfSymbol: "SPY" });
    expect(bench?.symbol).toBe("EW-BASKET");
    expect(bench?.prices.length).toBeGreaterThan(50);
    expect(bench?.prices[0].close).toBeCloseTo(100, 6); // basket normalized to 100 at t=0
    expect(bench?.provider).toContain("equal-weight");
  });

  it("omits an undefined return from the basket without diluting the other weights", () => {
    const symbols: Record<string, HistoricalPriceResult> = { ...universe, MSFT: priceResult("MSFT", 0) };
    const bench = chooseBenchmark("AAPL", symbols, { strategyType: "rotation", selfSymbol: "AAPL" })!;
    expect(bench.symbol).toBe("EW-BASKET");
    expect(bench.prices.map((p) => p.close)).toEqual(symbols.NVDA.prices.map((p, i) =>
      100 * ((p.close / 400 + symbols.JPM.prices[i].close / 120) / 2),
    ));
  });

  it("marks a synthetic basket that includes demo prices as fallback", () => {
    const bench = chooseBenchmark("SPY", { ...universe, NVDA: { ...universe.NVDA, isFallback: true } }, { strategyType: "rotation", selfSymbol: "SPY" });
    expect(bench).toMatchObject({ symbol: "EW-BASKET", isFallback: true, status: "fallback" });
  });

  it("excludes the strategy's own symbol from a fallback selection", () => {
    const onlySelf: Record<string, HistoricalPriceResult> = {
      AAPL: priceResult("AAPL"),
      MSFT: priceResult("MSFT"),
    };
    const bench = chooseBenchmark("AAPL", onlySelf, { strategyType: "momentum", selfSymbol: "AAPL" });
    expect(bench?.symbol).not.toBe("AAPL");
  });

  it("legacy two-arg form still resolves to SPY for non-SPY input", () => {
    const bench = chooseBenchmark("AAPL", universe);
    expect(bench?.symbol).toBe("SPY");
  });
});

it("keeps rotation benchmarks on shared dates and rebases all prices at the shared start", () => {
  const sparse = priceResult("MSFT");
  sparse.prices.splice(50, 1);
  sparse.prices.shift();
  const bench = chooseBenchmark("AAPL", { ...universe, MSFT: sparse }, { strategyType: "rotation", selfSymbol: "AAPL" })!;
  expect(bench.prices.map((p) => p.date)).toEqual(sparse.prices.map((p) => p.date));
  expect(bench.prices[0].close).toBeCloseTo(100, 10);
  expect(bench.prices.at(-1)?.close).toBeCloseTo(100 * 1.099 / 1.001, 10);
});

it("matches an actual truncated backtest with a position open at the split", () => {
  const rotation = STRATEGY_CATALOG.find((s) => s.id === "lowvol-rotation-proxy")!;
  const market = priceResult("ABC", 100, 180);
  const truncated = { ...market, prices: market.prices.slice(0, 90) };
  const early = runStrategyOnMarket(rotation, truncated, null);
  expect(early.metrics.currentPosition).toBe("long");
  expect(early.trades).toHaveLength(0);
  const full = runStrategyOnMarket(rotation, market, null);
  expect(full.trades.length).toBeGreaterThan(0);
  const split = evaluateWalkForward(full, { splitDate: truncated.prices.at(-1)!.date })!;
  expect(full.equityCurve.slice(0, 90)).toEqual(early.equityCurve);
  expect(split.inSample).toMatchObject({
    totalReturn: early.metrics.totalReturn, maxDrawdown: early.metrics.maxDrawdown, tradeCount: 0, winRate: null,
  });
});
