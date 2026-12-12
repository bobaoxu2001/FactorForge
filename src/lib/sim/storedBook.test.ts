import { describe, expect, it } from "vitest";
import { buy, sell } from "./portfolioSim";
import { freshBook, parseBook } from "./storedBook";

function legacyBook() {
  const book = freshBook();
  for (const [action, shares, price] of [[buy, 10, 14.32], [buy, 5, 17.30], [sell, 4, 16.95]] as const) {
    const result = action(book.state, "AAPL", shares, price);
    if (!result.ok) throw new Error(result.reason);
    book.state = result.state;
    book.history.push({ ts: result.state.trades[0].ts, value: book.state.cash + book.state.positions[0].shares * price });
  }
  return book;
}

describe("Saved simulator books", () => {
  it("reconciles legacy fills with partial sales and preserves the original trade IDs", () => {
    const book = legacyBook();
    expect(parseBook(JSON.stringify(book))).toEqual(book);
  });

  it("rejects inconsistent cash, holdings, fills, unsupported formats and malformed history", () => {
    const book = legacyBook();
    const { state } = book;
    for (const bad of [
      { ...book, state: { ...state, cash: state.cash + 1 } },
      { ...book, state: { ...state, positions: [] } },
      { ...book, state: { ...state, trades: state.trades.slice(1) } },
      { ...book, state: { ...state, realizedPnl: 0 } },
      { ...book, version: 2 },
      { ...book, history: [null] },
    ]) expect(parseBook(JSON.stringify(bad))).toBeNull();
    expect(parseBook("{")).toBeNull();
  });
});
