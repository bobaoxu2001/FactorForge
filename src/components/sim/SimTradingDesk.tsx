"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BOOK_KEY, freshBook, parseBook, type StoredBook } from "@/lib/sim/storedBook";
import MetricCard from "@/components/cards/MetricCard";
import { num, pct, pctPlain, signedTone, usd } from "@/lib/utils/format";
import {
  buy,
  sell,
  snapshot,
  summarizePositions,
  summarizeTrades,
  summarizeSectorExposure,
  createInitialState,
  DEFAULT_STARTING_CAPITAL,
  type SectorExposure,
} from "@/lib/sim/portfolioSim";

export interface SimQuote {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  asOf: string | null;
  source: "Provider" | "Archived" | "Synthetic";
  stale: boolean;
}

function sourceLabel(q: SimQuote) {
  return `${q.source} · ${q.asOf ?? "Date unavailable"}${q.stale ? " · stale" : ""}`;
}

const money2 = (v: number) => `$${num(v, 2)}`;
type StorageStatus = "ready" | "invalid" | "unsaved" | "conflict";

export default function SimTradingDesk({ quotes }: { quotes: SimQuote[] }) {
  const [hydrated, setHydrated] = useState(false);
  const [storage, setStorage] = useState<StorageStatus>("ready");
  const lastSaved = useRef<string | null | undefined>(undefined);
  const [data, setData] = useState<StoredBook>(() => ({
    state: createInitialState(DEFAULT_STARTING_CAPITAL, 0),
    history: [],
  }));

  // Side / symbol / quantity for the order ticket.
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [symbol, setSymbol] = useState<string>(quotes[0]?.symbol ?? "");
  const [qtyStr, setQtyStr] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  // localStorage is client-only — load after mount to avoid a hydration mismatch.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BOOK_KEY);
      lastSaved.current = raw;
      const saved = raw === null ? freshBook() : parseBook(raw);
      if (saved) setData(saved);
      else setStorage("invalid");
    } catch {
      setData(freshBook());
      setStorage("unsaved");
    }
    setHydrated(true);
  }, []);

  const latestPrices = useMemo(
    () => Object.fromEntries(quotes.map((q) => [q.symbol, q.price])),
    [quotes],
  );
  const quoteFor = useMemo(() => new Map(quotes.map((q) => [q.symbol, q])), [quotes]);

  const snap = useMemo(() => snapshot(data.state, latestPrices), [data.state, latestPrices]);
  const bookSummary = useMemo(() => summarizePositions(snap), [snap]);
  const tradeSummary = useMemo(() => summarizeTrades(data.state), [data.state]);
  const sectorExposure = useMemo(
    () => summarizeSectorExposure(snap, (sym) => quoteFor.get(sym)?.sector),
    [snap, quoteFor],
  );

  // Compare with what this tab read. A stale ticket must not erase other
  // fills or undo a reset. Failed writes leave the last saved version intact.
  function commit(updated: StoredBook) {
    if (lastSaved.current !== undefined) {
      try {
        if (window.localStorage.getItem(BOOK_KEY) !== lastSaved.current) {
          if (storage === "invalid") setError("The saved book changed in another tab. Reload before resetting.");
          else setStorage("conflict");
          return false;
        }
        const raw = JSON.stringify(updated);
        window.localStorage.setItem(BOOK_KEY, raw);
        lastSaved.current = raw;
        setStorage("ready");
      } catch {
        if (storage === "invalid") {
          setError("Storage is unavailable. The saved book has been preserved.");
          return false;
        }
        setStorage("unsaved");
      }
    }
    setData(updated);
    return true;
  }

  function submitOrder(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const shares = Number(qtyStr);
    const quote = quoteFor.get(symbol);
    if (!quote) return;
    const price = quote.price;
    const now = Date.now();
    const result = side === "buy" ? buy(data.state, symbol, shares, price, now) : sell(data.state, symbol, shares, price, now);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    const state = result.state;
    state.trades[0].quoteLabel = sourceLabel(quote);
    const value = snapshot(state, latestPrices).totalValue;
    if (commit({ state, history: [...data.history, { ts: now, value }] })) setQtyStr("");
  }

  function setMax() {
    const price = quoteFor.get(symbol)?.price ?? 0;
    if (price <= 0) return;
    if (side === "buy") {
      setQtyStr(String(Math.floor(data.state.cash / price)));
    } else {
      const held = data.state.positions.find((p) => p.symbol === symbol)?.shares ?? 0;
      setQtyStr(String(held));
    }
  }

  function sellPosition(sym: string, shares: number) {
    setSide("sell");
    setSymbol(sym);
    setQtyStr(String(shares));
    setError(null);
  }

  function downloadBook() {
    const raw = storage === "invalid" ? lastSaved.current : JSON.stringify(data);
    if (raw == null) return;
    const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "factorforge-sim-book.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function reset() {
    if (typeof window !== "undefined" && !window.confirm("Reset your simulated book to $100,000 cash? This clears all positions and history.")) {
      return;
    }
    if (!commit(freshBook())) return;
    setError(null);
    setQtyStr("");
  }

  if (!hydrated) {
    return (
      <div className="card p-6 text-[13px] text-ink-muted">Loading your simulated desk…</div>
    );
  }

  if (storage === "invalid") {
    return (
      <div className="card space-y-3 p-5 text-[13px]" role="alert">
        <p>The saved book could not be verified. It is unchanged. Resetting will replace the saved positions and trade log.</p>
        <button type="button" className="mr-3 text-accent underline" onClick={downloadBook}>Download original record</button>
        <button type="button" className="rounded-md border border-line px-3 py-2" onClick={reset}>Reset book</button>
        {error && <p>{error}</p>}
      </div>
    );
  }

  const selectedQuote = quoteFor.get(symbol);
  const price = selectedQuote?.price ?? 0;
  const missing = snap.positions.filter((p) => p.markedAtCost);
  const quotedCount = bookSummary.count - missing.length;
  const qty = Number(qtyStr);
  const estimate = Number.isFinite(qty) && qty > 0 ? qty * price : 0;
  const held = data.state.positions.find((p) => p.symbol === symbol)?.shares ?? 0;
  const returnTone = snap.totalReturn >= 0 ? "positive" : "negative";

  return (
    <div className="space-y-6">
      {/* Disclaimer + data freshness */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-600/25 bg-emerald-300/[0.08] px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
          Simulation only · virtual money · no broker
        </span>
        <span className="text-[11.5px] text-ink-soft">
          {quotes.length ? `${quotes.length} quotes · ${quotes.filter((q) => q.source === "Archived").length} archived · ${quotes.filter((q) => q.source === "Synthetic").length} synthetic · ${quotes.filter((q) => q.stale).length} stale` : "No quotes available. Reload to try again."}
        </span>
      </div>

      {(storage === "unsaved" || storage === "conflict") && (
        <p role="alert" className="rounded-md border border-amber-600/30 p-3 text-[13px] text-amber-800">
          {storage === "conflict"
            ? "The saved book changed in another tab. Your action was cancelled. Reload to view the saved book."
            : "Browser storage is unavailable. Changes are only in this tab and may be lost on reload."}
          <button type="button" className="ml-2 underline" onClick={downloadBook}>Download this tab’s book</button>
        </p>
      )}
      {missing.length > 0 && (
        <p role="status" className="rounded-md border border-amber-600/30 p-3 text-[13px] text-amber-800">
          {missing.map((p) => p.symbol).join(", ")} marked at cost. Account totals and weights are estimates.
          Positions without quotes are excluded from return rankings.
        </p>
      )}

      {/* Hero: total value + return */}
      <div className="card relative overflow-hidden p-5 md:p-6">
        <div className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:items-center">
          <div>
            <div className="text-[10.5px] text-ink-soft">Account value{missing.length ? " (estimate)" : ""}</div>
            <div className="num mt-1 text-[40px] font-semibold leading-none tracking-tight text-ink md:text-[52px]">
              {usd(snap.totalValue)}
            </div>
            <div className={`mt-2 text-[15px] font-semibold ${snap.totalReturn >= 0 ? "text-brand-green" : "text-rose-700"}`}>
              {pct(snap.totalReturnPct)} <span className="text-ink-muted font-normal">({snap.totalReturn >= 0 ? "+" : ""}{usd(snap.totalReturn)} vs {usd(data.state.startingCapital)} start)</span>
            </div>
          </div>
          <Sparkline points={data.history.map((h) => h.value)} up={snap.totalReturn >= 0} />
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard label="Total return" value={pct(snap.totalReturnPct)} tone={returnTone} hint={`${usd(snap.totalValue)} total`} />
        <MetricCard label="Cash" value={usd(snap.cash)} hint={`${quotes.length} symbols tradable`} />
        <MetricCard label="Invested" value={usd(snap.investedValue)} hint={`${snap.positions.length} position${snap.positions.length === 1 ? "" : "s"}`} />
        <MetricCard label="Realized P&L" value={usd(snap.realizedPnl)} tone={snap.realizedPnl >= 0 ? "positive" : "negative"} hint={`Unrealized ${usd(snap.unrealizedPnl)}`} />
      </div>

      {/* Book analytics — derived from the snapshot, only meaningful once you hold something */}
      {quotedCount > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricCard
            label="At or above cost"
            value={`${bookSummary.winners} / ${quotedCount}`}
            tone={bookSummary.winners >= bookSummary.losers ? "positive" : "negative"}
            hint={`${bookSummary.losers} down · quoted positions`}
          />
          <MetricCard
            label="Top concentration"
            value={`${(bookSummary.topWeight * 100).toFixed(1)}%`}
            hint={bookSummary.topSymbol ? `${bookSummary.topSymbol} largest` : undefined}
            tone={bookSummary.topWeight > 0.4 ? "negative" : "default"}
          />
          <MetricCard
            label="Best position"
            value={bookSummary.bestPosition ? pct(bookSummary.bestPosition.unrealizedPct) : "—"}
            tone={bookSummary.bestPosition ? signedTone(bookSummary.bestPosition.unrealizedPct) : "default"}
            hint={bookSummary.bestPosition?.symbol}
          />
          <MetricCard
            label="Invested"
            value={`${(bookSummary.investedWeight * 100).toFixed(0)}%`}
            hint={`${(100 - bookSummary.investedWeight * 100).toFixed(0)}% cash`}
          />
        </div>
      )}

      {/* Realized trading stats — decision quality on closed trades, distinct
          from the open-book analytics above. Appears once a trade is closed. */}
      {tradeSummary.closedTrades > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] text-ink-soft">
            Realized trading stats · {tradeSummary.closedTrades} closed trade{tradeSummary.closedTrades === 1 ? "" : "s"}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <MetricCard
              label="Win rate"
              termId="winrate"
              value={pctPlain(tradeSummary.winRate)}
              tone={tradeSummary.winRate >= 0.5 ? "positive" : "default"}
              hint={`${tradeSummary.wins}W · ${tradeSummary.losses}L`}
            />
            <MetricCard
              label="Profit factor"
              termId="profitfactor"
              value={
                tradeSummary.profitFactor !== null
                  ? num(tradeSummary.profitFactor, 2)
                  : tradeSummary.grossProfit > 0
                    ? "∞"
                    : "—"
              }
              tone={
                tradeSummary.profitFactor === null
                  ? tradeSummary.grossProfit > 0
                    ? "positive"
                    : "default"
                  : tradeSummary.profitFactor >= 1
                    ? "positive"
                    : "negative"
              }
              hint={`${usd(tradeSummary.grossProfit)} won · ${usd(tradeSummary.grossLoss)} lost`}
            />
            <MetricCard
              label="Expectancy / trade"
              termId="expectancy"
              value={usd(tradeSummary.expectancy)}
              tone={tradeSummary.expectancy >= 0 ? "positive" : "negative"}
              hint="Avg realized per closed trade"
            />
            <MetricCard
              label="Avg win / loss"
              value={`${usd(tradeSummary.avgWin)} / ${usd(tradeSummary.avgLoss)}`}
              hint={
                tradeSummary.bestTrade && tradeSummary.worstTrade
                  ? `Best ${usd(tradeSummary.bestTrade.realized)} ${tradeSummary.bestTrade.symbol} · Worst ${usd(tradeSummary.worstTrade.realized)} ${tradeSummary.worstTrade.symbol}`
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {/* Sector exposure — a single-name desk can still be one concentrated
          bet; this shows the invested book grouped by sector. */}
      {sectorExposure.length > 0 && <SectorExposureCard exposure={sectorExposure} />}

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Holdings */}
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-ink">Holdings</h2>
            <button
              type="button"
              onClick={reset}
              className="rounded-lg border border-line bg-ink/[0.04] px-3 py-1.5 text-[11.5px] text-ink-muted transition-colors hover:text-ink"
            >
              Reset book
            </button>
          </div>

          {snap.positions.length === 0 ? (
            <p className="mt-4 text-[13px] text-ink-muted">No positions yet. Use the order ticket to buy your first name.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] text-[12.5px]">
                <thead>
                  <tr className="border-b border-line text-left text-[10.5px] text-ink-soft">
                    <th className="pb-2 pr-3 font-medium">Symbol</th>
                    <th className="pb-2 pr-3 text-right font-medium">Shares</th>
                    <th className="pb-2 pr-3 text-right font-medium">Avg cost</th>
                    <th className="pb-2 pr-3 text-right font-medium">Last</th>
                    <th className="pb-2 pr-3 text-right font-medium">Mkt value</th>
                    <th className="pb-2 pr-3 text-right font-medium">Unrealized</th>
                    <th className="pb-2 pr-3 text-right font-medium">Weight</th>
                    <th className="pb-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {snap.positions.map((p) => (
                    <tr key={p.symbol} className="border-b border-line/60">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-ink">{p.symbol}</div>
                        <div className="text-[11px] text-ink-soft">{quoteFor.get(p.symbol)?.name ?? ""}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-right num text-ink">{num(p.shares, 0)}</td>
                      <td className="py-2.5 pr-3 text-right num text-ink-muted">{money2(p.avgCost)}</td>
                      <td className="py-2.5 pr-3 text-right num text-ink">
                        {p.markedAtCost ? "No quote" : money2(p.lastPrice)}
                        <div className="text-[11px] text-ink-soft">{p.markedAtCost ? "At cost" : sourceLabel(quoteFor.get(p.symbol)!)}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-right num text-ink">{usd(p.marketValue)}</td>
                      <td className={`py-2.5 pr-3 text-right num ${p.unrealizedPnl >= 0 ? "text-brand-green" : "text-rose-700"}`}>
                        {p.markedAtCost ? "—" : <>{usd(p.unrealizedPnl)} <span className="ml-1 text-[11px] opacity-80">({pct(p.unrealizedPct)})</span></>}
                      </td>
                      <td className="py-2.5 pr-3 text-right num text-ink-muted">{(p.weight * 100).toFixed(1)}%</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={p.markedAtCost}
                          onClick={() => sellPosition(p.symbol, p.shares)}
                          className="rounded-lg border disabled:cursor-not-allowed disabled:opacity-50 border-rose-600/30 bg-rose-400/10 px-2.5 py-1 text-[11px] font-medium text-rose-800 transition-colors hover:bg-rose-400/20"
                        >
                          Sell
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Order ticket */}
        <div className="card p-5">
          <h2 className="text-[15px] font-semibold text-ink">Order ticket</h2>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => { setSide("buy"); setError(null); }}
              className={`h-9 rounded-lg border text-[13px] font-semibold transition-colors ${side === "buy" ? "border-emerald-600/45 bg-emerald-300/15 text-emerald-800" : "border-line bg-ink/[0.04] text-ink-muted hover:text-ink"}`}
            >
              Buy
            </button>
            <button
              type="button"
              onClick={() => { setSide("sell"); setError(null); }}
              className={`h-9 rounded-lg border text-[13px] font-semibold transition-colors ${side === "sell" ? "border-rose-600/45 bg-rose-400/15 text-rose-800" : "border-line bg-ink/[0.04] text-ink-muted hover:text-ink"}`}
            >
              Sell
            </button>
          </div>

          <form onSubmit={submitOrder} className="mt-4 space-y-3">
            <label className="block">
              <span className="text-[11px] text-ink-soft">Symbol</span>
              <select
                disabled={!quotes.length}
                value={symbol}
                onChange={(e) => { setSymbol(e.target.value); setError(null); }}
                className="mt-1 h-10 w-full rounded-md border border-line bg-ink/[0.04] px-3 text-[13px] text-ink focus:border-accent/45 focus:outline-none"
              >
                {!selectedQuote && <option value={symbol}>No quote available</option>}
                {quotes.map((q) => (
                  <option key={q.symbol} value={q.symbol}>
                    {q.symbol} — {q.name} ({money2(q.price)})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] text-ink-soft">Shares</span>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="number"
                  disabled={!selectedQuote}
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={qtyStr}
                  onChange={(e) => { setQtyStr(e.target.value); setError(null); }}
                  placeholder="0"
                  className="h-10 w-full min-w-0 rounded-md border border-line bg-ink/[0.04] px-3 text-[13px] text-ink focus:border-accent/45 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!selectedQuote}
                  onClick={setMax}
                  className="h-10 shrink-0 rounded-md border border-line bg-ink/[0.04] px-3 text-[12px] text-ink-muted transition-colors hover:text-ink"
                >
                  Max
                </button>
              </div>
            </label>

            <div className="rounded-md border border-line bg-ink/[0.02] px-3 py-2.5 text-[12px] text-ink-muted">
              <div className="flex items-center justify-between">
                <span>Price</span>
                <span className="num text-ink">{selectedQuote ? money2(price) : "—"}</span>
              </div>
              {selectedQuote && <p className="mt-1 text-[11.5px] text-ink-soft">{sourceLabel(selectedQuote)}</p>}
              <div className="mt-1 flex items-center justify-between">
                <span>{side === "buy" ? "Estimated cost" : "Estimated proceeds"}</span>
                <span className="num text-ink">{selectedQuote ? money2(estimate) : "—"}</span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span>{side === "buy" ? "Buying power" : "Shares held"}</span>
                <span className="num text-ink">{side === "buy" ? money2(snap.cash) : `${num(held, 0)}`}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-md border border-rose-600/35 bg-rose-400/10 px-3 py-2 text-[12.5px] text-rose-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={!selectedQuote || storage === "conflict"}
              className={`h-11 w-full rounded-md border disabled:cursor-not-allowed disabled:opacity-50 text-[14px] font-semibold transition-colors ${side === "buy" ? "border-emerald-600/40 bg-emerald-300/15 text-emerald-800 hover:bg-emerald-300/25" : "border-rose-600/40 bg-rose-400/15 text-rose-800 hover:bg-rose-400/25"}`}
            >
              {selectedQuote ? `${side === "buy" ? "Buy" : "Sell"} ${symbol}` : "No quote available"}
            </button>
          </form>
        </div>
      </div>

      {/* Trade log */}
      {data.state.trades.length > 0 && (
        <div className="card p-5">
          <h2 className="text-[15px] font-semibold text-ink">Trade log</h2>
          <div className="mt-3 space-y-1.5">
            {data.state.trades.slice(0, 20).map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line/50 py-1.5 text-[12.5px]">
                <span className={`w-10 shrink-0 font-semibold ${t.side === "buy" ? "text-emerald-700" : "text-rose-700"}`}>
                  {t.side === "buy" ? "BUY" : "SELL"}
                </span>
                <span className="num font-medium text-ink">{num(t.shares, 0)} {t.symbol}</span>
                <span className="num text-ink-muted">@ {money2(t.price)}</span>
                {t.quoteLabel && <span className="text-[11px] text-ink-soft">{t.quoteLabel}</span>}
                {t.side === "sell" && (
                  <span className={`num ${t.realized >= 0 ? "text-brand-green" : "text-rose-700"}`}>
                    realized {usd(t.realized)}
                  </span>
                )}
                <span className="ml-auto text-[11px] text-ink-soft">{new Date(t.ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// On-brand, visually distinct palette; the sorted exposure assigns colors by
// rank so the largest sector is always the first hue.
const SECTOR_COLORS = ["#8a93a3", "#17794a", "#a15c07", "#be185d", "#8a93a3", "#1d4f91", "#b42318", "#4d7c0f"];
const OTHER_COLOR = "#8a93a3";
const colorForRank = (index: number) => SECTOR_COLORS[index] ?? OTHER_COLOR;

function SectorExposureCard({ exposure }: { exposure: SectorExposure[] }) {
  const top = exposure[0];
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Sector exposure</h2>
        <span className="text-[11.5px] text-ink-soft">
          {exposure.length === 1
            ? "Single sector — fully concentrated"
            : `${top.sector} largest at ${(top.weight * 100).toFixed(0)}% of the book`}
        </span>
      </div>

      {/* Segmented allocation bar — each slice is a sector's share of invested value. */}
      <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-ink/[0.04]" role="img" aria-label="Invested value by sector">
        {exposure.map((e, i) => (
          <div
            key={e.sector}
            style={{ width: `${e.weight * 100}%`, backgroundColor: colorForRank(i) }}
            title={`${e.sector} — ${(e.weight * 100).toFixed(1)}%`}
          />
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        {exposure.map((e, i) => (
          <div key={e.sector} className="flex items-center gap-2 text-[12px]">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colorForRank(i) }} />
            <span className="text-ink">{e.sector}</span>
            <span className="num text-ink-muted">{(e.weight * 100).toFixed(1)}%</span>
            <span className="num text-ink-soft">({usd(e.marketValue)})</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  if (points.length < 2) {
    return (
      <div className="grid h-[120px] place-items-center rounded-md border border-line bg-ink/[0.02] text-[12px] text-ink-soft">
        Your account-value line appears here after your first trade.
      </div>
    );
  }
  const w = 600;
  const h = 120;
  const min = points.reduce((a, b) => Math.min(a, b));
  const max = points.reduce((a, b) => Math.max(a, b));
  const range = max - min || 1;
  const coords = points.map((v, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 8) - 4;
    return [x, y] as const;
  });
  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)} ${c[1].toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  return (
    <div className={up ? "text-brand-green" : "text-rose-700"}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-[120px] w-full" role="img" aria-label="Account value over time">
        <path d={area} fill="currentColor" opacity={0.1} />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
