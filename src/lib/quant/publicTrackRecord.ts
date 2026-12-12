import type { DailyReview, PaperAccountSummary, PaperObservation } from "@/types/strategy";

export interface PublicTrackRecordRow {
  id: string;
  rank: number;
  strategyName: string;
  strategyId: string;
  symbol: string;
  status: PaperObservation["status"];
  ledgerSource: string;
  ledgerTracked: boolean;
  entryDate: string | null;
  currentDate: string | null;
  daysLive: number;
  allocatedCapital: number;
  marketValue: number;
  unrealizedPnl: number;
  returnPct: number;
  radarScore: number;
  maxDrawdown: number;
  /** Backtest win rate (0–1) for this strategy/symbol — engine-computed in metrics. */
  winRate: number;
  /** Backtest Sharpe for this strategy/symbol. */
  sharpe: number;
  /** Backtest trade count behind the metrics — the evidence sample size. */
  tradeCount: number;
  recentSignal: string;
  nextCheck: string;
}

export interface PublicTrackRecord {
  asOf: string;
  generatedAt: string;
  shareLine: string;
  promotedCount: number;
  liveCount: number;
  ledgerTrackedCount: number;
  winners: number;
  losers: number;
  totalAllocatedCapital: number;
  totalMarketValue: number;
  unrealizedPnl: number;
  ledgerReturnPct: number;
  exposurePct: number;
  maxObservedDrawdown: number;
  averageRadarScore: number;
  /** Mean backtest win rate (0–1) across tracked rows — evidence-weighted depth. */
  averageWinRate: number;
  /** Mean backtest Sharpe across tracked rows. */
  averageSharpe: number;
  /** Total backtested trades behind the tracked book — total evidence sample. */
  totalBacktestTrades: number;
  oldestEntryDate: string | null;
  latestMarkDate: string | null;
  rows: PublicTrackRecordRow[];
  disclosureItems: string[];
}

export function buildPublicTrackRecord(input: {
  observations: PaperObservation[];
  account: PaperAccountSummary;
  dailyReview: DailyReview;
  generatedAt: string;
}): PublicTrackRecord {
  // Only stored marks have a recorded observation period. A backtest or a
  // session estimate cannot be ranked or aggregated with this sample.
  const rows = input.observations
    .filter((observation) => observation.ledger?.source === "persistent")
    .map(toRow)
    .sort((a, b) => b.returnPct - a.returnPct);
  const promotedCount = input.observations.length;
  const liveCount = rows.filter((row) => row.status === "active" || row.status === "holding").length;
  const ledgerTrackedCount = rows.length;
  const winners = rows.filter((row) => row.unrealizedPnl > 0).length;
  const losers = rows.filter((row) => row.unrealizedPnl < 0).length;
  const totalAllocatedCapital = rows.reduce((sum, row) => sum + row.allocatedCapital, 0);
  const totalMarketValue = rows.reduce((sum, row) => sum + row.marketValue, 0);
  const unrealizedPnl = rows.reduce((sum, row) => sum + row.unrealizedPnl, 0);
  const ledgerReturnPct = totalAllocatedCapital > 0 ? unrealizedPnl / totalAllocatedCapital : 0;
  const averageWinRate = mean(rows.map((row) => row.winRate));
  const averageSharpe = mean(rows.map((row) => row.sharpe));
  const totalBacktestTrades = rows.reduce((sum, row) => sum + row.tradeCount, 0);
  const oldestEntryDate = minDate(rows.map((row) => row.entryDate));
  const latestMarkDate = maxDate(rows.map((row) => row.currentDate));
  const shareLine = ledgerTrackedCount
    ? `${ledgerTrackedCount}/${promotedCount} ledger-backed · ${formatSignedPct(ledgerReturnPct)} ledger return · ${winners}W/${losers}L · ${ledgerTrackedCount - winners - losers} flat · latest mark ${latestMarkDate}`
    : "Ledger performance unavailable. No persistent paper positions in the current selection.";

  return {
    asOf: input.dailyReview.asOf,
    generatedAt: input.generatedAt,
    shareLine,
    promotedCount,
    liveCount,
    ledgerTrackedCount,
    winners,
    losers,
    totalAllocatedCapital,
    totalMarketValue,
    unrealizedPnl,
    ledgerReturnPct,
    exposurePct: input.account.simulatedCapital > 0 ? totalAllocatedCapital / input.account.simulatedCapital : 0,
    maxObservedDrawdown: rows.length ? Math.min(...rows.map((row) => row.maxDrawdown)) : 0,
    averageRadarScore: mean(rows.map((row) => row.radarScore)),
    averageWinRate,
    averageSharpe,
    totalBacktestTrades,
    oldestEntryDate,
    latestMarkDate,
    rows: rows.map((row, index) => ({ ...row, rank: index + 1 })),
    disclosureItems: [
      "This is a public paper-trading track record, not a brokerage statement.",
      "Only currently selected positions with saved marks enter the totals. Session estimates, backtests and previously selected positions outside the current radar are excluded.",
      "Returns run from each saved entry through its most recent eligible close. Marks can have different dates.",
      "No live orders are submitted, cancelled, routed, or recommended from this page.",
      "Radar selection and the observation slot limit determine which strategies appear. The paper desk reports risk thresholds separately.",
      "Fallback/demo market data remains labeled elsewhere in the app and is not presented as broker-confirmed performance.",
    ],
  };
}

function toRow(observation: PaperObservation): PublicTrackRecordRow {
  const result = observation.candidate.result;
  const ledger = observation.ledger!;
  const { allocatedCapital, unrealizedPnl, marketValue } = ledger;
  return {
    id: observation.id,
    rank: 0,
    strategyName: result.strategyName,
    strategyId: result.strategyId,
    symbol: result.symbol,
    status: observation.status,
    ledgerSource: "ledger tracked",
    ledgerTracked: true,
    entryDate: ledger.entryDate,
    currentDate: ledger.currentDate,
    daysLive: ledger.daysLive,
    allocatedCapital,
    marketValue,
    unrealizedPnl,
    returnPct: ledger.returnPct,
    radarScore: observation.candidate.score,
    maxDrawdown: result.metrics.maxDrawdown,
    winRate: result.metrics.winRate,
    sharpe: result.metrics.sharpe,
    tradeCount: result.metrics.tradeCount,
    recentSignal: observation.recentSignal,
    nextCheck: observation.nextCheck,
  };
}

/** Arithmetic mean of a numeric series; 0 for an empty series. Pure/deterministic. */
function mean(values: number[]): number {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function minDate(values: Array<string | null>): string | null {
  const dates = values.filter((value): value is string => Boolean(value));
  return dates.length > 0 ? [...dates].sort()[0] : null;
}

function maxDate(values: Array<string | null>): string | null {
  const dates = values.filter((value): value is string => Boolean(value));
  return dates.length > 0 ? [...dates].sort().at(-1) ?? null : null;
}

function formatSignedPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(1)}%`;
}
