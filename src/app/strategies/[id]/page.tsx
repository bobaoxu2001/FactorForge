import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrainCircuit, FlaskConical, ListChecks, ShieldAlert } from "lucide-react";
import DrawdownChart from "@/components/charts/DrawdownChart";
import EquityCurveChart from "@/components/charts/EquityCurveChart";
import MetricCard from "@/components/cards/MetricCard";
import StatusBadge from "@/components/badges/StatusBadge";
import PageHeader from "@/components/layout/PageHeader";
import DataSourceStatus from "@/components/research/DataSourceStatus";
import BacktestChecklist from "@/components/research/BacktestChecklist";
import StrategySignalPanel from "@/components/research/StrategySignalPanel";
import WalkForwardPanel from "@/components/research/WalkForwardPanel";
import FactorAttributionPanel from "@/components/research/FactorAttributionPanel";
import MethodologyCallout from "@/components/research/MethodologyCallout";
import StressDiagnosticsPanel from "@/components/research/StressDiagnosticsPanel";
import StrategyIntelPanel from "@/components/research/StrategyIntelPanel";
import SelloffMemoBlock from "@/components/research/SelloffMemoBlock";
import { buildStrategyIntel } from "@/lib/quant/strategyIntel";
import { evaluateRollingWalkForward, evaluateWalkForward } from "@/lib/quant/walkForward";
import { attributeFactors } from "@/lib/quant/factorAttribution";
import { scoreBacktest } from "@/lib/quant/radar";
import { buildStrategyStressDiagnostics } from "@/lib/quant/marketStress";
import { STRATEGY_CATALOG } from "@/data/strategyCatalog";
import { generateStrategyExplanation } from "@/lib/ai/strategyExplainer";
import { getResearchDataset, runStrategyAcrossSymbols } from "@/lib/research";
import SymbolSwitcher from "@/components/research/SymbolSwitcher";
import PlainEnglish from "@/components/learn/PlainEnglish";
import { num, pct, pctPlain, signedTone, usd } from "@/lib/utils/format";

// One-line, jargon-free description of what each strategy family is trying to do.
const STRATEGY_TYPE_PLAIN: Record<string, string> = {
  breakout: "a “breakout” strategy — it studies what happened after a stock pushed above its recent ceiling.",
  momentum: "a “momentum” strategy — it studies stocks that were already trending up to see whether strength persisted.",
  "mean reversion": "a “mean-reversion” strategy — it studies whether a solid stock recovered after a dip.",
  rotation: "a “rotation” strategy — it leans toward steadier, lower-volatility names and rotates as conditions change.",
};

export const revalidate = 3600;

export function generateStaticParams() {
  return STRATEGY_CATALOG.map((strategy) => ({ id: strategy.id }));
}

export async function generateMetadata({ params: paramsPromise }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await paramsPromise;
  const definition = STRATEGY_CATALOG.find((s) => s.id === params.id);
  if (!definition) return {};
  return {
    title: definition.name,
    description: definition.description,
  };
}

export default async function StrategyDetailPage({
  params: paramsPromise,
  searchParams: searchParamsPromise,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ symbol?: string | string[] }>;
}) {
  const params = await paramsPromise;
  const searchParams = (await searchParamsPromise) ?? {};
  const dataset = await getResearchDataset();
  const definition = STRATEGY_CATALOG.find((s) => s.id === params.id);
  if (!definition) notFound();

  // Run the strategy across the whole watchlist so the user can switch symbols.
  // Default = the historically strongest symbol (the "showcase" pick); ?symbol=
  // overrides it. This makes the selection assumption explicit instead of hidden.
  const runs = runStrategyAcrossSymbols(definition, dataset.pricesBySymbol);
  if (runs.length === 0) notFound();
  const best = runs[0];
  const requestedSymbol = (Array.isArray(searchParams.symbol) ? searchParams.symbol[0] : searchParams.symbol)?.trim().replace(/^\$/, "").toUpperCase();
  const requested = requestedSymbol ? runs.find((r) => r.symbol === requestedSymbol) : undefined;
  if (requestedSymbol && !requested) notFound();
  const active = requested ?? best;
  const result = active.result;
  const isDefaultSymbol = active.symbol === best.symbol;
  const selection = dataset.selectionBias[definition.id];

  const explanation = await generateStrategyExplanation(result);
  const walkForward = evaluateWalkForward(result);
  const rollingWalkForward = evaluateRollingWalkForward(result);
  const factorAttribution = attributeFactors(result.equityCurve, dataset.factorReturns, dataset.factorBenchmarkSymbol);
  // Stress diagnostics for the currently-viewed symbol (recomputed because the
  // user can switch off the showcase pick). Base score uses the same radar scorer.
  const stressDiagnostics = buildStrategyStressDiagnostics(result, dataset.marketStress, scoreBacktest(result));
  const radarCandidate = dataset.radarCandidates.find((c) => c.result.strategyId === result.strategyId && c.result.symbol === result.symbol);
  const strategyIntel = buildStrategyIntel({
    result,
    diagnostics: stressDiagnostics,
    regime: { regime: dataset.marketStress.regime, stressScore: dataset.marketStress.stressScore },
    status: radarCandidate?.status,
  });

  const symbolOptions = runs.map((r) => ({
    symbol: r.symbol,
    score: r.score,
    annualizedReturn: r.result.metrics.annualizedReturn,
    sharpe: r.result.metrics.sharpe,
    isBest: r.isBest,
  }));

  return (
    <div className="space-y-8">
      <Link href={`/strategies?symbol=${active.symbol}`} className="inline-flex text-[12px] text-ink-muted transition-colors hover:text-ink">← Compare strategies on {active.symbol}</Link>
      <div>
        <PageHeader
          eyebrow={`${result.type} · ${result.symbol}`}
          title={result.strategyName}
          subtitle={result.description}
        />
        <div className="mt-4"><DataSourceStatus result={dataset.pricesBySymbol[active.symbol]} /></div>
      </div>

      <PlainEnglish>
        In plain terms, this is {STRATEGY_TYPE_PLAIN[result.type] ?? "a rules-based strategy that buys and sells on fixed signals."}{" "}
        The numbers below show how it would have done on {result.dataStatus.isFallback ? "synthetic demo" : "historical"} prices for {result.symbol}. Hover any underlined
        label (like Sharpe or drawdown) for a one-line explanation.
      </PlainEnglish>

      {/* Selection-bias disclaimer — turns a hidden methodological assumption into a visible product feature. */}
      <section className="rounded-lg border border-amber-600/30 bg-amber-300/[0.06] p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div className="text-[12.5px] leading-relaxed text-ink-muted">
            <span className="font-medium text-amber-800">Selection-bias notice. </span>
            Headline metrics default to <span className="font-medium text-ink">{best.symbol}</span> — the symbol where
            this rule scored highest across the {runs.length}-name watchlist. That is a deliberate <em>showcase</em> pick,
            not a survivorship-bias-free result, so the default numbers are optimistic by construction. Switch symbols
            below to see how the same rule behaves elsewhere.
            {selection && (
              <span className="mt-1.5 block">
                <span className="font-medium text-amber-800">Quantified: </span>
                the luckiest of {selection.trials} skill-less runs would reach a Sharpe of about{" "}
                <span className="num text-ink">{num(selection.luckThreshold)}</span>. {best.symbol}&apos;s Sharpe of{" "}
                <span className="num text-ink">{num(selection.sharpe)}</span> gives a{" "}
                <span className="num font-medium text-ink">{selection.dsr === null ? "n/a" : `${Math.round(selection.dsr * 100)}%`}</span>{" "}
                probability of real skill after that haircut (deflated Sharpe;{" "}
                {selection.survives ? "clears" : "below"} the 95% bar
                {selection.psr !== null && <>, vs {Math.round(selection.psr * 100)}% before accounting for the pick</>}).
              </span>
            )}
            {!isDefaultSymbol && (
              <span className="ml-1 text-ink">
                Currently viewing <span className="font-medium">{active.symbol}</span> (rank {runs.indexOf(active) + 1} of {runs.length}).
              </span>
            )}
          </div>
        </div>
      </section>

      <SymbolSwitcher strategyId={params.id} options={symbolOptions} selected={active.symbol} />

      <MethodologyCallout
        items={[
          "Signals are produced from completed daily bars; entries fill at the next open with modeled costs.",
          "Headline view defaults to the strongest symbol for this strategy, and the selection-bias notice documents that assumption.",
          "No intraday fills, live order execution, shorts, options, or margin are modeled.",
          "AI memo prose is generated from the deterministic backtest payload or a template fallback; metrics are engine-derived.",
        ]}
      />

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="card p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-md border border-accent/25 bg-accent/10">
              <BrainCircuit className="h-5 w-5 text-accent" />
            </div>
            <div>
              <div className="section-label">AI Strategy Thesis</div>
              <h2 className="mt-1 text-[20px] font-semibold text-ink">{result.strategyName}</h2>
            </div>
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-muted">{explanation.thesis}</p>
          <div className="mt-4 rounded-lg border border-line bg-ink/[0.035] p-4">
            <div className="text-[11px] text-ink-soft">Model Reasoning Summary</div>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{explanation.modelReasoning}</p>
          </div>
        </div>
        <div className="card p-5">
          <div className="section-label">AI Confidence Score</div>
          <div className="mt-3 flex items-end justify-between">
            <div className="num text-[54px] font-semibold leading-none text-ink">{explanation.confidenceScore}</div>
            <StatusBadge status={`${explanation.confidenceLevel} confidence`} />
          </div>
          <div className="mt-4 h-2 rounded-full bg-ink/[0.06]">
            <div className="h-2 rounded-full bg-gradient-to-r from-accent to-accent" style={{ width: `${explanation.confidenceScore}%` }} />
          </div>
          <p className="mt-4 text-[12.5px] leading-relaxed text-ink-muted">
            {explanation.source === "deepseek"
              ? "Memo generated by DeepSeek (deepseek-chat) over the deterministic backtest payload. Numbers are not hallucinated — narrative only."
              : "Deterministic template memo. Set DEEPSEEK_API_KEY to enable LLM-written narrative."}
          </p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard label="Total return" value={pct(result.metrics.totalReturn)} tone={signedTone(result.metrics.totalReturn)} termId="return" />
        <MetricCard label="Annualized" value={pct(result.metrics.annualizedReturn)} tone={signedTone(result.metrics.annualizedReturn)} termId="annualized" />
        <MetricCard label="Benchmark" value={pct(result.metrics.benchmarkReturn)} termId="benchmark" />
        <MetricCard label="Excess" value={pct(result.metrics.excessReturn)} tone={signedTone(result.metrics.excessReturn)} />
        <MetricCard label="Max drawdown" value={pct(result.metrics.maxDrawdown)} termId="drawdown" />
        <MetricCard label="Sharpe" value={result.metrics.volatility > 0 ? num(result.metrics.sharpe) : "—"} termId="sharpe" />
        <MetricCard label="Win rate" value={result.metrics.tradeCount ? pctPlain(result.metrics.winRate) : "—"} termId="winrate" />
        <MetricCard label="Trades" value={String(result.metrics.tradeCount)} />
        <MetricCard label="Profit factor" value={result.metrics.profitFactor === null ? "n/a" : num(result.metrics.profitFactor)} hint={result.metrics.profitFactor === null ? "no losing trades" : undefined} tone={result.metrics.profitFactor === null ? "default" : result.metrics.profitFactor >= 1 ? "positive" : "negative"} />
        <MetricCard label="Avg holding" value={`${num(result.metrics.averageHoldingDays, 0)}d`} />
      </section>

      <p className="-mt-3 text-[11.5px] leading-relaxed text-ink-soft">
        The benchmark tracks {result.benchmarkSymbol ?? "the comparison series"} over the strategy window, before costs.
        The strategy includes modeled fees and slippage. Full-period comparisons require benchmark coverage at both ends of the window.
      </p>

      <StrategyIntelPanel intel={strategyIntel} />

      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2"><EquityCurveChart data={result.equityCurve} /></div>
        <div className="space-y-5">
          <StrategySignalPanel result={result} />
          <div className="card p-5">
            <div className="text-[11px] tracking-wider text-ink-soft">AI Research Memo</div>
            <p className="mt-2 text-[13px] leading-relaxed text-ink">{explanation.summary}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{explanation.whyItWorks}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-rose-700">{explanation.keyRisks}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-brand-blue">{explanation.researchFollowUp}</p>
          </div>
        </div>
      </section>

      <StressDiagnosticsPanel diagnostics={stressDiagnostics} report={dataset.marketStress} />

      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DrawdownChart data={result.equityCurve} />
        <BacktestChecklist result={result} />
      </section>

      <section>
        <WalkForwardPanel split={walkForward} rolling={rollingWalkForward} />
      </section>

      <section>
        <FactorAttributionPanel attribution={factorAttribution} />
      </section>

      <SelloffMemoBlock memo={dataset.selloffMemo} />

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ResearchPanel icon={ListChecks} title="Rule Logic" items={[
          "Generate signals only from completed daily bars.",
          "Fill entries at the next bar open with modeled slippage and fees.",
          "Exit via stop loss, trailing stop, holding-period expiry, or the strategy's predefined exit rule.",
        ]} />
        <ResearchPanel icon={ShieldAlert} title="Risk Flags" items={result.riskFlags.length > 0 ? result.riskFlags : ["No major model risk flag is triggered, but validation is still required."]} />
        <ResearchPanel icon={FlaskConical} title="Suggested Next Experiments" items={explanation.suggestedExperiments} />
      </section>

      <section className="card p-5">
        <div className="text-[11px] tracking-wider text-ink-soft">Backtest assumptions</div>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricCard label="Execution" value="next open" />
          <MetricCard label="Position size" value={pct(result.assumptions.positionFraction)} />
          <MetricCard label="Slippage" value={`${num(result.assumptions.slippageBps, 0)} bps`} />
          <MetricCard label="Fee/trade" value={usd(result.assumptions.feePerTrade)} />
        </div>
        <p className="mt-3 text-[12.5px] leading-relaxed text-ink-muted">
          Entry signals are generated from completed bars and filled at the next bar open. Stop and trailing-stop exits are evaluated on marked daily closes.
        </p>
      </section>

      <section className="card overflow-x-auto">
        <div className="border-b border-line px-4 py-3 text-[11px] tracking-wider text-ink-soft">Trades</div>
        <table className="w-full min-w-[760px] text-[13px]">
          <thead className="border-b border-line text-[11px] tracking-wider text-ink-soft">
            <tr>
              <th className="px-4 py-3 text-left">Entry</th>
              <th className="px-4 py-3 text-left">Exit</th>
              <th className="px-4 py-3 text-right">Hold</th>
              <th className="px-4 py-3 text-right">Return</th>
              <th className="px-4 py-3 text-right">P/L</th>
              <th className="px-4 py-3 text-right">Fees</th>
              <th className="px-4 py-3 text-left">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-soft">
            {result.trades.slice(-12).map((trade) => (
              <tr key={`${trade.entryDate}-${trade.exitDate}`}>
                <td className="px-4 py-3">{trade.entryDate}</td>
                <td className="px-4 py-3">{trade.exitDate}</td>
                <td className="num px-4 py-3 text-right text-ink-muted">{num(trade.holdingDays, 0)}d</td>
                <td className="num px-4 py-3 text-right">{pct(trade.returnPct)}</td>
                <td className="num px-4 py-3 text-right">{usd(trade.pnl)}</td>
                <td className="num px-4 py-3 text-right">{usd(trade.fees)}</td>
                <td className="px-4 py-3 text-ink-muted">{trade.exitReason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function ResearchPanel({ icon: Icon, title, items }: { icon: React.ComponentType<{ className?: string }>; title: string; items: string[] }) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-md border border-accent/20 bg-accent/10">
          <Icon className="h-4 w-4 text-accent" />
        </div>
        <div className="panel-title">{title}</div>
      </div>
      <ul className="mt-4 space-y-2">
        {items.map((item) => (
          <li key={item} className="text-[12.5px] leading-relaxed text-ink-muted">{item}</li>
        ))}
      </ul>
    </div>
  );
}
