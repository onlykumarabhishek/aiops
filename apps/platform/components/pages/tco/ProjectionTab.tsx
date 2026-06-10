"use client";
import { useState } from "react";
import { RotateCcw, Save, Trash2, GitCompare, Loader2 } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { CATS, YOY_DEFAULTS, type CatKey, type ProjectionResult, type Scenario } from "@/lib/tco";
import { Card, Mini, SliderRow, axisTick, tooltipStyle, type Fmt } from "./ui";

export default function ProjectionTab({
  fmt, wacc, setWacc, yoy, setYoy, committedCount, proj, scenarios, onSave, onDelete, savingScenario,
}: {
  fmt: Fmt; wacc: number; setWacc: (v: number) => void;
  yoy: Record<CatKey, number>; setYoy: (y: Record<CatKey, number>) => void;
  committedCount: number; proj: ProjectionResult;
  scenarios: Scenario[]; onSave: (name: string) => void; onDelete: (id: string) => void; savingScenario: boolean;
}) {
  const [name, setName] = useState("");
  const [compareId, setCompareId] = useState<string>("");
  const any = proj.commitTotal > 0;
  const compare = scenarios.find((s) => s.id === compareId);

  const data = [0, 1, 2].map((i) => ({
    year: ["Year 1 (now)", "Year 2", "Year 3"][i],
    Baseline: Math.round(proj.years[i]),
    ...(any ? { Optimised: Math.round(proj.yearsOpt[i]) } : {}),
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Assumptions" hint="Discount rate & YoY change per pillar">
          <div className="flex flex-col gap-3">
            <SliderRow label="Discount (WACC)" min={0} max={0.2} step={0.005} value={wacc} onChange={setWacc} display={fmt.pct(wacc, 1)} />
            {CATS.map((c) => (
              <SliderRow key={c.key} label={`${c.label} YoY`} min={-0.2} max={0.25} step={0.005}
                value={yoy[c.key]} onChange={(v) => setYoy({ ...yoy, [c.key]: v })} display={fmt.pct(yoy[c.key], 1)} />
            ))}
          </div>
          <button onClick={() => { setYoy({ ...YOY_DEFAULTS }); setWacc(0.10); }}
            className="mt-4 flex items-center gap-1.5 text-xs text-slate-300 border border-white/10 rounded-lg px-3 py-2 hover:border-expleo-red/40 transition-colors">
            <RotateCcw size={12} /> Reset to defaults
          </button>
        </Card>

        <Card title="TCO trajectory"
          hint={any
            ? `Optimised line reflects ${committedCount} committed lever(s), realised from Year 2`
            : "Nominal spend by year · commit levers on the Optimisation tab to see the optimised line"}>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" vertical={false} />
              <XAxis dataKey="year" tick={axisTick} />
              <YAxis tick={axisTick} tickFormatter={(v: number) => `${fmt.sym}${(v / 1e6).toFixed(0)}M`} />
              <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [fmt.money(v), n]} />
              {(any || compare) && <Legend wrapperStyle={{ fontSize: 11 }} />}
              <Line type="monotone" dataKey="Baseline" stroke="#94a3b8" strokeWidth={2} dot={{ r: 4 }} />
              {any && <Line type="monotone" dataKey="Optimised" stroke="#2dd4bf" strokeWidth={2.5} dot={{ r: 4 }} />}
            </LineChart>
          </ResponsiveContainer>
          <div className="grid grid-cols-3 gap-4 mt-3">
            <Mini label="3-Yr nominal" value={fmt.M(any ? proj.nomOpt : proj.nomBase)} />
            <Mini label="3-Yr NPV" value={fmt.M(any ? proj.npvOpt : proj.npvBase)} />
            <Mini label="NPV saved" value={any ? fmt.M(proj.npvBase - proj.npvOpt) : "—"} accent="#2dd4bf" />
          </div>
        </Card>
      </div>

      <Card title="Saved scenarios" hint="Snapshot your assumptions + committed levers and compare">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Scenario name (e.g. Aggressive FY26)"
            className="flex-1 min-w-[180px] bg-navy-800 border border-white/10 text-xs text-slate-200 rounded-lg px-2.5 py-2 outline-none focus:border-expleo-red/40" />
          <button disabled={!name.trim() || savingScenario} onClick={() => { onSave(name.trim()); setName(""); }}
            className="flex items-center gap-1.5 text-xs font-semibold text-white rounded-lg px-3 py-2 disabled:opacity-50" style={{ background: "#7C3AED" }}>
            {savingScenario ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Save scenario
          </button>
        </div>

        {scenarios.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No saved scenarios yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-600">
                  <th className="text-left font-semibold px-2 py-2">Scenario</th>
                  <th className="text-right font-semibold px-2 py-2">WACC</th>
                  <th className="text-right font-semibold px-2 py-2">Committed</th>
                  <th className="text-right font-semibold px-2 py-2">NPV (opt)</th>
                  <th className="text-center font-semibold px-2 py-2">Compare</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s) => (
                  <tr key={s.id} className="border-b border-white/5">
                    <td className="px-2 py-2 text-slate-200">{s.name}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{fmt.pct(s.wacc, 1)}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{s.committed.length}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-400">{s.summary?.npvOpt != null ? fmt.M(s.summary.npvOpt) : "—"}</td>
                    <td className="px-2 py-2 text-center">
                      <button onClick={() => setCompareId(compareId === s.id ? "" : s.id)}
                        className={`p-1 rounded ${compareId === s.id ? "text-expleo-red" : "text-slate-500 hover:text-slate-200"}`}>
                        <GitCompare size={13} />
                      </button>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button onClick={() => onDelete(s.id)} className="text-slate-500 hover:text-red-400"><Trash2 size={12} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {compare && compare.summary && (
          <div className="mt-4 grid grid-cols-3 gap-4 rounded-xl border border-white/8 bg-navy-800 p-4">
            <Mini label={`${compare.name} · NPV opt`} value={compare.summary.npvOpt != null ? fmt.M(compare.summary.npvOpt) : "—"} />
            <Mini label="Current · NPV opt" value={fmt.M(any ? proj.npvOpt : proj.npvBase)} accent="#2dd4bf" />
            <Mini label="Δ vs current"
              value={compare.summary.npvOpt != null ? fmt.M((any ? proj.npvOpt : proj.npvBase) - compare.summary.npvOpt) : "—"}
              accent="#fbbf24" />
          </div>
        )}
      </Card>
    </div>
  );
}
