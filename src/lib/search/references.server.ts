import "server-only";
import { RESEARCH_CASES } from "@/data/events";
import { eventView } from "@/lib/events/view";
import { getResearchProject, listProjectIds } from "@/lib/intel/project";
import type { SearchItem } from "./index";

/** Project the public records that have addressable elements in the rendered case pages. */
export function researchReferences(): SearchItem[] {
  const events = RESEARCH_CASES.flatMap((c) => {
    const base = `/events/${c.slug}`;
    const item = (category: SearchItem["category"], title: string, description: string, href: string, keywords: string[] = []): SearchItem => ({
      category, title, description, href, keywords: [c.slug, ...keywords],
    });
    // Business impact currently renders the first company case in each edition.
    const company = c.companyCases?.[0];
    return [
      ...c.events.flatMap((event) => {
        const view = eventView(event.id);
        if (!view) return [];
        return [
          item("Event", event.id, event.title, `${base}#${event.id}`),
          ...view.claims.map((claim) => item("Claim", claim.id,
            `${claim.short ?? claim.statement} · ${claim.verification.toLowerCase()}`,
            `${base}/evidence#${claim.id}`, [claim.topic])),
        ];
      }),
      ...c.sources.map((source) => item("Source", source.id, `${source.publisher} · ${source.title}`,
        `${base}/evidence#${source.id}`)),
      ...(company?.figures.map((figure) => item("Figure", figure.id,
        `${company.company} · ${figure.label} · ${figure.period}`, `${base}/impact#fig-${figure.id}`, [`FIG:${figure.id}`])) ?? []),
      ...(company?.tests.map((test) => item("Research test", test.id, `${company.company} · ${test.label}`,
        `${base}/impact#${test.id}`)) ?? []),
      ...c.windows.map((window) => item("Market window", window.id, window.label, `${base}/market#${window.id}`,
        window.symbols.map((symbol) => `MKT:${window.id}:${symbol}`))),
      ...c.theses.map((thesis) => item("Thesis", thesis.id, thesis.title, `/theses#${thesis.id}`)),
    ];
  });

  // Only the published registry is indexed. Local annotations, user interviews and
  // full source excerpts must stay out of the public search endpoint.
  const evidence = listProjectIds().flatMap((projectId) => {
    const project = getResearchProject(projectId);
    if (!project) return [];
    return project.evidence.filter((entry) => entry.origin === "public-secondary").map((entry): SearchItem => ({
      category: "Evidence",
      title: entry.id,
      description: `${entry.subject} · ${entry.observationPeriod?.end ?? project.asOf} · ${entry.status}`,
      href: `/research/${projectId}/evidence?id=${encodeURIComponent(entry.id)}#evidence-record`,
      keywords: [projectId, entry.source.publisher, ...entry.kpiIds, ...entry.tickers],
    }));
  });
  return [...events, ...evidence];
}
