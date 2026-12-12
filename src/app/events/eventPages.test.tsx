import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AI_DATACENTER_CASE } from "@/data/events/cases/aiDatacenter";
import { BINANCE_CASE } from "@/data/events/cases/binance";
import { caseAsOf, eventReactionSummary, FORECASTS } from "@/lib/events/view";
import Evidence from "./[slug]/evidence/page";
import Scenarios from "./[slug]/scenarios/page";
import EventRadar from "./page";

describe("dated event research", () => {
  it("shows the cutoff used for evidence verification", async () => {
    const c = AI_DATACENTER_CASE;
    const { container } = render(await Evidence({ params: Promise.resolve({ slug: c.slug }) }));
    expect(container.querySelector("time")).toHaveAttribute("datetime", caseAsOf(c));
    expect(container).not.toHaveTextContent(/as of today/i);
  });

  it("uses the actual benchmark-adjusted test count on the radar", () => {
    const { container } = render(<EventRadar />);
    const { run } = eventReactionSummary(AI_DATACENTER_CASE.primaryEventId);
    expect(container).toHaveTextContent(`No stock moved beyond its own benchmark (${run} measured)`);
    expect(container).not.toHaveTextContent(/as of today/i);
  });

  it("keeps the latest row per asset and horizon across mixed calendars and model versions", async () => {
    const c = BINANCE_CASE;
    const { container } = render(await Scenarios({ params: Promise.resolve({ slug: c.slug }) }));
    const table = within(container).getByRole("table", { name: "Latest forecast ranges by instrument and horizon" });
    const records = FORECASTS.filter((f) => c.events.some((e) => e.id === f.eventId));
    const pairs = new Set(records.map((r) => `${r.instrument}:${r.horizon}`));
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(pairs.size);
    for (const pair of pairs) {
      const latest = records.filter((r) => `${r.instrument}:${r.horizon}` === pair).sort((a, b) => b.informationCutoff.localeCompare(a.informationCutoff))[0];
      const row = rows.find((r) => r.id === latest.id);
      expect(row, latest.id).toBeDefined();
      expect(row).toHaveTextContent(latest.instrument);
      expect(row).toHaveTextContent(latest.informationCutoff);
      expect(row).toHaveTextContent(latest.modelVersion);
      expect(row).toHaveTextContent(latest.origin);
    }
  });
});
