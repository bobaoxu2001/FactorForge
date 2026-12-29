import type { EquityPoint, StrategySignal } from "@/types/backtest";
import type { MarketPrice } from "@/types/market";

export function sma(values: number[], period: number): Array<number | null> {
  return values.map((_, index) => {
    if (index + 1 < period) return null;
    // Sum in date order so comparisons at a strategy threshold are identical
    // to the original per-window reduction, without allocating an array per bar.
    let sum = 0;
    for (let i = index + 1 - period; i <= index; i++) sum += values[i];
    return sum / period;
  });
}

export function ema(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = Array(values.length).fill(null);
  const multiplier = 2 / (period + 1);
  let previous: number | null = null;
  values.forEach((value, index) => {
    if (index + 1 < period) return;
    if (previous === null) {
      previous = values.slice(index + 1 - period, index + 1).reduce((sum, item) => sum + item, 0) / period;
    } else {
      previous = value * multiplier + previous * (1 - multiplier);
    }
    result[index] = previous;
  });
  return result;
}

export function rsi(values: number[], period = 14): Array<number | null> {
  const result: Array<number | null> = Array(values.length).fill(null);
  for (let index = period; index < values.length; index += 1) {
    let gain = 0;
    let loss = 0;
    for (let offset = index - period + 1; offset <= index; offset += 1) {
      const change = values[offset] - values[offset - 1];
      if (change >= 0) gain += change;
      else loss += Math.abs(change);
    }
    if (loss === 0) result[index] = 100;
    else {
      const rs = gain / period / (loss / period);
      result[index] = 100 - 100 / (1 + rs);
    }
  }
  return result;
}

export function atr(prices: MarketPrice[], period = 14): Array<number | null> {
  const trueRanges = prices.map((price, index) => {
    if (index === 0) return price.high - price.low;
    const previousClose = prices[index - 1].close;
    return Math.max(
      price.high - price.low,
      Math.abs(price.high - previousClose),
      Math.abs(price.low - previousClose),
    );
  });
  return sma(trueRanges, period);
}

export function rollingHigh(values: number[], period: number): Array<number | null> {
  return values.map((_, index) => {
    if (index + 1 < period) return null;
    return Math.max(...values.slice(index + 1 - period, index + 1));
  });
}

export function rollingLow(values: number[], period: number): Array<number | null> {
  return values.map((_, index) => {
    if (index + 1 < period) return null;
    return Math.min(...values.slice(index + 1 - period, index + 1));
  });
}

export function volumeMovingAverage(prices: MarketPrice[], period = 20): Array<number | null> {
  return sma(prices.map((price) => price.volume), period);
}

export function percentChange(values: number[], period = 1): Array<number | null> {
  return values.map((value, index) => {
    if (index < period || values[index - period] === 0) return null;
    return value / values[index - period] - 1;
  });
}

export function dailyReturns(values: number[]): number[] {
  return values.slice(1).map((value, index) => value / values[index] - 1);
}

/** Pearson correlation of two equal-length numeric series. Returns 0 when undefined. */
export function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i += 1) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;
  let num = 0;
  let dA = 0;
  let dB = 0;
  for (let i = 0; i < n; i += 1) {
    const x = a[i] - meanA;
    const y = b[i] - meanB;
    num += x * y;
    dA += x * x;
    dB += y * y;
  }
  const denom = Math.sqrt(dA * dB);
  return denom === 0 ? 0 : num / denom;
}

export function realizedVolatility(values: number[], period: number): Array<number | null> {
  const changes = percentChange(values);
  return values.map((_, index) => {
    if (index + 1 < period) return null;
    const start = index + 1 - period;
    let sum = 0;
    let count = 0;
    for (let i = start; i <= index; i++) {
      const change = changes[i];
      if (change === null) continue;
      sum += change;
      count++;
    }
    if (count < period - 1) return null;
    // A second pass retains the original variance and rounding for flat series.
    const mean = sum / count;
    let squares = 0;
    for (let i = start; i <= index; i++) {
      const change = changes[i];
      if (change !== null) squares += (change - mean) ** 2;
    }
    return Math.sqrt(squares / count) * Math.sqrt(252);
  });
}

export function maxDrawdownFromSeries(values: number[]): number {
  let peak = values[0] ?? 0;
  let maxDrawdown = 0;
  values.forEach((value) => {
    peak = Math.max(peak, value);
    if (peak > 0) maxDrawdown = Math.min(maxDrawdown, value / peak - 1);
  });
  return maxDrawdown;
}

export function addDrawdown(curve: Omit<EquityPoint, "drawdown">[]): EquityPoint[] {
  let peak = curve[0]?.equity ?? 0;
  return curve.map((point) => {
    peak = Math.max(peak, point.equity);
    return { ...point, drawdown: peak > 0 ? point.equity / peak - 1 : 0 };
  });
}

export function latestSignal(signals: StrategySignal[]): StrategySignal | null {
  return signals.length > 0 ? signals[signals.length - 1] : null;
}
