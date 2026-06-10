"use client";
import { useMemo } from "react";
import {
  ComposedChart, Bar, Line, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";
import { AlertTriangle, TrendingUp, TrendingDown } from "lucide-react";
import { monthlySeries, type TcoProduct } from "@/lib/tco";
import { Card, KpiCard, axisTick, tooltipStyle, type Fmt } from "./ui";

export default function AnomalyTab({ products, fmt }: { products: TcoProduct[]; fmt: Fmt }) {
  const { points, anomalies } = useMemo(() => monthlySeries(products), [products]);

  const annualBudget = points.reduce((s, p) => s + p.budget, 0);
  const annualActual = points.reduce((s, p) => s + p.actual, 0);
  const variance = annualActual - annualBudget;
  const over = variance > 0;
  const anomalyRows = points.filter((p) => p.anomaly);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard accent="#7C3AED" label="Annual cloud budget" value={fmt.M(annualBudget)} delta="planned cloud spend" />
        <KpiCard accent="#38bdf8" label="Actual (run-rate)" value={fmt.M(annualActual)} delta="sum of monthly actuals" />
        <KpiCard accent={over ? "#f87171" : "#34d399"} label="Variance"
          value={`${over ? "+" : ""}${fmt.M(variance)}`}
          delta={<span className="inline-flex items-center gap-1">{over ? <TrendingUp size={11} /> : <TrendingDown size={11} />} {fmt.pct(annualBudget ? variance / annualBudget : 0, 1)} vs budget</span>} />
        <KpiCard accent="#fbbf24" label="Anomalies detected" value={String(anomalies)} delta={<>months flagged (|z| ≥ 2 or 20% over)</>} />
      </div>

      <Card title="Budget vs actual — monthly" hint="Bars = actual cloud spend · line = budget · red bars are statistical anomalies">
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={points}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" vertical={false} />
            <XAxis dataKey="month" tick={axisTick} />
            <YAxis tick={axisTick} tickFormatter={(v: number) => `${fmt.sym}${(v / 1e3).toFixed(0)}k`} />
            <Tooltip {...tooltipStyle}
              formatter={(v: number, n: string) => [fmt.money(v), n === "actual" ? "Actual" : "Budget"]} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="actual" name="Actual" radius={[3, 3, 0, 0]}>
              {points.map((p, i) => <Cell key={i} fill={p.anomaly ? "#f87171" : "#38bdf8"} />)}
            </Bar>
            <Line type="monotone" dataKey="budget" name="Budget" stroke="#fbbf24" strokeWidth={2} strokeDasharray="5 4" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <Card title="Flagged months" hint="Spend events that breached the anomaly threshold — investigate before they recur">
        {anomalyRows.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No anomalies detected this cycle — spend is tracking to budget.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-600">
                  <th className="text-left font-semibold px-2 py-2">Month</th>
                  <th className="text-right font-semibold px-2 py-2">Budget</th>
                  <th className="text-right font-semibold px-2 py-2">Actual</th>
                  <th className="text-right font-semibold px-2 py-2">Variance</th>
                  <th className="text-right font-semibold px-2 py-2">z-score</th>
                  <th className="text-center font-semibold px-2 py-2">Signal</th>
                </tr>
              </thead>
              <tbody>
                {anomalyRows.map((p) => (
                  <tr key={p.month} className="border-b border-white/5">
                    <td className="px-2 py-2 text-slate-200">{p.month}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{fmt.money(p.budget)}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-200">{fmt.money(p.actual)}</td>
                    <td className="px-2 py-2 text-right font-mono" style={{ color: p.variance > 0 ? "#f87171" : "#34d399" }}>
                      {p.variance > 0 ? "+" : ""}{fmt.money(p.variance)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{p.z}</td>
                    <td className="px-2 py-2 text-center">
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: "rgba(248,113,113,.16)", color: "#fca5a5" }}>
                        <AlertTriangle size={10} /> {p.variance > 0 ? "Overspend" : "Outlier"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
