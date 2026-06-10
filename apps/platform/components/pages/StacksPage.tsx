"use client";
import { useState, useEffect, useCallback } from "react";

interface Stack { id: string; name: string; provider: string; status: string; description: string }
interface Run { id: string; type: string; status: string; planSummary: string; policyResult: string; logs: string; createdAt: string }

const statusBadge = (s: string) =>
  s === "applied" ? "badge-green" : s === "failed" ? "badge-red" : s === "awaiting_approval" ? "badge-yellow" : "badge-blue";

export default function StacksPage() {
  const [stacks, setStacks] = useState<Stack[]>([]);
  const [sel, setSel] = useState<Stack | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const loadStacks = () => fetch("/api/iac/stacks").then(r => r.json()).then(d => { if (d.ok) setStacks(d.stacks ?? []); }).finally(() => setLoading(false));
  useEffect(() => { loadStacks(); }, []);

  const loadRuns = useCallback((id: string) => fetch(`/api/iac/stacks/${id}/runs`).then(r => r.json()).then(d => { if (d.ok) setRuns(d.runs ?? []); }), []);
  useEffect(() => { if (sel) loadRuns(sel.id); }, [sel, loadRuns]);

  const act = async (action: string, runId?: string) => {
    if (!sel) return;
    setBusy(action);
    await fetch(`/api/iac/stacks/${sel.id}/runs`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, runId }),
    }).then(r => r.json()).catch(() => {});
    await loadRuns(sel.id);
    setBusy("");
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-black text-white">IaC Stacks &amp; Orchestration</h1>
        <p className="text-xs text-slate-500 mt-1">Terraform-style stacks with remote state, policy-gated plans, and an approve→apply pipeline.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card rounded-lg overflow-hidden lg:col-span-1">
          <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white">Stacks</p></div>
          {loading ? <p className="text-xs text-slate-500 px-5 py-6">Loading…</p>
            : stacks.length === 0 ? <p className="text-xs text-slate-500 px-5 py-6">No stacks. Create one via the Service Catalog (scaffold a golden path) or <span className="font-mono">POST /api/iac/stacks</span>.</p>
            : (
            <div className="divide-y divide-white/5">
              {stacks.map(s => (
                <button key={s.id} onClick={() => setSel(s)} className={`w-full text-left px-5 py-3 ${sel?.id === s.id ? "bg-white/5" : ""}`}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-white">{s.name}</p>
                    <span className="badge-blue">{s.provider}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{s.description || "—"}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card rounded-lg overflow-hidden lg:col-span-2">
          <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
            <p className="text-sm font-semibold text-white">{sel ? `Runs — ${sel.name}` : "Runs"}</p>
            {sel && (
              <button disabled={!!busy} onClick={() => act("plan")} className="px-3 py-1.5 rounded text-xs font-semibold text-white disabled:opacity-50" style={{ background: "#7C3AED" }}>
                {busy === "plan" ? "Planning…" : "New plan"}
              </button>
            )}
          </div>
          {!sel ? <p className="text-xs text-slate-500 px-5 py-6">Select a stack to view its runs.</p>
            : runs.length === 0 ? <p className="text-xs text-slate-500 px-5 py-6">No runs yet. Click “New plan”.</p>
            : (
            <div className="divide-y divide-white/5">
              {runs.map(r => {
                const policy = (() => { try { return JSON.parse(r.policyResult); } catch { return null; } })();
                return (
                  <div key={r.id} className="px-5 py-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={statusBadge(r.status)}>{r.status.replace(/_/g, " ")}</span>
                        <span className="text-xs text-slate-400">{r.planSummary}</span>
                      </div>
                      {r.status === "awaiting_approval" && (
                        <div className="flex gap-2">
                          <button disabled={!!busy} onClick={() => act("approve", r.id)} className="badge-green cursor-pointer">Approve</button>
                          <button disabled={!!busy} onClick={() => act("reject", r.id)} className="badge-red cursor-pointer">Reject</button>
                        </div>
                      )}
                    </div>
                    {policy && policy.violations?.length > 0 && (
                      <div className="mt-2 flex flex-col gap-1">
                        {policy.violations.map((v: { rule: string; severity: string; message: string }, i: number) => (
                          <p key={i} className={`text-xs ${v.severity === "deny" ? "text-red-400" : "text-yellow-400"}`}>• [{v.rule}] {v.message}</p>
                        ))}
                      </div>
                    )}
                    {r.logs && <p className="text-xs text-slate-600 mt-1 font-mono whitespace-pre-wrap">{r.logs}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
