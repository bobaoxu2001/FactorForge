"use client";

import { useState } from "react";

// Anthropic 424B4, “The Offering”, pp. 20 and 23. Google overlaps the two sets.
const placements = [
  { holder: "Google", shares: 120_481_927 },
  { holder: "NVIDIA", shares: 120_481_927 },
  { holder: "AMD", shares: 30_120_481 },
  { holder: "Broadcom", shares: 12_048_192 },
  { holder: "Micron", shares: 12_048_192 },
  { holder: "Microsoft", shares: 12_048_192 },
  { holder: "TSMC Partners", shares: 6_024_096 },
];
const majorPositions = [
  { holder: "Amazon", shares: 1_936_452_353 },
  { holder: "Google", shares: 1_774_959_745 },
];
const moves = [-10, -5, -1, 1, 5, 10];
const count = new Intl.NumberFormat("en-US");
const sign = (n: number) => n < 0 ? "−" : "+";
const moveLabel = (n: number) => `${sign(n)}$${Math.abs(n)}`;

function dollars(amount: number, signed = false) {
  const value = Math.abs(amount);
  const billions = value >= 1_000_000_000;
  return `${signed ? sign(amount) : ""}$${(value / (billions ? 1_000_000_000 : 1_000_000)).toFixed(2)}${billions ? "B" : "M"}`;
}

const button = "min-h-11 rounded-md border border-line px-2 py-2 text-[12.5px] font-medium text-ink-muted hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white";

export default function AnthropicExposure() {
  const [major, setMajor] = useState(false);
  const [move, setMove] = useState(5);
  const rows = major ? majorPositions : placements;
  const shares = rows.reduce((sum, row) => sum + row.shares, 0);
  const tone = move < 0 ? "text-brand-red" : "text-brand-green";
  return (
    <section aria-label="Anthropic stake sensitivity" className="card min-w-0 space-y-4 p-4 sm:p-6">
      <header>
        <p className="lab-eyebrow">Hypothetical scenario · ANT</p>
        <h2 className="mt-1 text-[23px] leading-tight text-ink sm:text-[27px]">How much would the stakes change in value?</h2>
        <p className="mt-2 max-w-[80ch] text-[13px] leading-relaxed text-ink-muted">
          Multiply each Class N share count by a hypothetical move in listed Class A shares. This assumes one-for-one price changes and excludes taxes, hedges and liquidity discounts.
        </p>
      </header>

      <div>
        <div role="group" aria-label="Share counts to use" className="grid grid-cols-2 gap-2 sm:max-w-md">
          <button type="button" className={button} aria-pressed={!major} onClick={() => setMajor(false)}>Placement only</button>
          <button type="button" className={button} aria-pressed={major} onClick={() => setMajor(true)}>Pro forma stakes</button>
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">
          {major
            ? "Amazon and Google as projected at the IPO. Amazon’s remaining convertible notes are excluded. Holdings may have changed."
            : "Only the seven purchases in the November 20, 2026 private placement. Earlier holdings are excluded."}
          {" "}Google’s pro forma stake already includes its placement shares. Keep the two views separate.
        </p>
      </div>

      <div>
        <h3 className="section-label">Assumed ANT move per share</h3>
        <div role="group" aria-label="Assumed ANT move per share" className="mt-2 grid grid-cols-3 gap-1.5 sm:max-w-xl sm:grid-cols-6">
          {moves.map((n) => (
            <button key={n} type="button" aria-pressed={move === n} onClick={() => setMove(n)}
              aria-label={`ANT ${n < 0 ? "down" : "up"} $${Math.abs(n)}`} className={`${button} num`}>
              {moveLabel(n)}
            </button>
          ))}
        </div>
      </div>

      <div role="status" aria-atomic="true" className="stat-tile flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <div className="text-[13px] font-semibold text-ink">Gross change at {moveLabel(move)} per share</div>
          <div className="num mt-0.5 text-[12px] text-ink-muted">{count.format(shares)} Class N shares · {dollars(shares)} per $1</div>
        </div>
        <strong className={`num text-[26px] leading-tight ${tone}`}>{dollars(shares * move, true)}</strong>
      </div>

      <table className="num w-full table-fixed text-right text-[12px] sm:text-[13px]" aria-label={major ? "Pro forma Class N stakes" : "Class N placement tranches"}>
        <thead className="border-b border-line text-[11.5px] text-ink-muted">
          <tr>
            <th scope="col" className="w-[40%] pb-2 text-left font-medium">Holder · shares</th>
            <th scope="col" className="pb-2 font-medium">Per $1</th>
            <th scope="col" className="pb-2 font-medium">At {moveLabel(move)}</th>
          </tr>
        </thead>
        <tbody className="divide-soft">
          {rows.map((row) => (
            <tr className="table-row" key={row.holder}>
              <th scope="row" className="py-2 text-left font-medium text-ink">
                {row.holder}
                <span className="block text-[11px] font-normal text-ink-muted sm:text-[12px]">{count.format(row.shares)}</span>
              </th>
              <td className="text-ink-muted">{dollars(row.shares)}</td>
              <td className={`font-semibold ${tone}`}>{dollars(row.shares * move, true)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="space-y-2 border-t border-line pt-3 text-[12px] leading-relaxed text-ink-muted">
        <p>Class N generally carries no votes and converts to Class A on qualifying transfers. Resale restrictions apply. This estimates gross stake value changes only. It predicts neither reported earnings nor the holders’ share prices.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-accent underline underline-offset-2">
          <a href="https://www.sec.gov/Archives/edgar/data/2130357/000162828026074944/anthropicpbc-424b4.htm" target="_blank" rel="noreferrer">IPO prospectus · 424B4, pp. 20–23</a>
          <a href="https://www.sec.gov/Archives/edgar/data/2130357/000162828026075973/ant-20261119.htm" target="_blank" rel="noreferrer">Closing 8-K · Items 3.02 and 8.01</a>
        </div>
      </footer>
    </section>
  );
}
