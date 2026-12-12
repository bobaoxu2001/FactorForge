import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import NvidiaSessions from "./NvidiaSessions";

afterEach(cleanup);

describe("NVIDIA disclosure sessions", () => {
  it("pairs each regular close with the prior US session for both instruments", () => {
    render(<NvidiaSessions />);
    const table = screen.getByRole("table", { name: /NVDA and QQQ close-to-close/i });
    const rows = within(table).getAllByRole("row").slice(1);
    const expected = [
      ["2026-11-11", "2026-11-12", "-4.34%", "$173.73", "$166.19", "-0.32%", "$690.38", "$688.17"],
      ["2026-11-20", "2026-11-23", "+31.48%", "$125.53", "$165.05", "+7.00%", "$608.45", "$651.03"],
      ["2026-12-09", "2026-12-10", "-5.46%", "$132.82", "$125.57", "-3.23%", "$653.69", "$632.60"],
      ["2026-12-10", "2026-12-11", "+1.56%", "$125.57", "$127.53", "+1.26%", "$632.60", "$640.57"],
    ];
    expect(rows).toHaveLength(expected.length);
    rows.forEach((row, index) => {
      const [start, end, nvdaMove, nvdaStart, nvdaEnd, qqqMove, qqqStart, qqqEnd] = expected[index];
      expect(Array.from(row.querySelectorAll("time"), (t) => t.dateTime)).toEqual([start, end]);
      const [nvda, qqq] = within(row).getAllByRole("cell");
      for (const text of [nvdaMove, nvdaStart, nvdaEnd]) expect(nvda).toHaveTextContent(text);
      for (const text of [qqqMove, qqqStart, qqqEnd]) expect(qqq).toHaveTextContent(text);
    });
  });

  it("links to each price series and discloses the overlap and causal limitation", () => {
    const { container } = render(<NvidiaSessions />);
    expect(screen.getByRole("link", { name: "NVDA" })).toHaveAttribute("href", "https://stockanalysis.com/stocks/nvda/history/");
    expect(screen.getByRole("link", { name: "QQQ" })).toHaveAttribute("href", "https://stockanalysis.com/etf/qqq/history/");
    expect(screen.getByRole("link", { name: "QQQ holds NVIDIA" })).toHaveAttribute("href", "https://stockanalysis.com/etf/qqq/holdings/");
    expect(screen.getByRole("link", { name: "Broadcom earnings" })).toHaveAttribute("href", expect.stringContaining("www.sec.gov/Archives/"));
    expect(container).toHaveTextContent("cannot establish what caused");
    expect(container).toHaveTextContent("Dec 12, 2026");
  });
});
