"use client";
import { Download } from "lucide-react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { leverScore, leverPriority, type Lever } from "@/lib/tco";
import { Card, KpiCard, axisTick, tooltipStyle, prioStyle, downloadCsv, type Fmt } from "./ui";

export default function OptimisationTab({ levers, fmt, committed, onToggle, recoverable }: {
  levers: Lever[]; fmt: Fmt; committed: Record<string, boolean>; onToggle: (id: string) => void; recoverable: number;
}) {
  const ranked = [...levers].sort((a, b) => leverScore(b) - leverScore(a));
  const committedSaving = levers.filter((l) => committed[l.id]).reduce((s, l) => s + l.saving, 0);
  const committedCount = levers.filter((l) => committed[l.id]).length;
  const quickWins = levers.filter((l) => leverPriority(l) !== "P3").reduce((s, l) => s + l.saving, 0);

  // Waterfall: cumulative savings building up across ranked levers.
  let running = 0;
  const waterfall = ranked.map((l) => {
    const base = running;
    running += l.saving;
    return { name: l.id, base, value: l.saving, committed: !!committed[l.id], full: l.name };
  });

  const exportCsv = () => {
    const header = ["ID", "Lever", "Product", "Category", "AnnualSaving", "Effort", "Confidence", "Priority", "Score", "Committed"];
    const rows = ranked.map((l) => [l.id, l.name, l.product, l.category, l.saving, l.effort, l.conf, leverPriority(l), Math.round(leverScore(l)), committed[l.id] ? "yes" : "no"]);
    downloadCsv("tco-levers.csv", [header, ...rows]);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <KpiCard accent="#34d399" label="Committed savings" value={fmt.M(committedSaving)}
          delta={<><b className="text-white">{committedCount}</b> of {levers.length} levers committed</>} />
        <KpiCard accent="#7C3AED" label="Total identified" value={fmt.M(recoverable)} delta="if every lever lands" />
        <KpiCard accent="#2dd4bf" label="Quick wins (P1/P2)" value={fmt.M(quickWins)} delta="low effort, high confidence" />
      </div>

      <Card title="Savings waterfall" hint="Cumulative recoverable savings · committed levers highlighted">
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={waterfall}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" vertical={false} />
            <XAxis dataKey="name" tick={{ ...axisTick, fontSize: 9 }} />
            <YAxis tick={axisTick} tickFormatter={(v: number) => `${fmt.sym}${(v / 1e6).toFixed(1)}M`} />
            <Tooltip {...tooltipStyle}
              formatter={(v: number, n: string) => n === "value" ? [fmt.money(v), "Saving"] : ["", ""]}
              labelFormatter={(l: string) => waterfall.find((w) => w.name === l)?.full ?? l} />
            <Bar dataKey="base" stackId="w" fill="transparent" />
            <Bar dataKey="value" stackId="w" radius={[3, 3, 0, 0]}>
              {waterfall.map((w, i) => <Cell key={i} fill={w.committed ? "#34d399" : "#7C3AED"} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card title="Prioritised levers" hint="Score = $ recovered × confidence ÷ effort weight"
        action={<button onClick={exportCsv} title="Export CSV" className="text-slate-400 hover:text-white p-1"><Download size={14} /></button>}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-600">
                <th className="text-left font-semibold px-2 py-2">Lever</th>
                <th className="text-left font-semibold px-2 py-2">Product</th>
                <th className="text-left font-semibold px-2 py-2">Category</th>
                <th className="text-right font-semibold px-2 py-2">$ / yr</th>
                <th className="text-right font-semibold px-2 py-2">Effort</th>
                <th className="text-right font-semibold px-2 py-2">Conf.</th>
                <th className="text-center font-semibold px-2 py-2">Priority</th>
                <th className="text-center font-semibold px-2 py-2">Commit</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((l) => {
                const prio = leverPriority(l);
                return (
                  <tr key={l.id} className="border-b border-white/5">
                    <td className="px-2 py-2 text-slate-200 max-w-[230px]">{l.name}</td>
                    <td className="px-2 py-2 text-slate-500">{l.product}</td>
                    <td className="px-2 py-2 text-slate-500">{l.category}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-200">{fmt.money(l.saving)}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{l.effort}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{fmt.pct(l.conf, 0)}</td>
                    <td className="px-2 py-2 text-center"><span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={prioStyle(prio)}>{prio}</span></td>
                    <td className="px-2 py-2 text-center">
                      <button onClick={() => onToggle(l.id)} className="relative w-9 h-5 rounded-full transition-colors"
                        style={{ background: committed[l.id] ? "#7C3AED" : "rgba(255,255,255,.12)" }}>
                        <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ left: committed[l.id] ? "18px" : "2px" }} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              <tr className="font-semibold text-white border-t border-white/10">
                <td className="px-2 py-2">TOTAL</td><td colSpan={2} />
                <td className="px-2 py-2 text-right font-mono">{fmt.money(recoverable)}</td>
                <td colSpan={4} />
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
