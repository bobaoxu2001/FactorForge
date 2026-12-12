import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { STRATEGY_CATALOG } from "@/data/strategyCatalog";
import { calculateMetrics } from "@/lib/quant/metrics";
import type { HistoricalPriceResult } from "@/types/market";
import SymbolComparison from "./SymbolComparison";

afterEach(cleanup);

const prices: Record<string, HistoricalPriceResult> = {
  NVDA: {
    symbol: "NVDA", range: "3y", provider: "test", isFallback: false, status: "ok", message: "",
    prices: [{ date: "2024-01-10", open: 1, close: 1, high: 1, low: 1, volume: 1 }],
    updatedAt: new Date().toISOString(),
    quality: {
      source: "yahoo", adjusted: true, rows: 1, fetchedAt: "", firstDate: "2024-01-10",
      lastDate: "2024-01-10", stale: false,
    },
  },
};
const runs = STRATEGY_CATALOG.flatMap((strategy) => ["AAPL", "NVDA"].map((symbol) => ({
  symbol, strategyId: strategy.id, strategyName: strategy.name, metrics: calculateMetrics([], [], null),
})));

it("keeps the selected ticker in every strategy link and shows missing ratios as unavailable", () => {
  render(<SymbolComparison prices={prices} runs={runs} symbol="NVDA" />);
  const table = within(screen.getByRole("table", { name: /NVDA historical/ }));
  expect(screen.getByRole("combobox")).toHaveValue("NVDA");
  expect(screen.getByText(/stale · last bar 2024-01-10/)).toBeInTheDocument();
  expect(table.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(
    STRATEGY_CATALOG.map((rule) => `/strategies/${rule.id}?symbol=NVDA`),
  );
  expect(table.getAllByText("—")).toHaveLength(2 * STRATEGY_CATALOG.length);
});

it("distinguishes an unknown or unpriced ticker from the initial picker", () => {
  const view = render(<SymbolComparison prices={prices} runs={runs} symbol="all" />);
  expect(screen.queryByRole("status")).toBeNull();
  for (const symbol of ["UNKNOWN", "AAPL", "constructor"]) {
    view.rerender(<SymbolComparison prices={prices} runs={runs} symbol={symbol} />);
    expect(screen.getByRole("status")).toHaveTextContent("No backtest");
    expect(screen.queryByRole("table")).toBeNull();
  }
});
