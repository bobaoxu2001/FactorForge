import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EquityCurveChart from "./EquityCurveChart";

describe("equity chart endpoint comparison", () => {
  const chart = (benchmark: (number | null)[]) => renderToStaticMarkup(
    <EquityCurveChart data={benchmark.map((benchmarkEquity, i) => ({
      date: `2024-01-0${i + 1}`, equity: 100, cash: 100, positionValue: 0, drawdown: 0, benchmarkEquity,
    }))} />,
  );

  it("labels missing or partial benchmark coverage", () => {
    for (const values of [[null, null], [null, 90], [100, null]]) {
      expect(chart(values)).toContain("Full-period benchmark unavailable");
    }
  });

  it("distinguishes equal, higher and lower final equities", () => {
    expect(chart([100, 100])).toContain("Matches benchmark");
    expect(chart([100, 90])).toContain("Ends above benchmark");
    expect(chart([100, 110])).toContain("Ends below benchmark");
  });
});
