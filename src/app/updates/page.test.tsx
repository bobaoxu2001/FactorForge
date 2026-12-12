import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CALENDAR, CLOSE_DATE, EDITION, SOURCES, UPDATES } from "@/data/updates/edition";
import prices from "@/data/updates/weekly-closes.json";
import { DEFAULT_SYMBOLS } from "@/data/watchlist";
import { searchItems } from "@/lib/search";
import { activeHref } from "@/components/layout/Navigation";
import { closeFor } from "@/components/events/EditionLinks";
import UpdatesPage from "./page";
import NvidiaUpdate from "./nvidia/page";
import AnthropicUpdate from "./anthropic/page";

afterEach(cleanup);
describe("December public research edition", () => {
  it("keeps the 30 strategy series covered without adding a newly issued stock to old backtests", () => {
    expect(prices.dates.at(-1)).toBe(CLOSE_DATE);
    expect(CLOSE_DATE < EDITION).toBe(true);
    for (const symbol of DEFAULT_SYMBOLS) expect(closeFor(symbol).close).toBeGreaterThan(0);
    expect(DEFAULT_SYMBOLS).not.toContain("ANT");
    expect(() => closeFor("MISSING")).toThrow();
    for (const { url, symbol } of prices.rows) {
      expect(url.endsWith("/" + symbol.toLowerCase() + "/history/")).toBe(true);
    }
  });

  it("lists both updates and distinguishes future schedules from reports at the cutoff", () => {
    render(<UpdatesPage />);
    for (const item of UPDATES) {
      expect(screen.getByText(item.headline).closest("a")).toHaveAttribute("href", item.href);
      expect(activeHref(item.href)).toBe("/updates");
    }
    for (const event of CALENDAR) {
      const card = screen.getByText(event.label).closest("article")!;
      expect(card).toHaveTextContent(event.date > EDITION ? "Scheduled" : "Released");
      expect(within(card).getByRole("link")).toHaveAttribute("href", event.source);
    }
    expect(screen.getAllByText("Scheduled")).toHaveLength(2);
  });

  it("keeps board dates distinct from disclosure dates and shows the filing behind each action", () => {
    render(<NvidiaUpdate />);
    for (const [effective, publicDate, url] of [["Nov 11", "Nov 12", SOURCES.resignation], ["Nov 22", "Nov 23", SOURCES.reinstatement], ["Dec 7", "Dec 9", SOURCES.compensation]]) {
      const row = screen.getByText(effective + " · Action").closest("li")!;
      expect(row).toHaveTextContent(publicDate + " · Public");
      expect(within(row).getByRole("link")).toHaveAttribute("href", url);
    }
    expect(screen.getByRole("link", { name: /Controls and procedures/ })).toHaveAttribute("href", SOURCES.controls);
  });

  it("uses the IPO and first close as separate reference prices", () => {
    render(<AnthropicUpdate />);
    expect(screen.getByText("$83.00")).toBeVisible();
    expect(screen.getByText("+46.55%")).toBeVisible();
    expect(screen.getByText(/from the first close/)).toHaveTextContent("+25.18%");
    expect(screen.getByRole("link", { name: /Nasdaq notice/ })).toHaveAttribute("href", SOURCES.index);
  });

  it.each(["ANT", "$ANT", "安索菲克", "Anthropic IPO"])("locates the offering for %s", (query) => {
    expect(searchItems(query)[0]?.href).toBe("/updates/anthropic");
  });
  it.each(["Jensen Huang", "黄仁勋", "英伟达 复职"])("locates NVIDIA for %s", (query) => {
    expect(searchItems(query)[0]?.href).toBe("/updates/nvidia");
  });
});
