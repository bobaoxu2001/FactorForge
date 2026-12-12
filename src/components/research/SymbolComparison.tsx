import Link from "next/link";
import { UNIVERSE } from "@/data/watchlist";
import type { ResearchDataset } from "@/lib/research";
import { num, pct, pctPlain, signedText } from "@/lib/utils/format";
import DataSourceStatus from "./DataSourceStatus";

export default function SymbolComparison({ prices, runs, symbol }: {
  prices: ResearchDataset["pricesBySymbol"];
  runs: ResearchDataset["strategySummaries"];
  symbol: string;
}) {
  const company = UNIVERSE.find((row) => row.symbol === symbol);
  const rows = runs.filter((row) => row.symbol === symbol);
  const market = company && prices[symbol];
  return (
    <section aria-label="Compare strategies by ticker" className="card overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-4 p-5">
        <div>
          <h2 className="text-[21px] font-semibold leading-tight text-ink">
            {company ? `${symbol} · ${company.name}` : "Compare strategies on one ticker"}
          </h2>
          <p className="mt-1 text-[13px] text-ink-muted">Use the same price history for every rule. Open a strategy for trades and walk-forward results.</p>
        </div>
        <form action="/strategies" className="flex max-w-full flex-wrap gap-2 text-[13px]">
          <select name="symbol" aria-label="Comparison ticker" key={symbol} defaultValue={company?.symbol ?? ""} required
            className="h-10 min-w-0 max-w-full rounded-md border border-line bg-paper px-2">
            <option value="" disabled>Choose a ticker</option>
            {UNIVERSE.map((row) => <option key={row.symbol} value={row.symbol}>{row.symbol} · {row.name}</option>)}
          </select>
          <button className="h-10 rounded-md bg-accent px-4 font-medium text-paper hover:bg-ink">Compare</button>
        </form>
      </div>
      {symbol !== "all" && (
        market && rows.length ? (
          <>
            <div className="px-5 pb-4"><DataSourceStatus result={market} /></div>
            <div className="overflow-x-auto" role="region" tabIndex={0} aria-label={`${symbol} backtest results`}>
              <table className="num w-full min-w-[745px] text-right text-[13px]">
                <caption className="sr-only">{symbol} historical strategy comparison</caption>
                <thead className="border-y border-line bg-panel2 text-ink-muted">
                  <tr>
                    <th scope="col" className="sticky left-0 bg-panel2 px-5 py-3 text-left">Strategy</th>
                    {["Total return", "Annualized", "Max drawdown", "Sharpe", "Trades", "Win rate"].map((label) =>
                      <th key={label} scope="col" className="px-3 py-3 font-medium">{label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map(({ strategyId, strategyName, metrics: m }) => (
                    <tr key={strategyId}>
                      <th scope="row" className="sticky left-0 max-w-[165px] bg-paper px-5 py-3 text-left font-medium">
                        <Link href={`/strategies/${strategyId}?symbol=${symbol}`} prefetch={false} className="text-accent hover:underline">{strategyName}</Link>
                      </th>
                      <td className={`px-3 ${signedText(m.totalReturn)}`}>{pct(m.totalReturn)}</td>
                      <td className="px-3">{pct(m.annualizedReturn)}</td>
                      <td className="px-3">{pct(m.maxDrawdown)}</td>
                      <td className="px-3">{m.volatility > 0 ? num(m.sharpe) : "—"}</td>
                      <td className="px-3">{m.tradeCount}</td>
                      <td className="px-3">{m.tradeCount ? pctPlain(m.winRate) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
              {market.prices[0]?.date} to {market.prices.at(-1)?.date} · Simulated returns include modeled fees and slippage.
              Win rate counts closed trades. A dash indicates insufficient data.
            </p>
          </>
        ) : <p role="status" className="px-5 pb-4 text-sm text-amber-800">No backtest is available for that ticker. Choose a symbol in the list.</p>
      )}
    </section>
  );
}
