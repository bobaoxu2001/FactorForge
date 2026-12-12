import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import * as view from "@/lib/events/view";
import ForecastScorecardPage from "./page";

it("dates the scorecard and accounts for records that cannot be scored separately from pending outcomes", () => {
  const rows = view.scoredForecasts();
  const reason = "The original price is missing from this snapshot.";
  const original = rows[0];
  const unscorable = {
    ...original,
    score: { ...original.score, status: "not-scorable" as const, note: reason },
  };
  const spy = vi.spyOn(view, "scoredForecasts").mockReturnValue([unscorable, ...rows.slice(1)]);
  try {
    const { container } = render(<ForecastScorecardPage />);
    expect(container.querySelector("header time")).toHaveAttribute("datetime", view.PLATFORM_AS_OF);
    const through = view.pricesThrough();
    expect(container).toHaveTextContent(`US equities through ${through.equity} and crypto through ${through.crypto}`);
    const excluded = screen.getByRole("heading", { name: "Forecasts without a score" }).closest("section");
    expect(excluded).toHaveTextContent(original.record.instrument);
    expect(excluded).toHaveTextContent(reason);
    const pending = screen.getByRole("table", { name: "Pending forecasts" });
    expect(pending.querySelectorAll("tbody tr")).toHaveLength(rows.slice(1).filter((r) => r.score.status === "pending").length);
  } finally {
    spy.mockRestore();
  }
});
