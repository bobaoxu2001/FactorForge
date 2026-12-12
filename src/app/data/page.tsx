import { CloseLink } from "@/components/events/EditionLinks";
import type { Metadata } from "next";
import MetricCard from "@/components/cards/MetricCard";
import StatusBadge from "@/components/badges/StatusBadge";
import PageHeader from "@/components/layout/PageHeader";
import PlainEnglish from "@/components/learn/PlainEnglish";
import Term from "@/components/learn/Term";
import MethodologyCallout from "@/components/research/MethodologyCallout";
import { getResearchDataset } from "@/lib/research";
import { PRICE_STALE_AFTER_DAYS } from "@/lib/data/freshness";
import { SNAPSHOT_PROVIDER } from "@/lib/data/marketData";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Data Layer",
  description:
    "Provider provenance, fallback policy, and adjusted-close metadata for every symbol the platform loads.",
};

export default async function DataPage() {
  const { pricesBySymbol, metadata } = await getResearchDataset();
  const rows = Object.values(pricesBySymbol);
  const observed = rows.filter((row) => !row.isFallback);
  const archiveCount = observed.filter((row) => row.provider === SNAPSHOT_PROVIDER).length;
  const staleCount = observed.filter((row) => row.quality.stale).length;
  const latestObservedDate = observed
    .map((row) => row.quality.lastDate)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="L0 Data"
        title="Market Data Control Plane"
        subtitle={
          <>
            The default provider is Yahoo Finance chart API for US equity daily <Term term="ohlcv">OHLCV</Term>. Every result carries provider, freshness, adjusted-close, and fallback metadata.
          </>
        }
      />

      <CloseLink />
      <PlainEnglish>
        Check the coverage dates before comparing stocks. A symbol can use a provider response, an archived Yahoo
        history or <Term term="fallback">synthetic demo prices</Term>. The latest observed bar below covers real prices only.
      </PlainEnglish>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Symbols" value={String(rows.length)} />
        <MetricCard label="Provider series" value={String(observed.length - archiveCount)} tone="accent" />
        <MetricCard label="Archived series" value={String(archiveCount)} />
        <MetricCard label="Adjusted" value={String(metadata.adjustedCount)} />
        <MetricCard label="Synthetic series" value={String(metadata.fallbackCount)} tone={metadata.fallbackCount > 0 ? "negative" : "default"} />
        <MetricCard
          label="Latest observed bar"
          value={latestObservedDate ?? "—"}
          hint={latestObservedDate ? `${staleCount} of ${observed.length} observed series stale` : "No observed bar date available"}
          tone={staleCount > 0 ? "negative" : "default"}
        />
      </div>

      <div className="card p-4 text-[12.5px] leading-relaxed text-ink-muted">
        Dataset generated {new Date(metadata.generatedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}; routes revalidate every {Math.round(metadata.revalidateSeconds / 60)} minutes.
      </div>

      <MethodologyCallout
        items={[
          "The three-year watchlist tries Yahoo Finance, then configured Polygon and Alpha Vantage providers for each symbol.",
          "Completed provider responses are retained. When the page deadline expires, pending requests are cancelled and the next refresh starts with the first queued symbol. Archived Yahoo prices cover missing responses when available, followed by synthetic prices.",
          `Bar age and stale status are calculated when the market data is loaded. An observed series is stale when its last bar is more than ${PRICE_STALE_AFTER_DAYS} calendar days old or its date is unavailable.`,
        ]}
      />

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[920px] text-[13px]">
          <thead className="border-b border-line text-[11px] tracking-wider text-ink-soft">
            <tr>
              <th className="px-4 py-3 text-left">Symbol</th>
              <th className="px-4 py-3 text-left">Provider</th>
              <th className="px-4 py-3 text-left">Source type</th>
              <th className="px-4 py-3 text-left">Price basis</th>
              <th className="px-4 py-3 text-right">Rows</th>
              <th className="px-4 py-3 text-left">Coverage</th>
              <th className="px-4 py-3 text-left">Observed bar age</th>
              <th className="px-4 py-3 text-left">Message</th>
            </tr>
          </thead>
          <tbody className="divide-soft">
            {rows.map((row) => (
              <tr key={row.symbol} className="table-row">
                <td className="px-4 py-3 font-semibold text-ink">{row.symbol}</td>
                <td className="px-4 py-3 text-ink-muted">{row.provider}</td>
                <td className="px-4 py-3"><StatusBadge status={row.isFallback ? "synthetic demo" : row.provider === SNAPSHOT_PROVIDER ? "archived snapshot" : "provider response"} /></td>
                <td className="px-4 py-3">{row.isFallback ? "Simulated close" : row.quality.adjusted ? "Adjusted close" : "Raw close"}</td>
                <td className="num px-4 py-3 text-right">{row.prices.length}</td>
                <td className="px-4 py-3 text-ink-muted">{row.quality.firstDate ?? "—"} → {row.quality.lastDate ?? "—"}</td>
                <td className="px-4 py-3 text-ink-muted">{row.isFallback ? "—" : Number.isFinite(row.quality.ageDays) ? `${row.quality.ageDays}d${row.quality.stale ? " · stale" : ""}` : "Unavailable"}</td>
                <td className="px-4 py-3 text-ink-muted">{row.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
