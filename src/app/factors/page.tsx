import { PriceCoverage } from "@/components/research/MarketRegimeBanner";
import type { Metadata } from "next";
import { BrainCircuit, Database, LineChart, Network, Target } from "lucide-react";
import StatusBadge from "@/components/badges/StatusBadge";
import MetricCard from "@/components/cards/MetricCard";
import PageHeader from "@/components/layout/PageHeader";
import PlainEnglish from "@/components/learn/PlainEnglish";
import Term from "@/components/learn/Term";
import MethodologyCallout from "@/components/research/MethodologyCallout";
import FactorStressBreakdown from "@/components/research/FactorStressBreakdown";
import { getResearchDataset } from "@/lib/research";
import { pearson } from "@/lib/quant/indicators";
import { pct, pctPlain, num } from "@/lib/utils/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Factor Discovery",
  description:
    "Momentum, volatility, trend, and liquidity factors computed across the research universe, with factor-return correlations.",
};

function regimeLabel(corr: number): string {
  const a = Math.abs(corr);
  return a >= 0.6 ? "High" : a >= 0.3 ? "Medium" : "Low";
}

export default async function FactorsPage() {
  const { factors, factorReturns, factorStress, marketStress } = await getResearchDataset();

  // Real pairwise correlations between the daily factor-return series
  // (Market / Momentum / Low-vol) — the same series the attribution OLS uses.
  const mkt = factorReturns.map((r) => r.mkt);
  const mom = factorReturns.map((r) => r.mom);
  const vol = factorReturns.map((r) => r.vol);
  const factorCorrelations: Array<[string, number]> = factorReturns.length >= 2
    ? [
        ["Momentum / Market", pearson(mom, mkt)],
        ["Low-vol / Market", pearson(vol, mkt)],
        ["Momentum / Low-vol", pearson(mom, vol)],
      ]
    : [];
  const avgMomentum = factors.reduce((sum, factor) => sum + (factor.momentum60d ?? 0), 0) / Math.max(factors.length, 1);
  const avgVol = factors.reduce((sum, factor) => sum + (factor.volatility20d ?? 0), 0) / Math.max(factors.length, 1);
  const trendCount = factors.filter((factor) => factor.aboveSma200).length;
  const strengthScore = Math.round(Math.min(100, Math.max(0, 50 + avgMomentum * 220 + (trendCount / Math.max(factors.length, 1)) * 35 - avgVol * 25)));
  const factorGroups = [
    { title: "Momentum Factors", detail: "20d and 60d close-to-close momentum identify persistent relative strength.", Icon: LineChart },
    { title: "Volatility Factors", detail: "Annualized realized volatility helps separate expansion regimes from defensive setups.", Icon: Target },
    { title: "Liquidity / Volume Factors", detail: "Volume surge compares current participation against the 20-day baseline.", Icon: Database },
    { title: "Trend Factors", detail: "SMA200 status provides a long-horizon regime and risk filter.", Icon: Network },
    { title: "Quality / Proxy Factors", detail: "Quality is represented by stable trend, controlled volatility, and participation health.", Icon: BrainCircuit },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="L1 Factors"
        title="Factor Discovery Console"
        subtitle={
          <>
            FactorForge converts daily <Term term="ohlcv">OHLCV</Term> into interpretable momentum, volatility, trend, and liquidity evidence. Fallback symbols remain visible and explicitly labeled.
          </>
        }
      />

      <PriceCoverage report={marketStress} />

      <PlainEnglish>
        A <Term term="factor">factor</Term> is just a recurring trait that helps explain why stocks move — like
        &ldquo;has it been going up lately?&rdquo; (<Term term="momentum">momentum</Term>) or &ldquo;how wild are its
        swings?&rdquo; (<Term term="volatility">volatility</Term>). This page scores every stock on those traits, so a
        strategy can pick names with the qualities it wants instead of guessing.
      </PlainEnglish>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard label="Factor strength" value={String(strengthScore)} tone="accent" hint="Composite watchlist score" />
        <MetricCard label="Trend breadth" value={`${trendCount}/${factors.length}`} hint="Above SMA200" />
        <MetricCard label="Avg 60d momentum" value={pct(avgMomentum)} tone={avgMomentum >= 0 ? "positive" : "negative"} />
        <MetricCard label="Avg 20d volatility" value={pctPlain(avgVol)} />
      </section>

      <MethodologyCallout
        items={[
          "Momentum uses 20-day and 60-day close-to-close returns.",
          "Volatility is annualized realized volatility from recent daily returns.",
          "Trend uses SMA200 status as a long-horizon regime filter.",
          "Liquidity/participation uses volume surge versus a 20-day baseline.",
          "RSI14 is a bounded momentum/mean-reversion diagnostic, not a standalone trading instruction.",
          "Fallback/demo symbols remain labeled so factor values are not mistaken for live validation.",
        ]}
      />

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        {factorGroups.map(({ title, detail, Icon }) => (
          <div key={title} className="card p-4">
            <div className="grid h-10 w-10 place-items-center rounded-md border border-accent/20 bg-accent/10">
              <Icon className="h-5 w-5 text-accent" />
            </div>
            <h2 className="mt-4 text-[15px] font-semibold text-ink">{title}</h2>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{detail}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">Factor Breakdown Under Stress</h2>
            <p className="mt-0.5 text-[12px] text-ink-soft">
              Per-group condition, direction, stress impact, and an AI-style read under the current{" "}
              <span className="text-ink">{marketStress.regime}</span> regime (stress score {marketStress.stressScore}/100). Research only.
            </p>
          </div>
          <StatusBadge status={marketStress.regime === "risk-off" ? "under stress" : marketStress.regime === "neutral" ? "mixed regime" : "risk-on"} />
        </div>
        <div className="mt-4">
          <FactorStressBreakdown groups={factorStress} />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_0.8fr]">
        <div className="card p-5">
          <div className="panel-title">AI-Generated Factor Hypotheses</div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {[
              "Momentum leadership is concentrated in liquid mega-cap technology and should be tested against breadth deterioration.",
              "Volatility remains controlled enough for continuation rules, but crowding risk rises when volume confirmation weakens.",
              "Trend factors are best used as admission gates before ranking strategy candidates by drawdown and Sharpe.",
            ].map((hypothesis, index) => (
              <div key={hypothesis} className="rounded-lg border border-line bg-ink/[0.035] p-4">
                <div className="text-[10px] text-ink-soft">Hypothesis {index + 1}</div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{hypothesis}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <div className="panel-title">Factor Correlation Mini Panel</div>
          <p className="mt-1 text-[11px] text-ink-soft">Pearson correlation of daily factor-return series ({factorReturns.length} obs).</p>
          <div className="mt-4 space-y-3">
            {factorCorrelations.map(([label, value]) => (
              <div key={label}>
                <div className="mb-1 flex justify-between text-[12px]">
                  <span className="text-ink-muted">{label}</span>
                  <span className="num text-ink">{num(value)} · {regimeLabel(value)}</span>
                </div>
                <div className="h-2 rounded-full bg-ink/[0.06]">
                  <div
                    className={`h-2 rounded-full ${value < 0 ? "bg-gradient-to-r from-rose-300 to-amber-300" : "bg-gradient-to-r from-accent to-accent"}`}
                    style={{ width: `${Math.min(100, Math.abs(value) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            {factorCorrelations.length === 0 && (
              <p className="text-[12px] text-ink-muted">Not enough overlapping history to compute factor correlations yet.</p>
            )}
          </div>
          <StatusBadge status={avgVol > 0.35 ? "crowding watch" : "balanced regime"} />
        </div>
      </section>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[920px] text-[13px]">
          <thead className="border-b border-line text-[11px] tracking-wider text-ink-soft">
            <tr>
              <th className="px-4 py-3 text-left">Symbol</th>
              <th className="px-4 py-3 text-right">Mom 20d</th>
              <th className="px-4 py-3 text-right">Mom 60d</th>
              <th className="px-4 py-3 text-right">Vol 20d</th>
              <th className="px-4 py-3 text-right">Volume surge</th>
              <th className="px-4 py-3 text-right">RSI</th>
              <th className="px-4 py-3 text-left">Trend</th>
              <th className="px-4 py-3 text-left">Basis</th>
            </tr>
          </thead>
          <tbody className="divide-soft">
            {factors.map((factor) => (
              <tr key={factor.symbol} className="table-row">
                <td className="px-4 py-3 font-semibold text-ink">{factor.symbol}</td>
                <td className="num px-4 py-3 text-right">{factor.momentum20d === null ? "n/a" : pct(factor.momentum20d)}</td>
                <td className="num px-4 py-3 text-right">{factor.momentum60d === null ? "n/a" : pct(factor.momentum60d)}</td>
                <td className="num px-4 py-3 text-right">{factor.volatility20d === null ? "n/a" : pctPlain(factor.volatility20d)}</td>
                <td className="num px-4 py-3 text-right">{factor.volumeSurge === null ? "n/a" : `${num(factor.volumeSurge)}x`}</td>
                <td className="num px-4 py-3 text-right">{factor.rsi14 === null ? "n/a" : num(factor.rsi14, 1)}</td>
                <td className="px-4 py-3"><StatusBadge status={factor.aboveSma200 ? "above SMA200" : "below SMA200"} /></td>
                <td className="px-4 py-3"><StatusBadge status={factor.adjusted ? "adjusted" : "raw/demo"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
