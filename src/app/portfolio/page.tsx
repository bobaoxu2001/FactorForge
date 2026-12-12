import { PriceCoverage } from "@/components/research/MarketRegimeBanner";
import type { Metadata } from "next";
import PortfolioCurveChart from "@/components/charts/PortfolioCurveChart";
import CorrelationMatrix from "@/components/research/CorrelationMatrix";
import MetricCard from "@/components/cards/MetricCard";
import StatusBadge from "@/components/badges/StatusBadge";
import PageHeader from "@/components/layout/PageHeader";
import PlainEnglish from "@/components/learn/PlainEnglish";
import Term from "@/components/learn/Term";
import MethodologyCallout from "@/components/research/MethodologyCallout";
import { getResearchDataset } from "@/lib/research";
import { concentrationLevel } from "@/lib/quant/signalConcentration";
import { num, pct, pctPlain, signedTone } from "@/lib/utils/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Model Portfolio",
  description:
    "Score-weighted model portfolio construction with benchmark comparison and effective-bets diagnostics. Simulated research portfolio — not a real-money account.",
};

export default async function PortfolioPage() {
  const { marketStress, portfolio, radarCandidates, metadata } = await getResearchDataset();

  if (!portfolio) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="L5 Portfolio"
          title="Multi-Symbol Portfolio Backtest"
          subtitle="Not enough eligible legs to assemble a portfolio. At least two radar-candidate (or strong continue-observing) results are required."
        />
        <PriceCoverage report={marketStress} />
        <div className="card p-6 text-[13px] text-ink-muted">
          Current radar pool: {radarCandidates.length} strategies; {radarCandidates.filter((c) => c.status === "radar candidate").length} marked as candidates.
        </div>
      </div>
    );
  }

  const concentration = Math.max(...portfolio.legs.map((leg) => leg.weight));
  const level = concentrationLevel(portfolio.averagePairwiseCorrelation);
  const levelClass =
    level === "high"
      ? "border-rose-600/30 bg-rose-300/[0.06] text-rose-800"
      : level === "medium"
        ? "border-amber-600/30 bg-amber-300/[0.06] text-amber-800"
        : "border-emerald-600/30 bg-emerald-300/[0.06] text-emerald-800";
  const dataNote =
    metadata.fallbackCount === 0
      ? "All legs use observed daily OHLCV data."
      : `${metadata.fallbackCount}/${metadata.symbolCount} symbols use fallback/demo data.`;

  return (
    <div className="space-y-8">
      <div>
        <PageHeader
          eyebrow="L5 Portfolio"
          title="Multi-Symbol Portfolio Backtest"
          subtitle="Score-weighted blend of the top radar-eligible strategy/symbol pairs. Legs share a calendar via date intersection and are combined in $1-unit returns space, then scaled to the initial capital."
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={portfolio.weightScheme} />
          <StatusBadge status={portfolio.rebalance} />
          <StatusBadge status={`benchmark ${portfolio.benchmarkSymbol}`} />
          <span className="text-[12px] text-ink-soft">{dataNote}</span>
        </div>
      </div>

      <PriceCoverage report={marketStress} />

      <PlainEnglish>
        Instead of studying one strategy in isolation, this combines a few radar-qualified legs into a single research mix.
        The catch it checks for: if the pieces all move
        together (high <Term term="correlation">correlation</Term>), you&rsquo;re not really diversified. The{" "}
        <Term term="neff">effective bets</Term> number estimates how many independent risk exposures the mix really
        amounts to — higher is more diversified, but it still does not imply lower loss.
      </PlainEnglish>

      <MethodologyCallout
        items={[
          "Weights are proportional to radar score, with equal-weight fallback if scores are not usable.",
          "Effective bets and correlation are computed from daily return series on the shared calendar.",
          "Benchmark comparison uses SPY or the first available substitute on the same dates.",
          "Portfolio results are historical research diagnostics and do not imply future P&L.",
        ]}
      />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard label="Total return" value={pct(portfolio.metrics.totalReturn)} tone={signedTone(portfolio.metrics.totalReturn)} termId="return" />
        <MetricCard label="Annualized" value={pct(portfolio.metrics.annualizedReturn)} tone={signedTone(portfolio.metrics.annualizedReturn)} termId="annualized" />
        <MetricCard label={`vs ${portfolio.benchmarkSymbol}`} value={pct(portfolio.metrics.excessReturn)} tone="accent" termId="benchmark" />
        <MetricCard label="Sharpe" value={num(portfolio.metrics.sharpe)} termId="sharpe" />
        <MetricCard label="Volatility" value={pctPlain(portfolio.metrics.volatility)} termId="volatility" />
        <MetricCard label="Max drawdown" value={pct(portfolio.metrics.maxDrawdown)} termId="drawdown" />
        <MetricCard label="Avg correlation" value={num(portfolio.averagePairwiseCorrelation)} termId="correlation" />
        <MetricCard label="Effective bets" value={num(portfolio.effectiveBets, 1)} tone="accent" termId="neff" />
      </section>

      <section className={`flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-[12.5px] ${levelClass}`}>
        <span className="tracking-wider text-ink-soft">Diversification</span>
        <span className="num text-right">
          {portfolio.legs.length} legs ≈ {num(portfolio.effectiveBets, 1)} independent bets · {level} overlap ·
          max weight {pctPlain(concentration)}
        </span>
      </section>

      <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1.45fr_1fr]">
        <PortfolioCurveChart data={portfolio.curve} benchmarkSymbol={portfolio.benchmarkSymbol} />
        <CorrelationMatrix cells={portfolio.correlation} />
      </section>

      <section className="card overflow-x-auto">
        <div className="border-b border-line px-4 py-3 text-[11px] tracking-wider text-ink-soft">Leg contributions</div>
        <table className="w-full min-w-[760px] text-[13px]">
          <thead className="border-b border-line text-[11px] tracking-wider text-ink-soft">
            <tr>
              <th className="px-4 py-3 text-left">Symbol</th>
              <th className="px-4 py-3 text-left">Strategy</th>
              <th className="px-4 py-3 text-right">Weight</th>
              <th className="px-4 py-3 text-right">Annualized</th>
              <th className="px-4 py-3 text-right">Sharpe</th>
              <th className="px-4 py-3 text-right">Max drawdown</th>
              <th className="px-4 py-3 text-right">Contribution</th>
            </tr>
          </thead>
          <tbody className="divide-soft">
            {portfolio.legs.map((leg) => (
              <tr key={`${leg.symbol}-${leg.strategyId}`}>
                <td className="px-4 py-3 font-medium text-ink">{leg.symbol}</td>
                <td className="px-4 py-3 text-ink-muted">{leg.strategyName}</td>
                <td className="num px-4 py-3 text-right">{pct(leg.weight)}</td>
                <td className="num px-4 py-3 text-right">{pct(leg.legAnnualizedReturn)}</td>
                <td className="num px-4 py-3 text-right">{num(leg.legSharpe)}</td>
                <td className="num px-4 py-3 text-right">{pct(leg.legMaxDrawdown)}</td>
                <td className="num px-4 py-3 text-right">{pct(leg.contributionReturn)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-5">
        <div className="panel-title">Methodology</div>
        <ul className="mt-4 space-y-2 text-[12.5px] leading-relaxed text-ink-muted">
          <li>• Eligible legs: radar candidates and continue-observing strategies with Sharpe &gt; 0.5, capped at four.</li>
          <li>• Legs the concentration gate flagged as near-duplicates (&gt; 80% return correlation with a higher-ranked leg) are excluded — the portfolio reuses the same diversification decision as the paper-trade queue.</li>
          <li>• Effective bets = N / (1 + (N−1)·ρ̄), the same N_eff measure shown on the radar panel and home overview.</li>
          <li>• Weights are proportional to the composite radar score; falls back to equal-weight if all scores are non-positive.</li>
          <li>• Calendar = intersection of every leg&apos;s equity-curve dates so the blend uses only days when all legs traded.</li>
          <li>• Each leg&apos;s equity is normalized to a $1 base; the portfolio re-aggregates daily — no intra-day rebalancing assumption.</li>
          <li>• Benchmark is SPY (or the first available substitute) sampled on the same calendar.</li>
          <li>• Correlation cells use Pearson on daily returns; the off-diagonal average drives the diversification badge.</li>
        </ul>
      </section>
    </div>
  );
}
