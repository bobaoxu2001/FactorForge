import { describe, expect, it } from "vitest";
import { addDrawdown, percentChange, realizedVolatility, sma } from "./indicators";

describe("indicators", () => {
  it("calculates simple moving averages after the warmup period", () => {
    expect(sma([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
  });

  it.each([14, 20, 60, 200])("preserves exact %i-bar results across warmup and zero closes", (period) => {
    const closes = Array.from({ length: 420 }, (_, i) =>
      i === 210 || i === 213 ? 0 : 100 + i * 0.005 + Math.sin(i) * 0.1,
    );
    const changes = percentChange(closes);
    const averages = closes.map((_, i) =>
      i + 1 < period ? null : closes.slice(i + 1 - period, i + 1).reduce((total, value) => total + value, 0) / period,
    );
    const volatility = closes.map((_, i) => {
      if (i + 1 < period) return null;
      const window = changes.slice(i + 1 - period, i + 1).filter((v): v is number => v !== null);
      if (window.length < period - 1) return null;
      const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
      const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / window.length;
      return Math.sqrt(variance) * Math.sqrt(252);
    });
    expect(sma(closes, period)).toEqual(averages);
    expect(realizedVolatility(closes, period)).toEqual(volatility);
  });

  it("calculates percent changes with null warmup values", () => {
    const changes = percentChange([100, 110, 121], 1);
    expect(changes[0]).toBeNull();
    expect(changes[1]).toBeCloseTo(0.1);
    expect(changes[2]).toBeCloseTo(0.1);
  });

  it("adds drawdown from the running equity peak", () => {
    const curve = addDrawdown([
      { date: "2024-01-01", equity: 100, cash: 100, positionValue: 0, benchmarkEquity: 100 },
      { date: "2024-01-02", equity: 120, cash: 120, positionValue: 0, benchmarkEquity: 100 },
      { date: "2024-01-03", equity: 90, cash: 90, positionValue: 0, benchmarkEquity: 100 },
    ]);

    expect(curve.map((point) => point.drawdown)).toEqual([0, 0, -0.25]);
  });
});
