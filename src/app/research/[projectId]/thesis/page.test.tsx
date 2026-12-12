import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ThesisPage from "./page";

async function review(since?: string | string[]) {
  const page = await ThesisPage({ params: Promise.resolve({ projectId: "freight" }), searchParams: Promise.resolve({ since }) });
  const parsed = new DOMParser().parseFromString(renderToStaticMarkup(page), "text/html");
  return { text: parsed.body.textContent, input: parsed.querySelector<HTMLInputElement>("input[name=since]")! };
}

// The published freight edition has SPY closes from 2021-11-01 through 2026-10-30.
describe("historical thesis review", () => {
  it.each([
    { since: "2026-00-30" }, { since: "2026-02-29" }, { since: "2026-04-31" },
    { since: "2026-10-30" }, { since: "2027-01-01" }, { since: "2020-11-01" },
    { since: ["2026-06-30", "2026-07-30"] }, { since: "invalid" },
  ])("identifies the default window as illustrative for $since", async ({ since }) => {
    const { text, input } = await review(since);
    expect(text).toContain("Choose one valid adoption date");
    expect(text).toContain("Illustrative review");
    expect(text).toContain("Since 2026-04-30");
    expect(input.value).toBe("");
  });

  it("labels an unset date, constrains the form and describes actual simulator fills", async () => {
    const { text, input } = await review();
    expect(text).toContain("Illustrative review");
    expect(text).not.toContain("Choose one valid adoption date");
    expect(input.min).toBe("2021-11-01");
    expect(input.max).toBe("2026-10-29");
    expect(input.required).toBe(true);
    expect(text).toContain("displayed close without fees or slippage");
  });

  it.each(["2024-02-29", "2026-10-29"])("uses the selected date %s when a later close exists", async (since) => {
    const { text, input } = await review(since);
    expect(input.value).toBe(since);
    expect(text).toContain(`Since ${since}`);
    expect(text).not.toContain("Illustrative review");
  });
});
