import { CloseLink } from "@/components/events/EditionLinks";
import type { Metadata } from "next";
import SymbolComparison from "@/components/research/SymbolComparison";
import StrategyCard from "@/components/cards/StrategyCard";
import PageHeader from "@/components/layout/PageHeader";
import EmptyState from "@/components/research/EmptyState";
import { buildStrategyIntel } from "@/lib/quant/strategyIntel";
import PlainEnglish from "@/components/learn/PlainEnglish";
import Term from "@/components/learn/Term";
import MethodologyCallout from "@/components/research/MethodologyCallout";
import MarketRegimeBanner from "@/components/research/MarketRegimeBanner";
import ModelPortfolioCard from "@/components/research/ModelPortfolioCard";
import SelectionBiasPanel from "@/components/research/SelectionBiasPanel";
import { getResearchDataset } from "@/lib/research";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Strategy Research Lab",
  description:
    "Five structurally different rule-based strategies with cost-aware, next-open backtests and in-sample/out-of-sample splits.",
};

export default async function StrategiesPage({
  searchParams: searchParamsPromise,
}: {
  searchParams?: Promise<{ status?: string | string[]; symbol?: string | string[]; q?: string | string[] }>;
}) {
  const searchParams = (await searchParamsPromise) ?? {};
  const { pricesBySymbol, strategySummaries, radarCandidates, marketStress, stressDiagnostics, modelPortfolio, selectionBias } = await getResearchDataset();
  const enrichedCandidates = radarCandidates.map((candidate) => ({
    candidate,
    intel: buildStrategyIntel({
      result: candidate.result,
      diagnostics: stressDiagnostics[candidate.result.strategyId],
      regime: { regime: marketStress.regime, stressScore: marketStress.stressScore },
      status: candidate.status,
    }),
  }));
  const first = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  const status = first(searchParams.status) || "all";
  const requested = first(searchParams.symbol).replace(/^\$/, "").toUpperCase();
  const symbol = requested && requested !== "ALL" ? requested : "all";
  const text = first(searchParams.q);
  const query = text.toLowerCase();
  const filtered = enrichedCandidates.filter(({ candidate }) => {
    const statusMatch = status === "all" || candidate.status === status;
    const queryMatch =
      query.length === 0 ||
      candidate.result.strategyName.toLowerCase().includes(query) ||
      candidate.result.symbol.toLowerCase().includes(query) ||
      candidate.result.type.toLowerCase().includes(query);
    return statusMatch && queryMatch;
  });


  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="L2 Strategies"
        title="Strategy Backtest List"
        subtitle="Each card is produced from real market data or explicitly labeled fallback data, strategy rules, long-only backtests, and calculated metrics."
      />

      <CloseLink />
      <SymbolComparison prices={pricesBySymbol} runs={strategySummaries} symbol={symbol} />

      <h2 className="text-[24px] font-semibold">Watchlist overview</h2>
      <MarketRegimeBanner report={marketStress} />

      <ModelPortfolioCard
        data={modelPortfolio}
        eyebrow="Since May · Simulated"
        title="Strategy Basket Since May"
        variant="compact"
      />

      <StressSummaryStrip candidates={radarCandidates} diagnostics={stressDiagnostics} />

      <StrategyQualityBoard items={enrichedCandidates} regimeLabel={marketStress.regimeLabel} />

      <SelectionBiasPanel
        rows={radarCandidates
          .filter((c) => selectionBias[c.result.strategyId])
          .map((c) => ({ strategyId: c.result.strategyId, strategyName: c.result.strategyName, summary: selectionBias[c.result.strategyId] }))}
      />

      <PlainEnglish>
        A <Term term="strategy">strategy</Term> is a fixed research rule for entering, exiting, and sizing a simulated position.
        The showcase below uses the highest-scoring ticker for each <Term term="backtest">backtest</Term>. These historical selections can overstate future performance.
      </PlainEnglish>

      <MethodologyCallout
        items={[
          "Signals are generated from completed daily bars and modeled with next-open execution; stop and trailing-stop exits trigger on the close and fill at the next open, so overnight gaps are paid.",
          "Backtests include strategy-level slippage, per-trade fees, stops, trailing stops, and max-holding exits where defined.",
          "No intraday fills, market impact, margin, shorts, options, or live order routing are modeled.",
          "Strategy metrics come from the backtest engine and remain unchanged by memo text.",
        ]}
      />

      <form className="card flex flex-col gap-3 p-3 md:flex-row md:items-center" action="/strategies">
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="symbol" value={symbol} />
        <input
          name="q"
          defaultValue={text}
          aria-label="Search showcase strategies"
          placeholder="Search showcase strategies by name, ticker or type"
          className="min-h-10 flex-1 rounded-lg border border-line bg-ink/[0.04] px-3 text-[13px] text-ink outline-none placeholder:text-ink-soft"
        />
        <button type="submit" className="rounded-lg border border-accent/35 bg-accent/12 px-4 py-2 text-[13px] font-medium text-accent">
          Search
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        {["all", "radar candidate", "continue observing", "rejected"].map((item) => (
          <a key={item} href={`/strategies?status=${encodeURIComponent(item)}&symbol=${encodeURIComponent(symbol)}&q=${encodeURIComponent(text)}`} className={`chip ${status === item ? "border-ink bg-ink text-paper" : "border-line bg-ink/[0.04] text-ink-muted"}`}>
            {item}
          </a>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {filtered.map(({ candidate, intel }) => (
          <StrategyCard
            key={candidate.result.strategyId}
            result={candidate.result}
            score={candidate.score}
            status={candidate.status}
            diagnostics={stressDiagnostics[candidate.result.strategyId]}
            intel={intel}
          />
        ))}
      </div>
      {filtered.length === 0 && (
        <EmptyState title="No matching strategies" message="Adjust the showcase status or search term. Use the comparison at the top for any watchlist ticker." />
      )}
    </div>
  );
}

function StrategyQualityBoard({
  items,
  regimeLabel,
}: {
  items: Array<{
    candidate: Awaited<ReturnType<typeof getResearchDataset>>["radarCandidates"][number];
    intel: ReturnType<typeof buildStrategyIntel>;
  }>;
  regimeLabel: string;
}) {
  const avg = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
  const avgQuality = avg(items.map(({ candidate }) => candidate.score));
  const avgRegimeFit = avg(items.map(({ intel }) => intel.regimeFit.score));
  const avgCatalyst = avg(items.map(({ intel }) => intel.catalystSensitivity.score));
  const observationEligible = items.filter(({ intel }) => intel.researchGate.kind === "observe").length;
  const top = items.slice(0, 3);
  return (
    <section className="card relative overflow-hidden p-5 panel-glow">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="section-label">Strategy Quality Matrix</div>
          <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-ink-muted">
            Each model is scored across quality, risk, factor exposure, regime fit, and catalyst sensitivity before it can enter simulated observation.
          </p>
        </div>
        <span className="chip border-line bg-ink/[0.04] text-ink-soft">{regimeLabel}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MatrixStat label="Avg quality" value={`${avgQuality}/100`} />
        <MatrixStat label="Avg regime fit" value={`${avgRegimeFit}/100`} />
        <MatrixStat label="Catalyst sensitivity" value={`${avgCatalyst}/100`} />
        <MatrixStat label="Observation eligible" value={`${observationEligible}/${items.length}`} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {top.map(({ candidate, intel }) => (
          <div key={candidate.result.strategyId} className="rounded-lg border border-line bg-ink/[0.025] p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">{candidate.result.strategyName}</div>
                <div className="mt-0.5 text-[11px] text-ink-soft">{candidate.result.symbol} · {candidate.status}</div>
              </div>
              <div className="num text-[18px] font-semibold text-accent">{candidate.score}</div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[10px] text-ink-soft">
              <span>Risk {intel.downsideRiskPriority.score}</span>
              <span>Regime {intel.regimeFit.score}</span>
              <span>Factor {intel.factorExposure[0]?.tilt ?? "n/a"}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MatrixStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-tile !p-3.5">
      <div className="text-[9.5px] font-semibold text-ink-soft">{label}</div>
      <div className="num mt-1.5 text-[20px] font-semibold text-ink">{value}</div>
    </div>
  );
}

function StressSummaryStrip({
  candidates,
  diagnostics,
}: {
  candidates: Awaited<ReturnType<typeof getResearchDataset>>["radarCandidates"];
  diagnostics: Awaited<ReturnType<typeof getResearchDataset>>["stressDiagnostics"];
}) {
  const diags = candidates.map((c) => diagnostics[c.result.strategyId]).filter(Boolean);
  const resilient = diags.filter((d) => d.status === "stable").length;
  const watch = diags.filter((d) => d.status === "watch").length;
  const underStress = diags.filter((d) => d.status === "under stress").length;
  const paperReady = diags.filter((d) => d.paperSuitable).length;
  const cells: Array<[string, number, string]> = [
    ["Resilient", resilient, "text-emerald-700"],
    ["Watch", watch, "text-amber-700"],
    ["Under stress", underStress, "text-rose-700"],
    ["Paper-suitable", paperReady, "text-accent"],
  ];
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between">
        <div className="panel-title">Stress Diagnostics Summary</div>
        <span className="text-[11px] text-ink-soft">Stable / Watch / Under Stress, classified under the current regime</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {cells.map(([label, value, cls]) => (
          <div key={label} className="rounded-md border border-line bg-ink/[0.025] p-3">
            <div className={`num text-[22px] font-semibold ${cls}`}>{value}</div>
            <div className="mt-1 text-[10px] text-ink-soft">{label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
