import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EMPTY_WORKSPACE, WORKSPACE_STORAGE_KEY, type ScenarioProbability } from "@/lib/intel/workspace";
import type { ScenarioResult } from "@/lib/intel/types";
import ScenarioPanel from "./ScenarioPanel";

const cases: ScenarioResult[] = (["bull", "base", "bear"] as const).map((name, index) => ({
  case: name, label: name, rationale: "Research assumptions", revenueGrowth: 0.07,
  operatingMargin: 0.12, evToEbitda: 8, revenue: 100, ebitda: 20,
  enterpriseValue: 160, equityValue: 120, perShare: 12, impliedReturn: [0.25, 0.05, -0.15][index],
}));
const original: ScenarioProbability = {
  ticker: "KNX", probabilities: { bull: 0.3333, base: 0.3333, bear: 0.3334 },
  justification: "Shipper checks support a balanced distribution.", updatedAt: "2026-11-12T12:00:00Z",
};
const fromStorage = (): ScenarioProbability => JSON.parse(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).scenarioProbabilities.KNX;
const seed = (record: ScenarioProbability) => localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({
  ...EMPTY_WORKSPACE, scenarioProbabilities: { KNX: record },
}));
const panel = (ticker = "KNX") => <ScenarioPanel ticker={ticker} scenarios={cases} price={10} />;
const input = (name: string) => screen.getByRole("textbox", { name: name + " probability" });
const reason = () => screen.getByRole("textbox", { name: /Why these probabilities/ });
const save = () => screen.getByRole("button", { name: "Save to workspace" });

afterEach(() => { cleanup(); localStorage.clear(); });

describe("company scenario workspace", () => {
  it("round-trips fractional percentages and preserves untouched imported precision", () => {
    seed({ ...original, probabilities: { ...original.probabilities, bear: 0.33340000000000003 } });
    const view = render(panel());
    expect(input("bull")).toHaveValue("33.33");
    fireEvent.change(input("bull"), { target: { value: "33.325" } });
    fireEvent.click(save());
    expect(fromStorage().probabilities.bull).toBe(33.325 / 100);
    expect(fromStorage().probabilities.bear).toBe(0.33340000000000003);
    view.unmount();
    render(panel());
    expect(input("bull")).toHaveValue("33.325");
  });

  it("clears company-specific inputs and save feedback when switching tickers", () => {
    seed(original);
    const view = render(panel());
    fireEvent.change(reason(), { target: { value: "Additional evidence from this week's interviews." } });
    fireEvent.click(save());
    view.rerender(panel("JBHT"));
    expect(input("bull")).toHaveValue("");
    expect(reason()).toHaveValue("");
    expect(save()).toBeDisabled();
    expect(screen.queryByText(/updated in your workspace|Saved to your workspace/i)).toBeNull();
  });

  it("keeps a draft across storage updates and merges only edited fields with the latest saved record", () => {
    seed(original);
    render(panel());
    fireEvent.change(input("bull"), { target: { value: "37.5" } });
    const otherTab = { ...original, probabilities: { ...original.probabilities, base: 0.4 } };
    seed(otherTab);
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: WORKSPACE_STORAGE_KEY })));
    expect(input("bull")).toHaveValue("37.5");
    expect(input("base")).toHaveValue("40");
    // A second tab write can precede delivery of its storage event.
    const lateReason = "A later demand check changed these assumptions.";
    seed({ ...otherTab, justification: lateReason });
    fireEvent.click(save());
    expect(fromStorage()).toMatchObject({
      probabilities: { bull: 0.375, base: 0.4, bear: original.probabilities.bear }, justification: lateReason,
    });
  });

  it("rejects invalid pasted percentages and retains the analyst's input", () => {
    seed(original);
    render(panel());
    for (const value of ["-5", "1,5", "1..5", "100.4"]) {
      fireEvent.change(input("bull"), { target: { value } });
      expect(input("bull")).toHaveValue(value);
      expect(input("bull")).toHaveAttribute("aria-invalid", "true");
      expect(save()).toBeDisabled();
      expect(screen.queryByText(/Probability-weighted return:/)).toBeNull();
    }
    expect(fromStorage()).toEqual(original);
  });

  it("discards local edits or explicitly clears one saved probability", () => {
    seed(original);
    render(panel());
    fireEvent.change(input("base"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(input("base")).toHaveValue("33.33");
    fireEvent.change(input("base"), { target: { value: "" } });
    fireEvent.click(save());
    expect(fromStorage().probabilities).toEqual({ ...original.probabilities, base: null });
    expect(screen.queryByText(/Probability-weighted return:/)).toBeNull();
  });
});
