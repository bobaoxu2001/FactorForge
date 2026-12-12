import Link from "next/link";
import AnthropicExposure from "@/components/events/AnthropicExposure";
import { Citation, closeFor, UpdateHeader } from "@/components/events/EditionLinks";
import { OFFER_PRICE, SOURCES } from "@/data/updates/edition";

export const metadata = {
  title: "Anthropic IPO and investor exposure",
  description: "Trace the ANT offering, Class N placement and cloud infrastructure commitments. Compare the price with the IPO and test hypothetical exposure by investor.",
};

const contracts = [
  ["Google", "About $121.3B minimum", "Apr 2026 – Jul 2033", "A separate TPU arrangement has no fixed dollar commitment."],
  ["Amazon", "$110.0B minimum", "May 2026 – Apr 2036", "A shortfall can trigger a true-up, subject to adjustments and exceptions."],
  ["Microsoft", "$47.2B to $49.2B", "Nov 2026 – Jun 2033", "The amended agreement includes exceptions for certain undelivered tranches."],
];

const percent = (end: number, start: number) => ((end / start - 1) * 100).toFixed(2) + "%";
const firstClose = 97.17;

export default function AnthropicUpdate() {
  const latest = closeFor("ANT");
  return (
    <div className="space-y-6">
      <section>
        <UpdateHeader ticker="ANT" />
        <dl className="grid gap-3 pt-5 sm:grid-cols-3">
          {[
            ["IPO price", "$" + OFFER_PRICE.toFixed(2), "Class A · Nasdaq Global Select"],
            ["First close · Nov 19", "$" + firstClose.toFixed(2), percent(firstClose, OFFER_PRICE) + " above issue price"],
            ["Dec 11 vs. issue", "+" + percent(latest.close, OFFER_PRICE), "+" + percent(latest.close, firstClose) + " from the first close"],
          ].map(([label, value, note]) => (
            <div key={label} className="card p-4">
              <dt className="text-[13px] text-ink-muted">{label}</dt>
              <dd className="num my-1 text-2xl font-semibold">{value}</dd>
              <dd className="text-xs leading-relaxed text-ink-muted">{note}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="card p-5 sm:p-6">
        <h2 className="text-[26px] font-semibold">Who received the proceeds?</h2>
        <div className="mt-3 grid gap-5 text-[14px] leading-relaxed md:grid-cols-2">
          <div>
            <h3 className="font-semibold">Nov 19–20 · Public offering</h3>
            <p className="my-2">ANT began trading on November 19. At closing on November 20, the 1.127 billion Class A shares sold raised about $93.5B gross. Anthropic received about $91.6B before expenses. Selling shareholders received the balance.</p>
            <Citation href={SOURCES.ipo}>Anthropic · Closing announcement</Citation>
          </div>
          <div>
            <h3 className="font-semibold">Nov 20 · Separate private placement</h3>
            <p className="my-2">Seven strategic investors bought 313,253,007 Class N shares at $83, an additional $26B. Combining this amount with the issuer’s gross public proceeds gives about $117.6B before expenses.</p>
            <Citation href={SOURCES.prospectus}>Final prospectus · The offering</Citation>
          </div>
        </div>
        <div className="mt-5 border-t border-line pt-4 text-[14px] leading-relaxed">
          <strong>Dec 3 · Index announcement. </strong>
          Nasdaq scheduled ANT for Nasdaq-100 inclusion before the December 21 open. At this edition’s cutoff, the effective date was still ahead.{" "}
          <Citation href={SOURCES.index}>Nasdaq notice</Citation>
        </div>
      </section>
      <AnthropicExposure />
      <section id="cloud" className="card scroll-mt-20 p-5 sm:p-6">
        <p className="lab-eyebrow">Operating exposure</p>
        <h2 className="mt-1 text-[26px] font-semibold leading-tight">Which cloud contracts could drive revenue?</h2>
        <p className="mt-2 max-w-[82ch] text-sm leading-relaxed text-ink-muted">These commitments cover multiple years and have different start dates. They predate the IPO. Providers recognize revenue over time, and the economics depend on delivery, pricing, costs and contract exceptions.</p>
        <div className="my-5 grid gap-3 lg:grid-cols-3">
          {contracts.map(([company, spend, term, note]) => (
            <article key={company} className="rounded-md bg-panel2 p-4 text-[13px] leading-relaxed">
              <h3 className="font-semibold text-accent">{company}</h3>
              <p className="num mt-1 text-lg font-semibold">{spend}</p>
              <p className="num text-ink-muted">{term}</p>
              <p className="mt-3">{note}</p>
            </article>
          ))}
        </div>
        <Citation href={SOURCES.prospectus}>Anthropic 424B4 · Infrastructure service arrangements, pp. 179–180</Citation>
        <p className="mt-4 max-w-[82ch] text-sm leading-relaxed"><strong>What to watch. </strong>Compare revenue growth and cash usage with contracted capacity. A rise in ANT can lift the implied value of equity interests even while the cost of serving models pressures operating margins.</p>
      </section>
      <nav aria-label="Related research" className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-accent">
        <Link href="/updates/nvidia" className="hover:underline">NVIDIA leadership filings →</Link>
        <Link href="/updates#calendar" className="hover:underline">December calendar →</Link>
      </nav>
    </div>
  );
}
