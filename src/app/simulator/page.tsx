import type { Metadata } from "next";
import PageHeader from "@/components/layout/PageHeader";
import PlainEnglish from "@/components/learn/PlainEnglish";
import SimTradingDesk, { type SimQuote } from "@/components/sim/SimTradingDesk";
import { UNIVERSE } from "@/data/watchlist";
import { getWatchlistPrices, SNAPSHOT_PROVIDER } from "@/lib/data/marketData";

export const metadata: Metadata = {
  title: "Trade Simulator",
  description:
    "Practice with $100k of virtual cash and inspect the source and date of each simulated fill. No real orders.",
};

// Request the available closes with provenance, including archived and synthetic data.
export const dynamic = "force-dynamic";

export default async function SimulatorPage() {
  const prices = await getWatchlistPrices("3y");

  const quotes = UNIVERSE.map<SimQuote>((c) => {
    const result = prices[c.symbol];
    const last = result?.prices.at(-1);
    return {
      symbol: c.symbol,
      name: c.name,
      sector: c.sector,
      price: last?.close ?? 0,
      asOf: last?.date ?? null,
      source: result?.isFallback ? "Synthetic" : result?.provider === SNAPSHOT_PROVIDER ? "Archived" : "Provider",
      stale: !result?.isFallback && (result?.quality.stale ?? true),
    };
  }).filter((q) => Number.isFinite(q.price) && q.price > 0);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Trade Simulator"
        title="Paper trading desk"
        subtitle="Practice with $100,000 in virtual cash. Each simulated trade uses the displayed closing price. Reload to check for newer quotes."
      />

      <PlainEnglish>
        Check the date and source before you place a simulated order. Each symbol can use a provider response,
        an archived price or a synthetic demo price. Your positions and trade history stay in this browser.
      </PlainEnglish>

      <SimTradingDesk quotes={quotes} />
    </div>
  );
}
