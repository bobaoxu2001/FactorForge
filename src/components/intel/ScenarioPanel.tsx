"use client";

import { useState } from "react";
import type { ScenarioCase, ScenarioResult } from "@/lib/intel/types";
import { weightScenarios } from "@/lib/intel/valuation";
import { fmt, textTone } from "./ui";
import { useWorkspace } from "./useWorkspace";

const CASES: ScenarioCase[] = ["bull", "base", "bear"];
type PanelProps = { ticker: string; scenarios: ScenarioResult[]; price: number };
type Draft = Partial<Record<ScenarioCase | "justification", string>>;
const percent = new Intl.NumberFormat("en-US", { useGrouping: false, maximumSignificantDigits: 15 });

function percentageText(value: number | null | undefined): string {
  return value == null ? "" : percent.format(value * 100);
}

function parsePercentage(text: string): number | null {
  const input = text.trim();
  if (input === "") return null;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)\s*%?$/.test(input)) return Number.NaN;
  const value = Number(input.replace(/%$/, "").trim());
  return value <= 100 ? value / 100 : Number.NaN;
}

/**
 * Bull/base/bear valuation with OPTIONAL probabilities. Probabilities are the
 * analyst's judgement: they must be written down with a justification, and an
 * expected return is shown only once they form a complete distribution.
 */
export default function ScenarioPanel(props: PanelProps) {
  return <ScenarioEditor key={props.ticker} {...props} />;
}

function ScenarioEditor({ ticker, scenarios, price }: PanelProps) {
  const { state, ready, dispatch } = useWorkspace();
  const saved = state.scenarioProbabilities[ticker];
  const [draft, setDraft] = useState<Draft>({});
  const [message, setMessage] = useState<string | null>(null);
  const dirty = Object.keys(draft).length > 0;
  const justification = draft.justification ?? saved?.justification ?? "";
  const changed: Partial<Record<ScenarioCase, number | null>> = {};
  for (const c of CASES) {
    const text = draft[c];
    if (text !== undefined) changed[c] = parsePercentage(text);
  }
  const invalid = CASES.filter((c) => Number.isNaN(changed[c]));
  const weighting = weightScenarios(CASES.map((c) => ({
    impliedReturn: scenarios.find((scenario) => scenario.case === c)?.impliedReturn ?? null,
    probability: changed[c] === undefined ? saved?.probabilities[c] : changed[c],
  })));
  const bull = scenarios.find((s) => s.case === "bull");
  const bear = scenarios.find((s) => s.case === "bear");
  const upside = bull?.impliedReturn ?? null;
  const downside = bear?.impliedReturn ?? null;

  const edit = (field: keyof Draft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage(null);
  };

  const save = () => {
    const error = dispatch({
      type: "scenario/edit", ticker, probabilities: changed, justification: draft.justification, updatedAt: new Date().toISOString(),
    });
    if (!error) setDraft({});
    setMessage(error ?? "Scenario assumptions updated in your workspace.");
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-[12.5px]">
          <thead className="text-[10.5px] text-ink-soft">
            <tr><th className="py-2 pr-3">Case</th><th className="py-2 pr-3">NTM revenue growth</th><th className="py-2 pr-3">Op. margin</th><th className="py-2 pr-3">EV/EBITDA</th><th className="py-2 pr-3">Implied value / share</th><th className="py-2 pr-3">vs ${price.toFixed(2)}</th><th className="py-2">Probability %</th></tr>
          </thead>
          <tbody className="divide-soft">
            {CASES.map((c) => {
              const s = scenarios.find((x) => x.case === c);
              if (!s) return null;
              return (
                <tr key={c} className="table-row align-top">
                  <td className="py-2 pr-3"><div className="font-medium capitalize text-ink">{c}</div><div className="max-w-[220px] text-[10.5px] text-ink-soft">{s.label}</div></td>
                  <td className="py-2 pr-3 text-ink-muted">{fmt.pct(s.revenueGrowth)}</td>
                  <td className="py-2 pr-3 text-ink-muted">{fmt.pctPlain(s.operatingMargin)}</td>
                  <td className="py-2 pr-3 text-ink-muted">{fmt.x(s.evToEbitda)}</td>
                  <td className="py-2 pr-3 text-ink">{s.perShare === null ? "n/m" : fmt.usd(s.perShare)}</td>
                  <td className={`py-2 pr-3 ${textTone(s.impliedReturn)}`}>{fmt.pct(s.impliedReturn)}</td>
                  <td className="py-2">
                    <input aria-label={`${c} probability`} inputMode="decimal" disabled={!ready}
                      value={draft[c] ?? percentageText(saved?.probabilities[c])} onChange={(e) => edit(c, e.target.value)}
                      aria-invalid={invalid.includes(c)} aria-describedby={invalid.includes(c) ? `prob-errors-${ticker}` : undefined}
                      placeholder="—" className="h-8 w-20 rounded-md border border-line bg-ink/[0.04] px-2 text-[12.5px] text-ink focus:border-accent/50 focus:outline-none" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="space-y-1 text-[11px] leading-relaxed text-ink-soft">
        {scenarios.map((s) => <li key={s.case}><span className="capitalize text-ink-muted">{s.case}:</span> {s.rationale}</li>)}
      </ul>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="stat-tile !p-3"><div className="text-[10px] text-ink-soft">Upside to bull</div><div className={`num mt-1 text-[17px] font-semibold ${textTone(upside)}`}>{fmt.pct(upside)}</div></div>
        <div className="stat-tile !p-3"><div className="text-[10px] text-ink-soft">Downside to bear</div><div className={`num mt-1 text-[17px] font-semibold ${textTone(downside)}`}>{fmt.pct(downside)}</div></div>
        <div className="stat-tile !p-3"><div className="text-[10px] text-ink-soft">Upside / downside</div><div className="num mt-1 text-[17px] font-semibold text-ink">{upside !== null && downside !== null && downside < 0 ? `${(upside / Math.abs(downside)).toFixed(2)}×` : "n/m"}</div></div>
      </div>
      <div className="rounded-md border border-line bg-ink/[0.02] p-3">
        <label className="block text-[11px] text-ink-soft" htmlFor={`just-${ticker}`}>Why these probabilities? Explain your estimates in at least 20 characters.</label>
        <textarea id={`just-${ticker}`} disabled={!ready} value={justification} onChange={(e) => edit("justification", e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-line bg-ink/[0.04] p-2 text-[12.5px] text-ink focus:border-accent/50 focus:outline-none" placeholder="e.g. Three shipper checks point to flat 2027 bid rates." />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button onClick={save} disabled={!ready || !dirty || invalid.length > 0} className="rounded-lg border border-accent/35 bg-accent/[0.08] px-3 py-1.5 text-[12px] text-accent hover:bg-accent/[0.15] disabled:opacity-40">Save to workspace</button>
          {dirty && <button onClick={() => { setDraft({}); setMessage(null); }} className="text-[12px] text-ink-soft hover:text-ink">Discard changes</button>}
          <span className="text-[12px] text-ink-muted">
            {invalid.length > 0 ? (
              <span id={`prob-errors-${ticker}`} role="alert">Enter a percentage from 0 to 100 for {invalid.join(", ")}. Use a decimal point for fractions.</span>
            ) : <>
              Probabilities sum to {percentageText(weighting.probabilitySum)}%.{" "}
              {weighting.complete && justification.trim().length >= 20 ? (
                <span>Probability-weighted return: <span className={textTone(weighting.expectedReturn)}>{fmt.pct(weighting.expectedReturn)}</span>.
                  {Math.abs(weighting.probabilitySum - 1) > 1e-12 && " Weights normalized to 100% for rounding."}</span>
              ) : (
                <span>A weighted return requires three valued cases, probabilities totaling 100% (within 0.5 percentage points) and a written justification.</span>
              )}
            </>}
          </span>
        </div>
        {message && <div role="status" className="mt-1 text-[11.5px] text-ink-soft">{message}</div>}
      </div>
    </div>
  );
}
