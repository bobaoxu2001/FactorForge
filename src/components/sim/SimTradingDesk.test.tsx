import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SimTradingDesk, { type SimQuote } from "./SimTradingDesk";

const key = "factorforge_sim_v1";
const quote: SimQuote = {
  symbol: "AAPL", name: "Apple", sector: "Technology", price: 100, asOf: "2026-11-05",
  source: "Archived", stale: true,
};
function buyOne() {
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Buy AAPL" }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("Paper trading desk", () => {
  it("retains the price source and date for a fill after new data arrives", () => {
    const { unmount } = render(<SimTradingDesk quotes={[quote]} />);
    expect(screen.getByText("Archived · 2026-11-05 · stale")).toBeInTheDocument();
    buyOne();
    unmount();
    render(<SimTradingDesk quotes={[{ ...quote, source: "Synthetic", stale: false, asOf: "2026-12-10" }]} />);
    expect(screen.getByText("Archived · 2026-11-05 · stale")).toBeInTheDocument();
    expect(screen.getAllByText("Synthetic · 2026-12-10")).toHaveLength(2);
  });

  it("keeps unquoted holdings at cost, labels estimates and disables unavailable orders", () => {
    const { unmount } = render(<SimTradingDesk quotes={[quote]} />);
    buyOne();
    unmount();
    render(<SimTradingDesk quotes={[]} />);
    expect(screen.getByText(/AAPL marked at cost/)).toBeInTheDocument();
    expect(screen.getByText("Account value (estimate)")).toBeInTheDocument();
    expect(screen.queryByText("At or above cost")).not.toBeInTheDocument();
    const row = within(screen.getByRole("row", { name: /AAPL/ }));
    expect(row.getByRole("button", { name: "Sell" })).toBeDisabled();
    expect(row.getByText("No quote")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No quote available" })).toBeDisabled();
  });

  it("preserves malformed storage and requires confirmation before replacing it", () => {
    const malformed = JSON.stringify({ state: { cash: 42, positions: [null] } });
    window.localStorage.setItem(key, malformed);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<SimTradingDesk quotes={[quote]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("could not be verified");
    fireEvent.click(screen.getByRole("button", { name: "Reset book" }));
    expect(window.localStorage.getItem(key)).toBe(malformed);
    fireEvent.click(screen.getByRole("button", { name: "Reset book" }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(JSON.parse(window.localStorage.getItem(key)!).state.cash).toBe(100000);
    expect(screen.getByText("Order ticket")).toBeInTheDocument();
  });

  it("won't replace another tab's newer book with an order or a reset", () => {
    render(<SimTradingDesk quotes={[quote]} />);
    window.localStorage.setItem(key, "changed-elsewhere");
    buyOne();
    expect(screen.getByRole("alert")).toHaveTextContent("another tab");
    expect(screen.queryByText("Trade log")).not.toBeInTheDocument();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Reset book" }));
    expect(window.localStorage.getItem(key)).toBe("changed-elsewhere");
  });

  it("never writes a fresh book over an unreadable local record", () => {
    window.localStorage.setItem(key, "protected");
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => { throw new Error("denied"); });
    render(<SimTradingDesk quotes={[quote]} />);
    buyOne();
    expect(screen.getByRole("alert")).toHaveTextContent("only in this tab");
    expect(window.localStorage.getItem(key)).toBe("protected");
  });

  it("discloses a failed write and saves the full session when storage recovers", () => {
    render(<SimTradingDesk quotes={[quote]} />);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("full"); });
    buyOne();
    expect(screen.getByRole("alert")).toHaveTextContent("only in this tab");
    expect(screen.getByText("Trade log")).toBeInTheDocument();
    buyOne();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(key)!).state.trades).toHaveLength(2);
  });
});
