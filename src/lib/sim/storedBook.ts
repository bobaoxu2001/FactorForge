import { buy, createInitialState, sell, type SimState } from "./portfolioSim";

export const BOOK_KEY = "factorforge_sim_v1";

export interface StoredBook {
  state: SimState;
  history: { ts: number; value: number }[];
}

export function freshBook(): StoredBook {
  const state = createInitialState();
  return { state, history: [{ ts: state.createdAt, value: state.startingCapital }] };
}

function validTime(ts: number) {
  return Number.isSafeInteger(ts) && ts >= 0 && ts <= 8.64e15;
}

/** Read the existing v1 format. Reconcile each saved fill against the same
 * engine that placed it, before rendering or replacing the original record. */
export function parseBook(raw: string): StoredBook | null {
  try {
    const parsed = JSON.parse(raw) as StoredBook & { version?: unknown };
    if (parsed.version !== undefined && parsed.version !== 1) return null;
    const { state, history } = parsed;
    if (!state || !Array.isArray(state.positions) || !Array.isArray(state.trades)
        || !Number.isFinite(state.startingCapital) || state.startingCapital <= 0 || !validTime(state.createdAt)
        || !Array.isArray(history) || history.some((p) => !p || !validTime(p.ts) || !Number.isFinite(p.value) || p.value < 0)) return null;

    let book = createInitialState(state.startingCapital, state.createdAt);
    const ids = new Set<string>();
    for (const t of [...state.trades].reverse()) {
      if (!t || typeof t.id !== "string" || !t.id || ids.has(t.id) || !validTime(t.ts)
          || typeof t.symbol !== "string" || t.symbol !== t.symbol.trim().toUpperCase()
          || (t.quoteLabel !== undefined && typeof t.quoteLabel !== "string")
          || (t.side !== "buy" && t.side !== "sell")) return null;
      ids.add(t.id);
      // Discard replayed IDs and history so work stays linear in the number
      // of fills for the fixed universe of symbols.
      const result = (t.side === "buy" ? buy : sell)({ ...book, trades: [] }, t.symbol, t.shares, t.price, t.ts);
      if (!result.ok || result.state.cash !== t.cashAfter || result.state.trades[0].realized !== t.realized) return null;
      book = result.state;
    }
    if (book.cash !== state.cash || book.realizedPnl !== state.realizedPnl || book.positions.length !== state.positions.length) return null;
    if (!book.positions.every((p, index) => {
      const saved = state.positions[index];
      return saved?.symbol === p.symbol && saved.shares === p.shares && saved.avgCost === p.avgCost;
    })) return null;
    return { state, history };
  } catch {
    return null;
  }
}
