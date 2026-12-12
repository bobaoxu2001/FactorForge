import { describe, expect, it } from "vitest";
import type { BacktestResult, EquityPoint, Trade } from "@/types/backtest";
import { evaluateRollingWalkForward, evaluateWalkForward } from "./walkForward";

function dates(n: number): string[] {
  const out: string[] = [];
  const start = new Date("2023-01-02T00:00:00Z").getTime();
  for (let i = 0; i < n; i += 1) {
    out.push(new Date(start + i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

function buildResult(
  options: {
    equityFn: (i: number) => number;
    benchEquityFn?: (i: number) => number | null;
    trades?: Trade[];
    days?: number;
  },
): BacktestResult {
  const days = options.days ?? 400;
  const calendar = dates(days);
  const equityCurve: EquityPoint[] = calendar.map((date, idx) => ({
    date,
    equity: options.equityFn(idx),
    cash: options.equityFn(idx) / 2,
    positionValue: options.equityFn(idx) / 2,
    drawdown: 0,
    benchmarkEquity: options.benchEquityFn ? options.benchEquityFn(idx) : 100_000,
  }));
  return {
    symbol: "AAPL",
    strategyId: "test",
    strategyName: "Test",
    description: "test",
    type: "breakout",
    signals: [],
    trades: options.trades ?? [],
    equityCurve,
    metrics: {} as BacktestResult["metrics"],
    riskFlags: [],
    recommendation: "test",
    assumptions: {
      initialCapital: 100_000,
      positionFraction: 0.2,
      stopLossPct: 0.08,
      trailingStopPct: 0.12,
      maxHoldingDays: 45,
      execution: "next_open",
      slippageBps: 5,
      feePerTrade: 1,
    },
    dataStatus: {
      provider: "test",
      isFallback: false,
      message: "test",
      updatedAt: "",
      adjusted: true,
    },
  };
}

describe("walk-forward evaluation", () => {
  it("returns null for too-short curves", () => {
    const result = buildResult({ equityFn: (i) => 100_000 + i, days: 30 });
    expect(evaluateWalkForward(result)).toBeNull();
  });

  it("splits at the default 0.7 ratio and reports symmetric metrics for a steady curve", () => {
    const result = buildResult({
      equityFn: (i) => 100_000 * (1 + 0.0003 * i + Math.sin(i * 0.21) * 0.01),
      trades: Array.from({ length: 10 }, (_, k) => ({
        entryDate: dates(400)[k * 30],
        exitDate: dates(400)[k * 30 + 10],
        entryPrice: 100,
        exitPrice: 102,
        shares: 100,
        fees: 2,
        slippage: 1,
        pnl: 150,
        returnPct: 0.02,
        holdingDays: 10,
        exitReason: "trailing stop",
      })),
    });
    const split = evaluateWalkForward(result);
    expect(split).not.toBeNull();
    if (!split) return;
    expect(split.inSample.bars + split.outOfSample.bars).toBeGreaterThanOrEqual(400);
    expect(split.inSample.bars).toBeGreaterThan(split.outOfSample.bars);
    expect(["robust", "mild degradation"]).toContain(split.verdict);
  });

  it("flags severe degradation when OOS performance collapses", () => {
    // First 280 bars: steady uptrend, last 120 bars: drawdown
    const days = 400;
    const result = buildResult({
      equityFn: (i) => {
        if (i < 280) return 100_000 * (1 + 0.0008 * i);
        const peak = 100_000 * (1 + 0.0008 * 280);
        return peak * (1 - 0.002 * (i - 280));
      },
      trades: Array.from({ length: 12 }, (_, k) => ({
        entryDate: dates(days)[k * 30],
        exitDate: dates(days)[k * 30 + 8],
        entryPrice: 100,
        exitPrice: k < 9 ? 104 : 96,
        shares: 100,
        fees: 2,
        slippage: 1,
        pnl: k < 9 ? 400 : -400,
        returnPct: k < 9 ? 0.04 : -0.04,
        holdingDays: 8,
        exitReason: "stop loss",
      })),
      days,
    });
    const split = evaluateWalkForward(result);
    expect(split).not.toBeNull();
    if (!split) return;
    expect(split.outOfSample.annualizedReturn).toBeLessThan(split.inSample.annualizedReturn);
    expect(split.verdict === "severe degradation" || split.verdict === "mild degradation").toBe(true);
  });

  it("honors an explicit split date", () => {
    const days = 400;
    const calendar = dates(days);
    const target = calendar[200];
    const result = buildResult({ equityFn: (i) => 100_000 + i * 10, days });
    const split = evaluateWalkForward(result, { splitDate: target });
    expect(split?.splitDate).toBe(target);
    expect(split?.inSample.endDate).toBe(target);
    expect(split?.outOfSample.startDate).toBe(target);
  });
});

describe("rolling walk-forward evaluation", () => {
  const steadyTrades = (days: number): Trade[] =>
    Array.from({ length: 12 }, (_, k) => ({
      entryDate: dates(days)[k * 30],
      exitDate: dates(days)[k * 30 + 10],
      entryPrice: 100,
      exitPrice: 102,
      shares: 100,
      fees: 2,
      slippage: 1,
      pnl: 150,
      returnPct: 0.02,
      holdingDays: 10,
      exitReason: "trailing stop",
    }));

  it("returns null when the curve cannot support the requested windows", () => {
    const result = buildResult({ equityFn: (i) => 100_000 + i, days: 100 });
    expect(evaluateRollingWalkForward(result)).toBeNull();
  });

  it("excludes uncovered OOS windows from the beat rate and leaves an entirely missing benchmark unavailable", () => {
    const days = 500;
    const inputs = { equityFn: (i: number) => 100_000 + i, trades: steadyTrades(days), days };
    const report = evaluateRollingWalkForward(buildResult({ ...inputs, benchEquityFn: (i) => i >= 300 ? 100_000 : null }))!;
    expect(report.windows[0].outOfSample.excessReturn).toBeNull();
    expect(report.windows.at(-1)?.outOfSample.excessReturn).toBeGreaterThan(0);
    expect(report.oosBeatBenchmarkShare).toBe(1);
    const missing = evaluateRollingWalkForward(buildResult({ ...inputs, benchEquityFn: () => null }));
    expect(missing?.oosBeatBenchmarkShare).toBeNull();
  });

  it("cuts sequential, contiguous OOS windows after the burn-in", () => {
    const days = 500;
    const result = buildResult({ equityFn: (i) => 100_000 + i * 10, trades: steadyTrades(days), days });
    const report = evaluateRollingWalkForward(result, { windows: 4 });
    expect(report).not.toBeNull();
    if (!report) return;

    expect(report.windows).toHaveLength(4);
    // Contiguous coverage: each window starts where the previous one ended,
    // and the last window ends at the curve's final bar.
    for (let i = 1; i < report.windows.length; i += 1) {
      expect(report.windows[i].outOfSample.startDate).toBe(report.windows[i - 1].outOfSample.endDate);
    }
    expect(report.windows[report.windows.length - 1].outOfSample.endDate).toBe(dates(days)[days - 1]);
    // Anchored in-sample: each successive window trains on strictly more bars.
    for (let i = 1; i < report.windows.length; i += 1) {
      expect(report.windows[i].inSample.bars).toBeGreaterThan(report.windows[i - 1].inSample.bars);
    }
  });

  it("reads consistent when every window generalizes", () => {
    const days = 500;
    const result = buildResult({
      equityFn: (i) => 100_000 * (1 + 0.0004 * i + Math.sin(i * 0.17) * 0.008),
      benchEquityFn: (i) => 100_000 * (1 + 0.0001 * i),
      trades: steadyTrades(days),
      days,
    });
    const report = evaluateRollingWalkForward(result);
    expect(report).not.toBeNull();
    if (!report) return;
    expect(report.verdict).toBe("consistent");
    expect(report.oosPositiveShare).toBe(1);
    expect(report.oosBeatBenchmarkShare).toBe(1);
    expect(report.avgOosSharpe).toBeGreaterThan(0);
  });

  it("reads fragile when the edge disappears out of sample", () => {
    // Strong burn-in trend, then a persistent decline across every OOS window.
    const days = 500;
    const result = buildResult({
      equityFn: (i) => {
        if (i < 200) return 100_000 * (1 + 0.001 * i);
        const peak = 100_000 * (1 + 0.001 * 200);
        return peak * (1 - 0.0012 * (i - 200));
      },
      trades: steadyTrades(days),
      days,
    });
    const report = evaluateRollingWalkForward(result);
    expect(report).not.toBeNull();
    if (!report) return;
    expect(report.verdict).toBe("fragile");
    expect(report.avgOosSharpe).toBeLessThan(0);
    expect(report.oosPositiveShare).toBe(0);
  });

  it("keeps the whole report deterministic for identical inputs", () => {
    const days = 500;
    const build = () =>
      evaluateRollingWalkForward(
        buildResult({ equityFn: (i) => 100_000 * (1 + 0.0003 * i), trades: steadyTrades(days), days }),
      );
    expect(build()).toEqual(build());
  });
});

function closedTrade(calendar: string[], entry: number, exit: number, pnl: number): Trade {
  return {
    entryDate: calendar[entry], exitDate: calendar[exit], entryPrice: 100, exitPrice: 100 + pnl,
    shares: 1, fees: 0, slippage: 0, pnl, returnPct: pnl / 100, holdingDays: exit - entry,
    exitReason: "test",
  };
}

describe("walk-forward boundaries", () => {
  it("marks open positions to the cutoff close and counts each realized P&L at exit only", () => {
    const calendar = dates(120);
    const splitDate = calendar[60];
    const evaluate = (laterPnl: number) => evaluateWalkForward(buildResult({
      days: 120,
      equityFn: (i) => i < 50 ? 100 : i < 60 ? 120 : i === 60 ? 90 : 90 + laterPnl,
      trades: [
        closedTrade(calendar, 10, 30, 20),
        closedTrade(calendar, 40, 60, -30),
        closedTrade(calendar, 60, 61, laterPnl),
      ],
    }), { splitDate })!;
    const split = evaluate(-9);
    expect(split.inSample).toEqual(evaluate(50).inSample);
    expect(split.inSample).toMatchObject({ tradeCount: 2, winRate: 0.5, maxDrawdown: -0.25 });
    expect(split.inSample.totalReturn).toBeCloseTo(-0.10);
    expect(split.outOfSample).toMatchObject({ tradeCount: 1, winRate: 0 });
    expect(split.outOfSample.totalReturn).toBeCloseTo(-0.10);
    expect(split.outOfSample.maxDrawdown).toBeCloseTo(-0.10);
    expect(split.degradation.winRate).toBe(-0.5);
    expect(split.verdict).toBe("insufficient sample");
    expect(split.splitRatio).toBeCloseTo(60 / 119);
  });

  it("cannot borrow trades from later rolling windows or report win rates without exits", () => {
    const calendar = dates(500);
    const result = buildResult({
      days: 500, equityFn: (i) => 100 + i / 10,
      trades: [closedTrade(calendar, 195, 205, 3), closedTrade(calendar, 270, 281, -2)],
    });
    const [a, b, c] = evaluateRollingWalkForward(result)!.windows;
    expect(a.inSample).toMatchObject({ tradeCount: 0, winRate: null });
    expect(a.outOfSample).toMatchObject({ tradeCount: 1, winRate: 1 });
    expect(a.degradation.winRate).toBeNull();
    expect(b.inSample).toMatchObject({ tradeCount: 1, winRate: 1 });
    expect(b.outOfSample).toMatchObject({ tradeCount: 1, winRate: 0 });
    expect(c.inSample).toMatchObject({ tradeCount: 2, winRate: 0.5 });
    expect(c.outOfSample).toMatchObject({ tradeCount: 0, winRate: null });
    expect(c.degradation.winRate).toBeNull();
  });

  it("returns no split when an explicit cutoff leaves too little history", () => {
    const result = buildResult({ equityFn: (i) => 100 + i });
    for (const splitDate of ["2022-12-31", "2040-01-01", "not-a-date"]) {
      expect(evaluateWalkForward(result, { splitDate })).toBeNull();
    }
  });

  it("uses the last known close on a non-trading cutoff, never a future bar", () => {
    const result = buildResult({ equityFn: (i) => i <= 200 ? 100 : 150 });
    const [missing] = result.equityCurve.splice(200, 1);
    const split = evaluateWalkForward(result, { splitDate: missing.date })!;
    expect(split.splitDate).toBe(result.equityCurve[199].date);
    expect(split.inSample.totalReturn).toBe(0);
    expect(split.outOfSample.totalReturn).toBe(0.5);
  });

  it("does not amplify floating point noise into a huge Sharpe ratio", () => {
    const result = buildResult({ equityFn: (i) => 100 * 1.001 ** i });
    const split = evaluateWalkForward(result)!;
    expect(split.inSample.sharpe).toBe(0);
    expect(split.outOfSample.sharpe).toBe(0);
    expect(split.inSample.annualizedReturn).toBeCloseTo(1.001 ** 252 - 1, 10);
    expect(split.outOfSample.annualizedReturn).toBeCloseTo(1.001 ** 252 - 1, 10);
  });
});
