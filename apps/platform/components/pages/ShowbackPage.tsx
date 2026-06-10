"use client";
import { useState } from "react";

interface Allocation { key: string; cost: number; percentage: number }
interface Showback { total: number; allocated: number; unallocated: number; allocations: Allocation[] }

const SAMPLE = `[
  { "service": "EC2", "cost": 4200, "tags": { "team": "payments" } },
  { "service": "RDS", "cost": 1800, "tags": { "team": "payments" } },
  { "service": "S3",  "cost": 600,  "tags": { "team": "search" } },
  { "service": "EKS", "cost": 2400, "tags": { "team": "platform" } },
  { "service": "ELB", "cost": 500 }
]`;

export default function ShowbackPage() {
  const [input, setInput] = useState(SAMPLE);
  const [tagKey, setTagKey] = useState("team");
  const [method, setMethod] = useState<"proportional" | "even">("proportional");
  const [showback, setShowback] = useState<Showback | null>(null);
  const [chargeback, setChargeback] = useState<Allocation[]>([]);
  const [err, setErr] = useState("");

  const run = async () => {
    setErr("");
    let items;
    try { items = JSON.parse(input); } catch { setErr("Invalid JSON"); return; }
    const d = await fetch("/api/finops/showback", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items, tagKey, shared: { method } }),
    }).then(r => r.json()).catch(() => null);
    if (d?.ok) { setShowback(d.showback); setChargeback(d.chargeback ?? []); } else setErr(d?.error ? JSON.stringify(d.error) : "Failed");
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-black text-white">FinOps — Showback &amp; Chargeback</h1>
        <p className="text-xs text-slate-500 mt-1">Allocate cloud cost by team/cost-centre tag, with shared-cost chargeback distribution.</p>
      </div>

      <div className="card rounded-lg px-5 py-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Group by tag</span>
            <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={tagKey} onChange={e => setTagKey(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Shared-cost method</span>
            <select className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={method} onChange={e => setMethod(e.target.value as "proportional" | "even")}>
              <option value="proportional">Proportional</option><option value="even">Even</option>
            </select></label>
          <button onClick={run} className="px-4 py-2 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>Allocate</button>
        </div>
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Cost line items (JSON)</span>
          <textarea className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white font-mono h-40" value={input} onChange={e => setInput(e.target.value)} /></label>
        {err && <p className="text-xs text-red-400">{err}</p>}
      </div>

      {showback && (
        <>
          <div className="grid grid-cols-3 gap-4">
            {[["Total", showback.total], ["Allocated", showback.allocated], ["Unallocated", showback.unallocated]].map(([l, v]) => (
              <div key={l as string} className="stat-card"><p className="text-xs text-slate-600 mb-1">{l}</p><p className="text-xl font-black text-white">${(v as number).toLocaleString()}</p></div>
            ))}
          </div>
          <div className="card rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white">Allocation by {tagKey}</p></div>
            <table className="w-full">
              <thead><tr className="border-b border-white/5">{["Team", "Showback", "Share", `Chargeback (${method})`].map(h => <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>)}</tr></thead>
              <tbody>
                {showback.allocations.map(a => {
                  const cb = chargeback.find(c => c.key === a.key);
                  return (
                    <tr key={a.key} className="border-b border-white/4 table-row">
                      <td className="px-5 py-3 text-xs font-semibold text-white">{a.key}</td>
                      <td className="px-5 py-3 text-xs text-slate-300">${a.cost.toLocaleString()}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{a.percentage}%</td>
                      <td className="px-5 py-3 text-xs text-green-400">${(cb?.cost ?? a.cost).toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
