import type { SNAPSHOT } from "@/lib/events/view";

export default function DelayedCloseNotice({ runLog }: { runLog: typeof SNAPSHOT.runLog }) {
  const groups = new Map<string, string[]>();
  for (const entry of runLog) {
    if (entry.step !== "prices" || !entry.publicationDelayed) continue;
    const date = entry.last ?? "";
    const symbols = groups.get(date) ?? [];
    symbols.push(entry.symbol);
    groups.set(date, symbols);
  }
  if (!groups.size) return null;

  return (
    <div role="note" aria-label="Delayed closing prices" className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900">
      <p><strong>Delayed closing prices.</strong> The provider had not published the latest daily closes when this snapshot was taken. No estimated prices were inserted.</p>
      <ul className="mt-1">
        {[...groups.keys()].sort().map((date) => (
          <li key={date}>
            {date ? <>Last close <time className="num" dateTime={date}>{date}</time></> : "Last close unavailable"}
            {" · "}{groups.get(date)!.sort().join(", ")}
          </li>
        ))}
      </ul>
    </div>
  );
}
