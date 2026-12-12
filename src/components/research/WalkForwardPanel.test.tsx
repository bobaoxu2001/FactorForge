import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { WalkForwardSplit, WindowMetrics } from "@/lib/quant/walkForward";
import WalkForwardPanel from "./WalkForwardPanel";

const sample: WindowMetrics = {
  startDate: "2026-01-05", endDate: "2026-06-30", bars: 120, totalReturn: 0.05, annualizedReturn: 0.1,
  benchmarkReturn: 0.01, excessReturn: 0.04, sharpe: 1, volatility: 0.1, maxDrawdown: -0.05,
  tradeCount: 3, winRate: 0,
};

it("distinguishes no exits from no wins and formats positive changes with a single sign", () => {
  const split: WalkForwardSplit = {
    inSample: sample,
    outOfSample: { ...sample, startDate: sample.endDate, endDate: "2026-12-22", tradeCount: 0, winRate: null },
    degradation: { sharpe: 0, annualizedReturn: 0.025, maxDrawdown: 0, winRate: null },
    splitDate: sample.endDate, splitRatio: 0.5, verdict: "robust",
  };
  const { container } = render(<WalkForwardPanel split={split} />);
  expect(screen.getByText(/use exit dates/)).toBeInTheDocument();
  expect(screen.getByText("0.0%")).toBeInTheDocument();
  expect(screen.getAllByText("—")).toHaveLength(2);
  expect(screen.getByText("+2.5%")).toBeInTheDocument();
  expect(container.textContent).not.toContain("++");
});
