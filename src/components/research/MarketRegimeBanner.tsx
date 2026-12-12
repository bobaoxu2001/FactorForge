import Link from "next/link";
import { Activity, ShieldAlert, TrendingDown, Waves } from "lucide-react";
import type { MarketStressReport } from "@/lib/quant/marketStress";
import { stressToneCard, stressToneDot } from "./stressStyles";
import { pct, pctPlain } from "@/lib/utils/format";

export function PriceCoverage({ report }: { report: MarketStressReport }) {
  if (report.isPreview) return null;
  const warning = report.staleCount > 0 || report.fallbackCount > 0;
  return (
    <Link href="/data" className={`relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-4 py-3 text-[12px] ${warning
      ? "border-amber-600/30 bg-amber-400/10 text-amber-900"
      : "border-line bg-panel2 text-ink-muted"}`}>
      <strong>{report.asOf ? `Latest observed bar · ${report.asOf}` : "No observed bar date available"}</strong>
      {report.oldestBarDate && report.oldestBarDate !== report.asOf && (
        <span>Series end dates vary from {report.oldestBarDate} to {report.asOf}</span>
      )}
      <span>{report.realCount - report.archivedCount} provider · {report.archivedCount} archived · {report.fallbackCount} synthetic</span>
      {report.realCount > 0 && <span>{report.staleCount} of {report.realCount} observed series stale</span>}
      <span className="ml-auto underline underline-offset-2">Check sources</span>
    </Link>
  );
}

/**
 * Elegant, muted market-regime banner shown on the Overview and AI Market pages.
 * Surfaces the measured regime, volatility/breadth/momentum states, last-updated
 * timestamp, and data provenance. Research only — never a trade instruction.
 */
export default function MarketRegimeBanner({ report, showCoverage = true }: { report: MarketStressReport; showCoverage?: boolean }) {
  const Icon = report.tone === "stress" ? ShieldAlert : report.tone === "caution" ? Waves : Activity;
  const updated = report.updatedAt.slice(0, 16).replace("T", " ");

  return (
    <section className={`relative overflow-hidden rounded-lg border p-5 ${stressToneCard[report.tone]}`}>
      <div className="absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-current/[0.05] to-transparent" aria-hidden />
      {showCoverage && <PriceCoverage report={report} />}
      <div className="relative mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/25 bg-current/[0.06]">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`h-1.5 w-1.5 rounded-full ${stressToneDot[report.tone]}`} />
              <span className="text-[10.5px] font-semibold opacity-80">Market Regime Monitor</span>
              {report.isPreview && (
                <span className="chip border-amber-600/40 bg-amber-400/15 text-amber-800">Illustrative preview · not live data</span>
              )}
            </div>
            <h2 className="mt-1 text-[19px] font-semibold tracking-tight text-ink">{report.regimeLabel}</h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-ink-muted">{report.headline}</p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] opacity-70">Stress score</div>
          <div className="num text-[30px] font-semibold leading-none text-ink">{report.stressScore}<span className="text-[14px] opacity-60">/100</span></div>
          <div className="mt-1 text-[10.5px] opacity-70">{report.regime}</div>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <StateTile icon={Waves} label="Volatility" value={titleCase(report.volatilityState)} detail={`${pctPlain(report.avgVolatility20d)} ann. · ${report.volExpansion >= 1 ? "+" : ""}${((report.volExpansion - 1) * 100).toFixed(0)}% vs 60d`} />
        <StateTile icon={Activity} label="Breadth" value={titleCase(report.breadthState)} detail={`${report.aboveTrend}/${report.symbolCount} above SMA200`} />
        <StateTile icon={TrendingDown} label="Momentum" value={titleCase(report.momentumState)} detail={`${pct(report.avgMomentum20d)} avg 20d`} />
        <StateTile icon={ShieldAlert} label="Liquidity" value={titleCase(report.liquidityState)} detail={`${Math.round(report.declinerShare * 100)}% lower on last bar`} />
      </div>

      <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-soft">
        <span>{report.isPreview ? "Illustrative stress scenario" : `Report generated ${updated} UTC`}</span>
        {!report.isPreview && <span className="opacity-80">The score uses each series’ latest available bar. Research only.</span>}
      </div>
    </section>
  );
}

function StateTile({
  icon: Icon, label, value, detail,
}: { icon: typeof Activity; label: string; value: string; detail: string }) {
  return (
    <div className="rounded-md border border-ink/10 bg-panel2 p-3">
      <div className="flex items-center gap-1.5 text-[10px] text-ink-soft">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="mt-1.5 text-[14px] font-semibold text-ink">{value}</div>
      <div className="num mt-0.5 text-[11px] text-ink-muted">{detail}</div>
    </div>
  );
}

function titleCase(value: string): string {
  return value.replace(/(^|[\s-])\w/g, (m) => m.toUpperCase());
}
