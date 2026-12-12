import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { CLOSE_DATE, UPDATES } from "@/data/updates/edition";
import edition from "@/data/updates/weekly-closes.json";

export function closeFor(symbol: string) {
  const row = edition.rows.find((entry) => entry.symbol === symbol);
  if (!row || edition.dates.at(-1) !== CLOSE_DATE) throw new Error("Missing edition price for " + symbol);
  const close = row.closes.at(-1)!;
  return { close, change: close / row.closes.at(-2)! - 1, url: row.url };
}

export function Citation({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="inline-flex max-w-full items-center gap-1 text-[12px] font-medium text-accent underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
      href={href} target="_blank" rel="noopener noreferrer">
      {children}<ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
    </a>
  );
}

export function EditionLinks({ expanded = false }: { expanded?: boolean }) {
  return (
    <section aria-label="December company research" className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel2 px-5 py-3 text-[12px]">
        <span className="font-semibold text-ink-muted">12 Dec 2026 edition · Dec 11 close (USD) · 1 day</span>
        <Link href={expanded ? "#weekly-closes" : "/updates"} className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
          {expanded ? "Compare 40 tickers" : "Market updates"} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="grid divide-y divide-line md:grid-cols-2 md:divide-x md:divide-y-0">
        {UPDATES.map((story) => {
          const price = closeFor(story.ticker);
          return (
            <Link key={story.href} href={story.href} className="group min-w-0 px-5 py-4 hover:bg-accent-soft/50 focus-visible:-outline-offset-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12.5px]">
                <span className="font-bold tracking-wide text-accent">{story.label}</span>
                <span className="num">{story.ticker} ${price.close.toFixed(2)}{" "}
                  <span className={price.change >= 0 ? "text-brand-green" : "text-brand-red"}>{price.change > 0 ? "+" : ""}{(price.change * 100).toFixed(2)}%</span>
                </span>
              </div>
              <h2 className="mt-2 text-[22px] font-semibold leading-tight group-hover:text-accent sm:text-[25px]">{story.headline}</h2>
              {expanded && <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-muted">{story.summary}</p>}
              <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent group-hover:underline">
                {story.ticker === "NVDA" ? "Review the filings" : "Test investor exposure"} <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function UpdateHeader({ ticker }: { ticker: "NVDA" | "ANT" }) {
  const story = UPDATES.find((item) => item.ticker === ticker)!;
  const price = closeFor(ticker);
  return (
    <header className="border-b border-line pb-5">
      <div className="flex flex-wrap justify-between gap-3 text-[13px] text-ink-muted">
        <Link href="/updates" className="font-medium text-accent hover:underline">← Market updates</Link>
        <span>Research edition · December 12, 2026</span>
      </div>
      <p className="mt-6 font-medium text-accent">{story.label}</p>
      <h1 className="mt-2 max-w-[31ch] text-[34px] font-semibold leading-[1.08] md:text-[44px]">{story.headline}</h1>
      <p className="mt-3 max-w-[73ch] text-[15px] leading-relaxed text-ink-muted">{story.summary}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
        <strong className="num">{ticker} ${price.close.toFixed(2)} · Dec 11 close</strong>
        <Citation href={price.url}>Daily price history</Citation>
        <Link href="/updates#weekly-closes" className="text-accent hover:underline">Compare peers →</Link>
      </div>
    </header>
  );
}

export function CloseLink() {
  return <Link href="/updates#weekly-closes" className="block rounded-lg border border-line bg-paper px-4 py-3 text-[13px] text-ink-muted hover:border-accent">
    <span className="mr-2 font-semibold text-accent">Dec 11, 2026 · Compare 40 US closes →</span>
    The weekly table uses a separate price snapshot. Backtests retain their own history and cutoff dates.
  </Link>;
}
