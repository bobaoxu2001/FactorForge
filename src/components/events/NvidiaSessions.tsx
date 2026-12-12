import { Panel } from "@/components/intel/ui";
import { pct, tone } from "./EventUI";

// Fixed comparison for the December research edition. Regular-session USD
// Close (not Adj. Close) from the two linked daily histories, read Dec 12.
const closes = {
  "2026-11-11": { nvda: 173.73, qqq: 690.38 },
  "2026-11-12": { nvda: 166.19, qqq: 688.17 },
  "2026-11-20": { nvda: 125.53, qqq: 608.45 },
  "2026-11-23": { nvda: 165.05, qqq: 651.03 },
  "2026-12-09": { nvda: 132.82, qqq: 653.69 },
  "2026-12-10": { nvda: 125.57, qqq: 632.60 },
  "2026-12-11": { nvda: 127.53, qqq: 640.57 },
} as const;

const sessions = [
  {
    start: "2026-11-11", end: "2026-11-12", label: "Resignation announced",
    filing: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000082/nvda-20261111.htm",
  },
  {
    start: "2026-11-20", end: "2026-11-23", label: "Reinstatement announced",
    filing: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nvda-20261122.htm",
  },
  {
    start: "2026-12-09", end: "2026-12-10", label: "First session after the 10-Q",
    filing: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm",
  },
  { start: "2026-12-10", end: "2026-12-11", label: "Following session", filing: null },
] as const;

const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const linkStyle = "text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent";

function PriceMove({ start, end }: { start: number; end: number }) {
  const change = end / start - 1;
  return (
    <td className="num py-3 pl-1 text-right align-top">
      <span className={`font-semibold ${tone(change)}`}>{pct(change, 2)}</span>
      <span className="mt-0.5 block text-[11.5px] text-ink-muted">
        <span className="block sm:inline">${start.toFixed(2)}</span>{" "}
        <span className="whitespace-nowrap">→ ${end.toFixed(2)}</span>
      </span>
    </td>
  );
}

export default function NvidiaSessions() {
  return (
    <Panel
      title="NVIDIA and QQQ around the disclosures"
      eyebrow="2026 · US market closes · USD"
      source={
        <>
          Stock Analysis daily history for{" "}
          <a className={linkStyle} href="https://stockanalysis.com/stocks/nvda/history/">NVDA</a> and{" "}
          <a className={linkStyle} href="https://stockanalysis.com/etf/qqq/history/">QQQ</a>, checked Dec 12, 2026.
          Each change uses the second regular-session close divided by the first, minus one. Prices exclude dividend adjustments and after-hours trades.
        </>
      }
    >
      <table className="w-full table-fixed text-[13px]" aria-label="NVDA and QQQ close-to-close price changes in 2026">
        <thead className="border-b border-line text-[12px] text-ink-muted">
          <tr>
            <th scope="col" className="w-[40%] pb-2 text-left font-medium">US sessions</th>
            <th scope="col" className="pb-2 text-right font-medium">NVDA</th>
            <th scope="col" className="pb-2 text-right font-medium">QQQ</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map(({ start, end, label, filing }) => (
            <tr key={end} className="border-b border-line">
              <th scope="row" className="py-3 text-left align-top font-medium text-ink">
                <time dateTime={start}>{dateLabel.format(new Date(start))}</time> → <time dateTime={end}>{dateLabel.format(new Date(end))}</time>
                <span className="mt-0.5 block text-[11.5px] font-normal text-ink-muted">
                  {filing ? <a className={linkStyle} href={filing}>{label}</a> : label}
                </span>
              </th>
              <PriceMove start={closes[start].nvda} end={closes[end].nvda} />
              <PriceMove start={closes[start].qqq} end={closes[end].qqq} />
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">
        These price changes cannot establish what caused the moves.{" "}
        <a className={linkStyle} href="https://stockanalysis.com/etf/qqq/holdings/">QQQ holds NVIDIA</a>, so its return partly reflects NVIDIA’s share price. The Dec 9–10 window also includes the{" "}
        <a className={linkStyle} href="https://www.sec.gov/Archives/edgar/data/1730168/000173016826000089/avgo-11012026x8kxex99.htm">Broadcom earnings</a> release.
      </p>
    </Panel>
  );
}
