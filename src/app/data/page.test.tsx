import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SNAPSHOT_PROVIDER } from "@/lib/data/marketData";
import DataPage from "./page";

const getDataset = vi.hoisted(() => vi.fn());
vi.mock("@/lib/research", () => ({ getResearchDataset: getDataset }));

const synthetic = {
  symbol: "DEMO",
  provider: "Synthetic fallback",
  isFallback: true,
  prices: [],
  quality: { adjusted: false, lastDate: "2026-08-12" },
};
const archived = {
  symbol: "AAPL",
  provider: SNAPSHOT_PROVIDER,
  isFallback: false,
  prices: [],
  quality: { adjusted: true, lastDate: "2026-07-17", ageDays: 26, stale: true },
};
const metadata = { generatedAt: "2026-08-12", fallbackCount: 1, revalidateSeconds: 3600 };

afterEach(cleanup);

describe("market data coverage", () => {
  it("shows the latest observed bar even when synthetic bars have a newer date", async () => {
    getDataset.mockResolvedValue({
      metadata: { ...metadata, adjustedCount: 1 },
      pricesBySymbol: { AAPL: archived, DEMO: synthetic },
    });
    render(await DataPage());
    const latestBar = screen.getByText("Latest observed bar").parentElement!;
    expect(within(latestBar).getByText("2026-07-17")).toBeInTheDocument();
    expect(within(latestBar).getByText("1 of 1 observed series stale")).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /AAPL/ });
    expect(within(row).getByText("archived snapshot")).toBeInTheDocument();
    expect(within(row).getByText("26d · stale")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /DEMO/ })).getByText("Simulated close")).toBeInTheDocument();
  });

  it("leaves the observed date unavailable for an all-synthetic dataset", async () => {
    getDataset.mockResolvedValue({ metadata: { ...metadata, adjustedCount: 0 }, pricesBySymbol: { DEMO: synthetic } });
    render(await DataPage());
    const latestBar = screen.getByText("Latest observed bar").parentElement!;
    expect(within(latestBar).getByText("—")).toBeInTheDocument();
    expect(within(latestBar).getByText("No observed bar date available")).toBeInTheDocument();
  });
});
