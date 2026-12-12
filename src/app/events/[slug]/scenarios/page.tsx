import Link from "next/link";
import { notFound } from "next/navigation";
import { caseMetadata } from "@/lib/events/caseMetadata";
import { OriginChip, pct } from "@/components/events/EventUI";
import { Note, Panel } from "@/components/intel/ui";
import { caseBySlug, instrument } from "@/data/events";
import type { ForecastRecord } from "@/lib/events/forecast";
import { evaluation, FORECASTS } from "@/lib/events/view";

export const generateMetadata = ({ params }: { params: Promise<{ slug: string }> }) => caseMetadata(params, "Scenarios");

const CASE_STYLE = { base: "border-ink/25", bull: "border-emerald-700/40", bear: "border-rose-700/40" } as const;

export default async function EventScenariosPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = caseBySlug(slug);
  if (!c) notFound();
  // Weekend crypto closes and partial rolling plans must not hide other forecasts.
  const eventIds = new Set(c.events.map((e) => e.id));
  const latest = new Map<string, ForecastRecord>();
  for (const f of FORECASTS) {
    if (!f.eventId || !eventIds.has(f.eventId)) continue;
    const key = `${f.instrument}:${f.horizon}`;
    const previous = latest.get(key);
    if (!previous || f.informationCutoff > previous.informationCutoff) latest.set(key, f);
  }
  const rows = [...latest.values()].sort((a, b) => a.instrument.localeCompare(b.instrument) || a.horizon - b.horizon);

  return (
    <div className="space-y-5">
      <Note>
        Scenarios are written cases, not predictions: no probabilities are attached, because no model here is calibrated for what happens after events like these. What can be measured is shown below them: how wide the range of outcomes has been for each instrument, and how honest that range has proved out of sample.
      </Note>

      <section className="grid gap-4 xl:grid-cols-3">
        {c.scenarios.map((s) => (
          <article key={s.case} className={`card border-t-[3px] p-5 ${CASE_STYLE[s.case]}`}>
            <div className="text-[12.5px] font-medium capitalize text-ink-soft">{s.case} case</div>
            <h2 className="mt-0.5 text-[19px] font-semibold leading-snug text-ink">{s.title}</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{s.narrative}</p>
            <dl className="mt-3 space-y-2.5 text-[12.5px] leading-relaxed">
              <div><dt className="font-semibold text-ink">Assumes</dt><dd className="text-ink-muted">{s.assumptions.join(" ")}</dd></div>
              <div>
                <dt className="font-semibold text-ink">Catalysts</dt>
                <dd>
                  <ul className="text-ink-muted">
                    {s.catalysts.map((k) => (
                      <li key={k.what}><span className="text-ink">{k.when}:</span> {k.what}</li>
                    ))}
                  </ul>
                </dd>
              </div>
              <div><dt className="font-semibold text-ink">Risks</dt><dd className="text-ink-muted">{s.risks.join(" ")}</dd></div>
              <div><dt className="font-semibold text-rose-800">Invalidated by</dt><dd className="text-ink-muted">{s.invalidation.join(" ")}</dd></div>
              <div><dt className="font-semibold text-ink">Watch</dt><dd className="text-ink-muted">{s.indicators.join(" · ")}</dd></div>
            </dl>
          </article>
        ))}
      </section>

      <Panel
        title="Measured ranges"
        eyebrow="Latest record per instrument and horizon"
        source="Forecast ledger. Each row shows its information cutoff, origin and model version. Past coverage comes from the walk-forward test on the price snapshot."
        actions={<Link href="/forecasts" className="text-[12.5px] text-accent hover:underline">Full scorecard →</Link>}
      >
        <div className="-mx-5 overflow-x-auto md:-mx-6">
          <table className="w-full min-w-[1080px] text-[12.5px]" aria-label="Latest forecast ranges by instrument and horizon">
            <thead className="border-b border-line text-[11.5px] text-ink-soft">
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-panel px-5 py-2 text-left font-medium md:pl-6">Instrument</th>
                <th scope="col" className="px-2 py-2 text-left font-medium">Cutoff</th>
                <th scope="col" className="px-2 py-2 text-left font-medium">Horizon</th>
                <th scope="col" className="px-2 py-2 text-left font-medium">Direction</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">80% range</th>
                <th scope="col" className="px-2 py-2 text-right font-medium" title="Relative wealth return: (1 + return) / (1 + benchmark return) − 1. Not the arithmetic difference.">Relative to benchmark (80%)</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Base rate up</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Past coverage</th>
                <th scope="col" className="px-2 py-2 text-left font-medium md:pr-6">Origin · model</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => {
                const { instrument: sym, horizon: h, prediction: p } = f;
                const ev = evaluation(sym, h);
                return (
                  <tr key={f.id} id={f.id} className="scroll-mt-28 border-b border-line last:border-0">
                    <th scope="row" className="sticky left-0 z-10 bg-panel px-5 py-1.5 text-left font-medium text-ink md:pl-6">
                      {sym}<span className="hidden max-w-[150px] text-[11.5px] font-normal text-ink-soft md:block">{instrument(sym)?.name}</span>
                    </th>
                    <td className="num whitespace-nowrap px-2 py-1.5 text-ink-muted">{f.informationCutoff}</td>
                    <td className="num px-2 py-1.5 text-ink-muted">{h} {f.calendar === "crypto-utc" ? "day" : "session"}{h === 1 ? "" : "s"}</td>
                    <td className="px-2 py-1.5 text-ink-muted" title={p.directionReason}>{p.direction === "ABSTAIN" ? "abstain" : p.direction.toLowerCase()}</td>
                    <td className="num px-2 py-1.5 text-right text-ink">{p.interval ? `${pct(p.interval[0])} to ${pct(p.interval[1])}` : p.reason}</td>
                    <td className="num px-2 py-1.5 text-right text-ink-muted">{p.relInterval ? `${pct(p.relInterval[0])} to ${pct(p.relInterval[1])}` : "—"}</td>
                    <td className="num px-2 py-1.5 text-right text-ink-muted">{p.pUp === null ? "—" : `${(p.pUp * 100).toFixed(0)}%`}</td>
                    <td className="num px-2 py-1.5 text-right text-ink-muted" title={ev ? `${ev.n} forecasts, ${ev.effectiveN} effectively independent` : undefined}>{ev?.coverage == null ? "—" : `${(ev.coverage * 100).toFixed(0)}% of ${ev.n}`}</td>
                    <td className="px-2 py-1.5 md:pr-6"><OriginChip origin={f.origin} /><span className="num block text-[11px] text-ink-soft">{f.modelVersion}</span></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={9} className="px-5 py-3 text-ink-muted">No forecasts recorded for this case.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12.5px] text-ink-muted">
          &ldquo;Abstain&rdquo; means the model issued no direction. The base rate measures how often the instrument rose over that horizon using up to 500 prior returns, shrunk toward 50%. Backfilled rows reconstruct historical examples.
        </p>
      </Panel>
    </div>
  );
}
