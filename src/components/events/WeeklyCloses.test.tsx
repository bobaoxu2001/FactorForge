import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import edition from "@/data/updates/weekly-closes.json";
import WeeklyCloses from "./WeeklyCloses";

afterEach(cleanup);

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
const tickers = () => screen.getAllByRole("rowheader").map((header) => header.querySelector("a")!.firstChild!.textContent);

describe("Weekly market closes", () => {
  it("opens on the featured symbols and compares one and five trading sessions separately", () => {
    render(<WeeklyCloses />);
    expect(screen.getByRole("region").id).toBe("weekly-closes");
    expect(screen.getByText(/Fixed edition/)).toHaveTextContent("Dec 4 – Dec 11, 2026");
    expect(tickers()).toEqual(["NVDA", "ANT", "QQQ", "AMZN", "GOOGL", "MSFT", "AVGO", "ORCL"]);
    const nvda = within(screen.getByRole("row", { name: /NVDA/ }));
    expect(nvda.getByText("$127.53")).toBeVisible();
    expect(nvda.getByText("+1.56%")).toBeVisible();
    expect(nvda.getByText("-8.13%")).toBeVisible();
    expect(screen.getByText(/unadjusted price changes/)).toHaveTextContent("exclude dividends and other distributions");
    expect(screen.getByText(/static edition/)).toHaveTextContent("separate from the older strategy data and paper ledger");
  });

  it("links all 40 named symbols to their individual histories and checks six valid closes per symbol", () => {
    render(<WeeklyCloses />);
    click("Show all 40 symbols");
    expect(edition.dates).toEqual(["2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(new Set(tickers()).size).toBe(40);
    const links = screen.getAllByRole("link");
    for (const row of edition.rows) {
      const link = links.find((a) => a.getAttribute("href") === row.url)!;
      expect(link).toHaveAccessibleName(new RegExp(`^${row.symbol} · (?!undefined).+ price history on Stock Analysis$`));
      expect(row.closes).toHaveLength(6);
      expect(row.closes.every((close) => Number.isFinite(close) && close > 0)).toBe(true);
    }
    click("Show fewer");
    expect(tickers()).toHaveLength(8);
  });

  it("shows the raw daily data behind each sparkline and closes it on a second click", () => {
    render(<WeeklyCloses />);
    click("ANT daily closes");
    expect(screen.getByRole("button", { name: "ANT daily closes" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("definition").map((el) => el.textContent)).toEqual(["$126.00", "$115.68", "$116.80", "$118.47", "$116.20", "$121.64"]);
    click("ANT daily closes");
    expect(screen.queryByRole("definition")).toBeNull();
  });

  it("filters the full data set, combines the AI group with search and restores the initial view", () => {
    render(<WeeklyCloses />);
    search(" $crwv ");
    expect(tickers()).toEqual(["CRWV"]);
    search("Taiwan");
    expect(tickers()).toEqual(["TSM"]);
    search("Anthropic");
    expect(tickers()).toEqual(["ANT"]);
    search("Apple");
    expect(tickers()).toEqual(["AAPL"]);
    click(/AI-linked/);
    expect(screen.getByText(/No matching symbols/)).toBeVisible();
    search("");
    click("Show all 17 symbols");
    expect(tickers()).toContain("VRT");
    expect(tickers()).not.toContain("QQQ");
    click("Reset view");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 8 of 40");
  });

  it("sorts the complete universe numerically in both directions with accessible column order", () => {
    render(<WeeklyCloses />);
    click("Sort by five-session change");
    expect(tickers()[0]).toBe("AVGO");
    expect(screen.getByText("+10.60%")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: /five-session/ })).toHaveAttribute("aria-sort", "descending");
    click("Sort by five-session change");
    expect(tickers()[0]).toBe("CRWV");
    click("Sort by closing price");
    expect(tickers()[0]).toBe("MU");
    click("Sort by ticker");
    expect(tickers()[0]).toBe("AAPL");
  });
});
