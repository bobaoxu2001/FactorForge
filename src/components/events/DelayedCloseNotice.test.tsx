import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import DelayedCloseNotice from "./DelayedCloseNotice";

afterEach(cleanup);
const price = { symbol: "BTC-USD", step: "prices", status: "ok", last: "2026-12-10", publicationDelayed: true };

describe("Delayed closing prices", () => {
  it("groups only delayed prices by the actual last close and explains the missing data", () => {
    render(<DelayedCloseNotice runLog={[
      price, { ...price, symbol: "SOL-USD", last: "2026-12-09" },
      { ...price, symbol: "ETH-USD" }, { ...price, symbol: "QQQ", publicationDelayed: false },
      { ...price, symbol: "NVDA", step: "fundamentals" },
    ]} />);
    const note = screen.getByRole("note", { name: "Delayed closing prices" });
    expect(note).toHaveTextContent("provider had not published");
    expect(note).toHaveTextContent("No estimated prices were inserted");
    expect(within(note).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "Last close 2026-12-09 · SOL-USD", "Last close 2026-12-10 · BTC-USD, ETH-USD",
    ]);
  });

  it("renders nothing when no price publication is delayed", () => {
    const { container } = render(<DelayedCloseNotice runLog={[
      { symbol: "BTC-USD", step: "prices", status: "ok" },
      { ...price, publicationDelayed: false }, { ...price, step: "fundamentals" },
    ]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
