"use client";

import type { EquityPoint } from "@/types/backtest";
import { useEffect, useState } from "react";
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";

export default function EquityCurveChart({ data }: { data: EquityPoint[] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (data.length === 0) return <EmptyChart message="No equity curve data available." />;
  const sampled = sample(data);
  const start = sampled[0]?.equity ?? 0;
  const last = sampled[sampled.length - 1]?.equity ?? start;
  const lastBenchmark = sampled.at(-1)?.benchmarkEquity;
  const comparable = sampled[0].benchmarkEquity !== null && lastBenchmark != null;

  return (
    <div className="card relative h-[320px] overflow-hidden p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[11px] tracking-wider text-ink-soft">Equity curve</div>
        <div className="flex items-center gap-3 text-[10.5px] text-ink-soft">
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" />Strategy</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2 w-3 rounded-full bg-accent/70" />Benchmark</span>
        </div>
      </div>
      {mounted ? (
        <ResponsiveContainer width="100%" height="86%">
          <ComposedChart data={sampled} margin={{ top: 4, right: 6, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="equityFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="rgba(29,79,145,0.34)" />
                <stop offset="55%" stopColor="rgba(29,79,145,0.08)" />
                <stop offset="100%" stopColor="rgba(29,79,145,0)" />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#e6e9ee" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#677184" }} axisLine={false} tickLine={false} minTickGap={28} />
            <YAxis tick={{ fontSize: 11, fill: "#677184" }} axisLine={false} tickLine={false} width={64} domain={["auto", "auto"]} />
            <Tooltip
              contentStyle={{ background: "#ffffff", border: "1px solid #dde1e7", borderRadius: 12, color: "#18202c", boxShadow: "0 6px 18px -12px rgba(24,32,44,0.3)" }}
              labelStyle={{ color: "#475162", fontSize: 11 }}
              formatter={(value) => Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}
            />
            <Line type="monotone" dataKey="benchmarkEquity" stroke="#8a93a3" strokeWidth={1.5} strokeDasharray="5 6" dot={false} name="Benchmark" />
            <Area type="monotone" dataKey="equity" stroke="#1d4f91" strokeWidth={2.4} fill="url(#equityFill)" dot={false} name="Strategy" activeDot={{ r: 4, fill: "#a15c07", stroke: "#ffffff", strokeWidth: 2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      ) : (
        <div className="grid h-[86%] place-items-center text-[12px] text-ink-soft">Loading chart</div>
      )}
      <div className="absolute bottom-3 right-4 text-[10.5px] text-ink-soft">
        {comparable ? (last > lastBenchmark ? "Ends above benchmark" : last < lastBenchmark ? "Ends below benchmark" : "Matches benchmark") : "Full-period benchmark unavailable"}
      </div>
    </div>
  );
}

function sample(data: EquityPoint[]) {
  const step = Math.max(1, Math.floor(data.length / 260));
  return data.filter((_, index) => index % step === 0 || index === data.length - 1);
}

function EmptyChart({ message }: { message: string }) {
  return <div className="card grid h-[320px] place-items-center p-4 text-[13px] text-ink-muted">{message}</div>;
}
