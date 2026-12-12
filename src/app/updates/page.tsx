import { Citation, EditionLinks } from "@/components/events/EditionLinks";
import WeeklyCloses from "@/components/events/WeeklyCloses";
import PageHeader from "@/components/layout/PageHeader";
import { CALENDAR, EDITION } from "@/data/updates/edition";

export const metadata = {
  title: "Market updates",
  description: "NVIDIA leadership filings, Anthropic’s listing and investor exposure, a calendar of AI and macro events, and closing prices for 40 US-listed securities.",
};

export default function UpdatesPage() {
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Company filings and market data · December 12, 2026" title="Market updates"
        subtitle="Two company decisions changed the AI trade in November. Follow their December disclosures, compare price moves and see which events still need confirmation." />
      <EditionLinks expanded />
      <WeeklyCloses />
      <section id="calendar" className="card scroll-mt-20 px-5 py-5 sm:px-6">
        <h2 className="text-[26px] font-semibold">What else moved the market?</h2>
        <p className="mt-1 text-[13px] text-ink-muted">Status at the December 12 cutoff. Dates after the cutoff show the announced schedule only.</p>
        <div className="mt-4 divide-y divide-line border-t border-line">
          {CALENDAR.map((event) => (
            <article key={event.label} className="grid gap-2 py-4 sm:grid-cols-[9rem_1fr] sm:gap-5">
              <div className="flex items-baseline gap-2 sm:block">
                <time dateTime={event.date} className="num block text-sm font-semibold">{event.date}</time>
                <span className={event.date > EDITION ? "text-xs text-brand-amber" : "text-xs text-ink-muted"}>
                  {event.date > EDITION ? "Scheduled" : "Released"}
                </span>
              </div>
              <div className="max-w-[80ch] space-y-1.5 text-sm leading-relaxed">
                <h3 className="text-base font-semibold">{event.label}</h3>
                <p>{event.fact}</p>
                <p className="text-ink-muted"><strong>Research note. </strong>{event.read}</p>
                <Citation href={event.source}>{event.publisher}</Citation>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
