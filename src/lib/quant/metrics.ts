import type { BacktestMetrics, EquityPoint, Trade } from "@/types/backtest";
import { benchmarkReturnBetween } from "./benchmarkAlignment";
import { dailyReturns, maxDrawdownFromSeries } from "./indicators";

const annualization = 252;

// Floating-point guard: returns series with effectively-zero dispersion would
// otherwise produce Infinity/NaN Sharpe. Compared against the daily stdev.
const VOL_EPSILON = 1e-12;

// Annualized risk-free rate used in the Sharpe numerator. Kept at 0 by default —
// a flat assumption that's honest for a research MVP — but documented and
// overridable so it isn't a silent hidden constant. Converted to a per-day rate
// via simple division (close enough at these magnitudes).
const ANNUAL_RISK_FREE_RATE = Number(process.env.RISK_FREE_RATE ?? 0);
export const DAILY_RISK_FREE_RATE = Number.isFinite(ANNUAL_RISK_FREE_RATE) ? ANNUAL_RISK_FREE_RATE / annualization : 0;

/** Shared by strategy, portfolio and walk-forward views. N closes span N−1 returns. */
export function equityPerformance(values: number[]) {
  const returns = dailyReturns(values);
  const totalReturn = returns.length ? values[values.length - 1] / values[0] - 1 : 0;
  const annualizedReturn = returns.length ? (1 + totalReturn) ** (annualization / returns.length) - 1 : 0;
  const mean = returns.reduce((sum, value) => sum + value, 0) / Math.max(returns.length, 1);
  // Sample variance (Bessel's correction, ÷ n-1) — the returns are a sample of
  // the strategy's behavior, not the whole population. Needs at least 2 points.
  const variance =
    returns.length > 1
      ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)
      : 0;
  const dailyVol = Math.sqrt(variance);
  const volatility = dailyVol * Math.sqrt(annualization);
  const sharpe =
    dailyVol < VOL_EPSILON ? 0 : ((mean - DAILY_RISK_FREE_RATE) / dailyVol) * Math.sqrt(annualization);
  return {
    returns,
    metrics: { totalReturn, annualizedReturn, volatility, sharpe, maxDrawdown: maxDrawdownFromSeries(values) },
  };
}

export function calculateMetrics(
  equityCurve: EquityPoint[],
  trades: Trade[],
  lastSignalDate: string | null,
): BacktestMetrics {
  const first = equityCurve[0];
  const last = equityCurve[equityCurve.length - 1];
  if (!first || !last) {
    return {
      totalReturn: 0,
      annualizedReturn: 0,
      benchmarkReturn: null,
      excessReturn: null,
      maxDrawdown: 0,
      sharpe: 0,
      winRate: 0,
      profitFactor: 0,
      tradeCount: 0,
      averageHoldingDays: 0,
      volatility: 0,
      currentPosition: "flat",
      lastSignalDate,
    };
  }

  const { metrics } = equityPerformance(equityCurve.map((point) => point.equity));
  const benchmarkReturn = benchmarkReturnBetween(first.benchmarkEquity, last.benchmarkEquity);
  const wins = trades.filter((trade) => trade.pnl > 0);
  const losses = trades.filter((trade) => trade.pnl < 0);
  const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.pnl, 0));

  return {
    ...metrics,
    benchmarkReturn,
    excessReturn: benchmarkReturn === null ? null : metrics.totalReturn - benchmarkReturn,
    winRate: trades.length === 0 ? 0 : wins.length / trades.length,
    // Undefined without a losing trade. Previously this returned grossProfit (a
    // dollar amount) and rendered as e.g. "profit factor 2,340.00".
    profitFactor: grossLoss === 0 ? (grossProfit > 0 ? null : 0) : grossProfit / grossLoss,
    tradeCount: trades.length,
    averageHoldingDays: trades.length === 0 ? 0 : trades.reduce((sum, trade) => sum + trade.holdingDays, 0) / trades.length,
    currentPosition: last.positionValue > 0 ? "long" : "flat",
    lastSignalDate,
  };
}
