"use client";
import { useState, useEffect } from "react";

interface Slo { id: string; service: string; name: string; objective: number; windowDays: number; lastSli: number }
interface Budget { sli: number; objective: number; budgetConsumedPct: number; budgetRemainingPct: number; burnRate: number; healthy: boolean }

export default function SLOPage() {
  const [slos, setSlos] = useState<Slo[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ service: "", name: "", objective: "99.9" });
  const [evalState, setEvalState] = useState<Record<string, { good: string; total: string; result?: Budget; alert?: string }>>({});

  const load = () => fetch("/api/observability/slo").then(r => r.json()).then(d => { if (d.ok) setSlos(d.slos ?? []); }).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.service || !form.name) return;
    await fetch("/api/observability/slo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, objective: Number(form.objective) }) });
    setForm({ service: "", name: "", objective: "99.9" });
    load();
  };

  const evaluate = async (id: string) => {
    const e = evalState[id]; if (!e) return;
    const d = await fetch("/api/observability/slo", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, good: Number(e.good), total: Number(e.total) }) }).then(r => r.json());
    if (d.ok) setEvalState({ ...evalState, [id]: { ...e, result: d.budget, alert: d.alert } });
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-black text-white">Service Level Objectives</h1>
        <p className="text-xs text-slate-500 mt-1">Define SLOs and track error budgets &amp; burn rate (Google SRE model) across services.</p>
      </div>

      <div className="card rounded-lg px-5 py-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Service</span>
          <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.service} onChange={e => setForm({ ...form, service: e.target.value })} placeholder="payments-api" /></label>
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">SLO name</span>
          <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Availability" /></label>
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Objective %</span>
          <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white w-24" value={form.objective} onChange={e => setForm({ ...form, objective: e.target.value })} /></label>
        <button onClick={create} className="px-4 py-2 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>Add SLO</button>
      </div>

      <div className="flex flex-col gap-3">
        {loading ? <p className="text-xs text-slate-500">Loading…</p>
          : slos.length === 0 ? <p className="text-xs text-slate-500">No SLOs defined yet.</p>
          : slos.map(s => {
            const e = evalState[s.id] ?? { good: "", total: "" };
            const b = e.result;
            return (
              <div key={s.id} className="card rounded-lg px-5 py-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">{s.service} · {s.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Target {s.objective}% over {s.windowDays}d · last SLI {s.lastSli}%</p>
                  </div>
                  <div className="flex items-end gap-2">
                    <input className="bg-navy-900 border border-white/10 rounded px-2 py-1.5 text-xs text-white w-24" placeholder="good" value={e.good} onChange={ev => setEvalState({ ...evalState, [s.id]: { ...e, good: ev.target.value } })} />
                    <input className="bg-navy-900 border border-white/10 rounded px-2 py-1.5 text-xs text-white w-24" placeholder="total" value={e.total} onChange={ev => setEvalState({ ...evalState, [s.id]: { ...e, total: ev.target.value } })} />
                    <button onClick={() => evaluate(s.id)} className="px-3 py-1.5 rounded text-xs font-semibold text-white" style={{ background: "#334155" }}>Evaluate</button>
                  </div>
                </div>
                {b && (
                  <div className="mt-3 grid grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="stat-card"><p className="text-xs text-slate-600">SLI</p><p className={`text-lg font-black ${b.healthy ? "text-green-400" : "text-red-400"}`}>{b.sli}%</p></div>
                    <div className="stat-card"><p className="text-xs text-slate-600">Budget used</p><p className="text-lg font-black text-white">{b.budgetConsumedPct}%</p></div>
                    <div className="stat-card"><p className="text-xs text-slate-600">Budget left</p><p className="text-lg font-black text-white">{b.budgetRemainingPct}%</p></div>
                    <div className="stat-card"><p className="text-xs text-slate-600">Burn rate</p><p className="text-lg font-black text-white">{b.burnRate}×</p></div>
                    <div className="stat-card"><p className="text-xs text-slate-600">Alert</p><p className={`text-sm font-black ${e.alert === "critical" ? "text-red-400" : e.alert === "fast" ? "text-orange-400" : e.alert === "slow" ? "text-yellow-400" : "text-green-400"}`}>{(e.alert ?? "none").toUpperCase()}</p></div>
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
