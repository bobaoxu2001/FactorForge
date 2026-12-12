import type { HistoricalPriceResult } from "@/types/market";
import StatusBadge from "@/components/badges/StatusBadge";
import { priceCoverage } from "@/lib/quant/marketStress";

export default function DataSourceStatus({ result }: { result: HistoricalPriceResult }) {
  const coverage = priceCoverage(result);
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
      <strong>{result.symbol}</strong>
      <StatusBadge status={coverage.label} />
      {!result.isFallback && (
        <>
          <StatusBadge status={result.quality.adjusted ? "adjusted prices" : "raw prices"} />
          <StatusBadge status={`${coverage.stale ? "stale · " : ""}last bar ${coverage.lastDate ?? "unavailable"}`} />
        </>
      )}
      <span>{result.provider}</span>
      <span>{result.message}</span>
    </div>
  );
}
