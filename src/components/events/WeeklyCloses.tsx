"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, ChevronDown, Search } from "lucide-react";
import { Fragment, useState } from "react";
import { constituentOf } from "@/data/watchlist";
import edition from "@/data/updates/weekly-closes.json";

const additionalNames: Record<string, string> = {
  ANT: "Anthropic", AVGO: "Broadcom", ORCL: "Oracle", AMD: "Advanced Micro Devices",
  MU: "Micron Technology", TSM: "Taiwan Semiconductor Manufacturing (TSMC)",
  SMH: "VanEck Semiconductor ETF", CEG: "Constellation Energy", VST: "Vistra", CRWV: "CoreWeave",
};
const featured = ["NVDA", "ANT", "QQQ", "AMZN", "GOOGL", "MSFT", "AVGO", "ORCL"];
// Editorial comparison group. QQQ is a broad benchmark in the full table.
const aiLinked = new Set([
  "ANT", "AMZN", "GOOGL", "MSFT", "ORCL", "META", "CRWV", "NVDA", "AVGO",
  "AMD", "MU", "TSM", "SMH", "ETN", "VRT", "CEG", "VST",
]);
const dates = edition.dates;
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => shortDate.format(new Date(date));
const closeDate = dates[dates.length - 1];
const dollars = (value: number) => `$${value.toFixed(2)}`;
const change = (value: number) => `${value > 0 ? "+" : ""}${(100 * value).toFixed(2)}%`;
const tone = (value: number) => value > 0 ? "text-brand-green" : value < 0 ? "text-brand-red" : "text-ink-muted";

const rows = edition.rows.map((row) => {
  const { symbol, closes } = row;
  const close = closes[closes.length - 1];
  const name = constituentOf(symbol)?.name ?? additionalNames[symbol];
  const rank = featured.indexOf(symbol);
  return {
    ...row, name, close,
    day: close / closes[closes.length - 2] - 1,
    week: close / closes[0] - 1,
    rank: rank < 0 ? featured.length : rank,
    search: `${symbol} ${name} ${symbol === "GOOGL" ? "Google" : ""}`.toLowerCase(),
  };
});
type SortKey = "symbol" | "close" | "day" | "week";
type Sort = { key: SortKey; ascending: boolean };

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const y = (value: number) => range ? 29 - (value - min) * 24 / range : 17;
  const points = values.map((v, i) => `${4 + i * 92 / (values.length - 1)},${y(v)}`).join(" ");
  return (
    <svg aria-hidden="true" className="h-8 w-full max-w-[116px]" viewBox="0 0 100 34" preserveAspectRatio="none" fill="none">
      <path d={`M4 ${y(values[0])}H96`} stroke="currentColor" opacity=".32" strokeDasharray="3 3" />
      <polyline points={points} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx="96" cy={y(values[values.length - 1])} r="3.2" fill="currentColor" />
    </svg>
  );
}

export default function WeeklyCloses() {
  const [query, setQuery] = useState("");
  const [aiOnly, setAiOnly] = useState(false);
  const [sort, setSort] = useState<Sort | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const term = query.trim().replace(/^\$/, "").toLowerCase();
  const matches = rows.filter((row) => (!aiOnly || aiLinked.has(row.symbol)) && row.search.includes(term));
  matches.sort((a, b) => {
    if (sort) {
      const delta = sort.key === "symbol" ? a.symbol.localeCompare(b.symbol) : a[sort.key] - b[sort.key];
      if (delta) return sort.ascending ? delta : -delta;
    }
    if (term) {
      const exact = Number(b.symbol.toLowerCase() === term) - Number(a.symbol.toLowerCase() === term);
      if (exact) return exact;
    }
    return a.rank - b.rank || a.symbol.localeCompare(b.symbol);
  });
  const visible = showAll ? matches : matches.slice(0, featured.length);

  function column(key: SortKey, label: string, description: string, width: string) {
    const current = sort?.key === key;
    const Icon = current ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th scope="col" aria-label={description} className={width} aria-sort={current ? (sort.ascending ? "ascending" : "descending") : undefined}>
        <button type="button" aria-label={`Sort by ${description}`}
          className={`flex min-h-11 w-full items-center gap-0.5 font-medium hover:text-accent sm:gap-1 ${key === "symbol" ? "" : "justify-end"} ${current ? "text-accent" : ""}`}
          onClick={() => setSort({ key, ascending: current ? !sort.ascending : key === "symbol" })}>
          {label}<Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
        </button>
      </th>
    );
  }

  return (
    <section id="weekly-closes" aria-labelledby="weekly-closes-title" className="card min-w-0 scroll-mt-20 p-3 sm:p-6">
      <header>
        <p className="lab-eyebrow">Fixed edition · {dateLabel(dates[0])} – {dateLabel(closeDate)}, {closeDate.slice(0, 4)} · USD</p>
        <h2 id="weekly-closes-title" className="mt-1 text-[23px] leading-tight sm:text-[27px]">Weekly market closes</h2>
        <p className="mt-2 max-w-[80ch] text-[13px] leading-relaxed text-ink-muted">
          Compare the {dateLabel(closeDate)} close with {dateLabel(dates[4])} (1D) and {dateLabel(dates[0])} (5D).
          These unadjusted price changes exclude dividends and other distributions.
        </p>
      </header>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-md bg-panel2 p-1" role="group" aria-label="Symbol coverage">
          {[false, true].map((ai) => (
            <button key={String(ai)} type="button" aria-pressed={aiOnly === ai}
              onClick={() => { setAiOnly(ai); setDetail(null); setShowAll(false); }}
              className="min-h-9 rounded border border-transparent px-3 text-[12.5px] font-medium text-ink-muted hover:text-accent aria-pressed:border-line aria-pressed:bg-paper aria-pressed:text-accent aria-pressed:shadow-card">
              {ai ? `AI-linked · ${aiLinked.size}` : `All · ${rows.length}`}
            </button>
          ))}
        </div>
        <label className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md border border-line px-3 focus-within:border-accent sm:w-64">
          <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-soft" />
          <input type="search" value={query} aria-label="Search ticker or name" placeholder="Ticker or name"
            onChange={(event) => { setQuery(event.target.value); setShowAll(false); setDetail(null); }}
            className="w-full min-w-0 bg-transparent text-[16px] outline-none sm:text-[13px]" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12px] leading-relaxed text-ink-muted">
        <span role="status" className="num">Showing {visible.length} of {matches.length} symbols</span>
        {(term || aiOnly || sort) && (
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => {
            setQuery(""); setAiOnly(false); setSort(null); setShowAll(false); setDetail(null);
          }}>Reset view</button>
        )}
      </div>
      {aiOnly && <p className="mt-1 text-[12px] text-ink-muted">Selected AI platforms, chips, data center equipment and power companies, plus the SMH semiconductor ETF.</p>}
      <div className="mt-2 overflow-x-auto">
        <table className="num w-full min-w-[298px] table-fixed text-right text-[11.5px] sm:text-[13px]" aria-label="Weekly closing prices in USD">
          <thead className="border-y border-line text-[11.5px] text-ink-muted sm:text-[12.5px]">
            <tr>
              {column("symbol", "Ticker", "ticker", "w-[25%] sm:w-[33%]")}
              <th scope="col" className="w-[17%] text-center font-medium sm:w-[21%]">Trend</th>
              {column("close", dateLabel(closeDate), "closing price", "w-[22%] sm:w-[18%]")}
              {column("day", "1D", "one-session change", "w-[18%] sm:w-[14%]")}
              {column("week", "5D", "five-session change", "w-[18%] sm:w-[14%]")}
            </tr>
          </thead>
          <tbody className="divide-soft">
            {visible.map((row) => (
              <Fragment key={row.symbol}>
                <tr className="table-row">
                  <th scope="row" className="text-left">
                    <a href={row.url} target="_blank" rel="noreferrer" aria-label={`${row.symbol} · ${row.name} price history on Stock Analysis`}
                      className="block py-2 pr-1 font-semibold text-accent hover:underline focus-visible:-outline-offset-2">
                      {row.symbol}<ArrowUpRight aria-hidden="true" className="ml-0.5 inline h-3 w-3" />
                      <span className="block truncate text-[11px] font-normal text-ink-muted sm:text-[12px]">{row.name}</span>
                    </a>
                  </th>
                  <td>
                    <button type="button" className={`flex min-h-11 w-full items-center justify-center rounded hover:bg-accent-soft ${tone(row.week)}`}
                      aria-expanded={detail === row.symbol} aria-label={`${row.symbol} daily closes`}
                      onClick={() => setDetail(detail === row.symbol ? null : row.symbol)}>
                      <Sparkline values={row.closes} />
                    </button>
                  </td>
                  <td className="font-medium">{dollars(row.close)}</td>
                  <td className={tone(row.day)}>{change(row.day)}</td>
                  <td className={`font-semibold ${tone(row.week)}`}>{change(row.week)}</td>
                </tr>
                {detail === row.symbol && (
                  <tr className="bg-panel2">
                    <td colSpan={5} className="p-3 text-left">
                      <p className="mb-2 font-medium">{row.name} · USD</p>
                      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {dates.map((date, i) => (
                          <div key={date}>
                            <dt className="text-ink-muted"><time dateTime={date}>{dateLabel(date)}</time></dt>
                            <dd className="mt-0.5 font-semibold">{dollars(row.closes[i])}</dd>
                          </div>
                        ))}
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && <p className="py-5 text-center text-[13px] text-ink-muted">No matching symbols. Try another name or reset the view.</p>}
      {matches.length > featured.length && (
        <button type="button" className="flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-line text-[13px] font-medium text-accent hover:bg-panel2"
          aria-expanded={showAll} onClick={() => { setShowAll(!showAll); setDetail(null); }}>
          {showAll ? "Show fewer" : `Show all ${matches.length} symbols`}
          <ChevronDown aria-hidden="true" className={`h-4 w-4 ${showAll ? "rotate-180" : ""}`} />
        </button>
      )}
      <footer className="space-y-1 border-t border-line pt-3 text-[12px] leading-relaxed text-ink-muted">
        <p>Select a trend to inspect six closing prices. Each line uses its own scale. Tickers link to Stock Analysis.</p>
        <p>This static edition is separate from the older strategy data and paper ledger. It does not update either.</p>
      </footer>
    </section>
  );
}
