import Link from "next/link";
import { Citation, UpdateHeader } from "@/components/events/EditionLinks";
import NvidiaSessions from "@/components/events/NvidiaSessions";
import { SOURCES } from "@/data/updates/edition";

export const metadata = {
  title: "NVIDIA leadership and financial controls",
  description: "Compare Jensen Huang’s resignation and reinstatement dates with their announcement dates, the December filings and four sessions of NVDA and QQQ prices.",
};

const timeline = [
  {
    effective: "Nov 11", released: "Nov 12", label: "The board accepts Huang’s resignation",
    body: "Jensen Huang left the president, CEO and board director roles. CFO Colette Kress became interim CEO while retaining her finance role. The board appointed Harvey C. Jones as chair.",
    source: SOURCES.resignation, filing: "8-K · Item 5.02",
  },
  {
    effective: "Nov 17", released: "Nov 17", label: "A separate earnings announcement",
    body: "NVIDIA reported $115.8 billion of revenue for fiscal Q3 2027, including $107.6 billion from Data Center. The quarter ended on October 25, before the leadership changes.",
    source: SOURCES.earnings, filing: "Fiscal Q3 results",
  },
  {
    effective: "Nov 22", released: "Nov 23", label: "Huang returns as president, CEO and director",
    body: "The board reinstated Huang effective November 22. Kress’s interim CEO assignment ended. She continued as CFO. Jones remained board chair.",
    source: SOURCES.reinstatement, filing: "8-K · Item 5.02",
  },
  {
    effective: "Dec 7", released: "Dec 9", label: "Compensation changes follow the return",
    body: "The board committee and Huang agreed to a $1 annual base salary and no cash incentive participation through fiscal 2028. The arrangement also excludes new equity awards in the fiscal 2028 annual compensation process.",
    source: SOURCES.compensation, filing: "8-K · Compensation",
  },
];

export default function NvidiaUpdate() {
  return (
    <div className="space-y-6">
      <UpdateHeader ticker="NVDA" />
      <section className="card grid gap-5 p-5 md:grid-cols-[1fr_1fr] md:p-6">
        <div>
          <p className="lab-eyebrow text-accent">December 9 · Form 10-Q</p>
          <h2 className="mt-2 text-[25px] font-semibold leading-tight">What NVIDIA disclosed</h2>
          <p className="mt-2 text-sm leading-relaxed">NVIDIA identified material weaknesses in internal controls over financial reporting. The company said those weaknesses had caused no misstatement in the reported quarter or previously issued financial statements.</p>
          <div className="mt-3"><Citation href={SOURCES.controls}>Read Item 4 · Controls and procedures</Citation></div>
        </div>
        <div className="rounded-md bg-panel2 px-4 py-4 text-sm leading-relaxed">
          <h3 className="font-semibold">What would change the assessment?</h3>
          <p className="mt-2">Leadership continuity is clearer. Reporting oversight remains open. Look for a completed investigation, documented remediation and evidence that the revised controls operated effectively.</p>
          <p className="mt-2 text-ink-muted">Track order timing and Data Center revenue separately. A governance disclosure alone cannot establish a change in demand.</p>
        </div>
      </section>
      <section id="timeline" className="card scroll-mt-20 px-5 py-5 sm:px-6">
        <h2 className="text-[25px] font-semibold">When the board acted and when investors learned</h2>
        <p className="mt-1 text-[13px] text-ink-muted">Dates are in 2026. The second date records the public release or filing used for this comparison.</p>
        <ol className="mt-4 divide-y divide-line border-t border-line">
          {timeline.map((entry) => (
            <li key={entry.label} className="grid gap-3 py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
              <div className="num flex flex-wrap items-baseline gap-x-4 text-[13px] sm:block">
                <div className="font-semibold">{entry.effective} · Action</div>
                <div className="mt-1 text-ink-muted">{entry.released} · Public</div>
              </div>
              <div className="max-w-[78ch]">
                <h3 className="font-semibold">{entry.label}</h3>
                <p className="my-2 text-[14px] leading-relaxed text-ink-muted">{entry.body}</p>
                <Citation href={entry.source}>{entry.filing}</Citation>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <NvidiaSessions />
      <nav aria-label="Related research" className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-accent">
        <Link href="/updates/anthropic" className="hover:underline">NVIDIA’s Anthropic exposure →</Link>
        <Link href="/updates#calendar" className="hover:underline">Other December events →</Link>
        <Link href="/strategies?symbol=NVDA" className="hover:underline">NVDA historical backtests →</Link>
      </nav>
    </div>
  );
}
