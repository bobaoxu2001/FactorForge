import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SNAPSHOT_PROVIDER } from "@/lib/data/marketData";
import { buildMarketStressReport, buildPreviewStressReport, priceCoverage } from "@/lib/quant/marketStress";
import type { HistoricalPriceResult } from "@/types/market";
import DataSourceStatus from "./DataSourceStatus";
import MarketRegimeBanner from "./MarketRegimeBanner";

afterEach(cleanup);

function history(symbol: string, provider: string, end: string, isFallback = false): HistoricalPriceResult {
  return {
    symbol, range: "3y", provider, isFallback, status: isFallback ? "fallback" : "ok", message: "",
    prices: [{ date: end, open: 1, close: 1, high: 1, low: 1, volume: 1 }], updatedAt: "2025-10-01T00:00:00Z",
    quality: {
      source: isFallback ? "fallback" : "yahoo", adjusted: false, rows: 1, fetchedAt: "", firstDate: end,
      lastDate: "2025-10-01", stale: isFallback,
    },
  };
}
const archived = history("ABC", SNAPSHOT_PROVIDER, "2024-07-11");
const provider = history("DEF", "Other provider", "2024-09-10");
const synthetic = history("TEST", "Example", "2025-10-01", true);

it("reports the range of actual observed end dates and keeps synthetic bars out of stale counts", () => {
  const report = buildMarketStressReport({ archived, provider, synthetic }, []);
  expect(report).toMatchObject({
    realCount: 2, archivedCount: 1, fallbackCount: 1, staleCount: 2, asOf: "2024-09-10", dataQuality: "mixed",
  });
  const { container } = render(<MarketRegimeBanner report={report} />);
  expect(screen.getByText("Latest observed bar · 2024-09-10")).toBeInTheDocument();
  expect(screen.getByText(/end dates vary from 2024-07-11 to 2024-09-10/)).toBeInTheDocument();
  expect(screen.getByText("1 provider · 1 archived · 1 synthetic")).toBeInTheDocument();
  expect(screen.getByText("2 of 2 observed series stale")).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/2025-10-01|lower today|live data/i);
});

it("shows neither a synthetic cutoff nor observed provenance on a stress preview", () => {
  const report = buildMarketStressReport({ synthetic }, []);
  expect(report).toMatchObject({ asOf: null, staleCount: 0, fallbackCount: 1, realCount: 0 });
  const { rerender } = render(<MarketRegimeBanner report={report} />);
  expect(screen.getByText("No observed bar date available")).toBeInTheDocument();
  expect(screen.queryByText(/observed series stale/)).not.toBeInTheDocument();
  rerender(<MarketRegimeBanner report={buildPreviewStressReport(buildMarketStressReport({ archived }, []))} />);
  expect(screen.getByText(/Illustrative preview/)).toBeInTheDocument();
  expect(screen.queryByText(/Latest observed bar/)).not.toBeInTheDocument();
});

it("separates archived prices from raw prices and stale observations from simulated dates", () => {
  expect(priceCoverage(archived, new Date("2024-07-12"))).toMatchObject({ archived: true, stale: false });
  const { rerender } = render(<DataSourceStatus result={archived} />);
  expect(screen.getByText("Archived snapshot")).toBeInTheDocument();
  expect(screen.getByText("raw prices")).toBeInTheDocument();
  expect(screen.getByText("stale · last bar 2024-07-11")).toBeInTheDocument();
  rerender(<DataSourceStatus result={synthetic} />);
  expect(screen.getByText("Synthetic demo")).toBeInTheDocument();
  expect(screen.queryByText(/last bar|raw prices|stale/)).not.toBeInTheDocument();
});
