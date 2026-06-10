"use client";
import { useState, useEffect, useCallback } from "react";

interface Pipeline { id: string; name: string; provider: string; repo: string; environment: string }
interface Run { id: string; name: string; status: string; branch?: string; commit?: string; durationSec?: number; url?: string }
interface Health { total: number; success: number; failed: number; running: number; successRate: number }

const statusBadge = (s: string) =>
  s === "success" ? "badge-green" : s === "failed" ? "badge-red" : s === "running" || s === "queued" ? "badge-blue" : "badge-yellow";

export default function CICDLivePage() {
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<Pipeline | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [token, setToken] = useState("");
  const [form, setForm] = useState({ name: "", provider: "github", repo: "", environment: "dev" });
  const [msg, setMsg] = useState("");

  const load = () => fetch("/api/cicd/pipelines").then(r => r.json()).then(d => { if (d.ok) setPipelines(d.pipelines ?? []); }).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.name || !form.repo) return;
    await fetch("/api/cicd/pipelines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setForm({ name: "", provider: "github", repo: "", environment: "dev" });
    load();
  };

  const fetchRuns = useCallback(async (p: Pipeline) => {
    setSel(p); setRuns([]); setHealth(null); setMsg("");
    // First show any stored runs.
    const stored = await fetch(`/api/cicd/pipelines/${p.id}/runs`).then(r => r.json()).catch(() => null);
    if (stored?.ok) { setRuns(stored.runs ?? []); setHealth(stored.health ?? null); }
  }, []);

  const refreshLive = async () => {
    if (!sel || !token) { setMsg("Enter a provider token to fetch live runs."); return; }
    setMsg("Fetching live runs…");
    const d = await fetch(`/api/cicd/pipelines/${sel.id}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).then(r => r.json()).catch(() => null);
    if (d?.ok) { setRuns(d.runs ?? []); setHealth(d.health ?? null); setMsg(`✓ ${d.runs?.length ?? 0} runs`); } else setMsg(`✗ ${d?.error || "Failed"}`);
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-black text-white">CI/CD Pipelines</h1>
        <p className="text-xs text-slate-500 mt-1">Real pipeline status from GitHub Actions, GitLab CI or Jenkins — normalized into one view. Tokens are passed per request, never stored.</p>
      </div>

      <div className="card rounded-lg px-5 py-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Name</span>
          <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Provider</span>
          <select className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value })}>
            <option value="github">GitHub</option><option value="gitlab">GitLab</option><option value="jenkins">Jenkins</option></select></label>
        <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Repo / project / job</span>
          <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.repo} onChange={e => setForm({ ...form, repo: e.target.value })} placeholder="owner/repo" /></label>
        <button onClick={create} className="px-4 py-2 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>Add pipeline</button>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white">Pipelines</p></div>
          {loading ? <p className="text-xs text-slate-500 px-5 py-6">Loading…</p>
            : pipelines.length === 0 ? <p className="text-xs text-slate-500 px-5 py-6">No pipelines configured.</p>
            : <div className="divide-y divide-white/5">{pipelines.map(p => (
                <button key={p.id} onClick={() => fetchRuns(p)} className={`w-full text-left px-5 py-3 ${sel?.id === p.id ? "bg-white/5" : ""}`}>
                  <div className="flex items-center justify-between"><p className="text-xs font-semibold text-white">{p.name}</p><span className="badge-blue">{p.provider}</span></div>
                  <p className="text-xs text-slate-600 mt-0.5 font-mono">{p.repo} · {p.environment}</p>
                </button>
              ))}</div>}
        </div>

        <div className="card rounded-lg overflow-hidden lg:col-span-2">
          <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white">{sel ? `Runs — ${sel.name}` : "Runs"}</p>
            {sel && (
              <div className="flex items-center gap-2">
                <input type="password" className="bg-navy-900 border border-white/10 rounded px-2 py-1.5 text-xs text-white w-40" placeholder="provider token" value={token} onChange={e => setToken(e.target.value)} />
                <button onClick={refreshLive} className="px-3 py-1.5 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>Fetch live</button>
              </div>
            )}
          </div>
          {health && (
            <div className="grid grid-cols-4 gap-3 px-5 py-3 border-b border-white/5">
              {[["Total", health.total], ["Success", health.success], ["Failed", health.failed], ["Success rate", `${health.successRate}%`]].map(([l, v]) => (
                <div key={l as string}><p className="text-xs text-slate-600">{l}</p><p className="text-sm font-black text-white">{v}</p></div>
              ))}
            </div>
          )}
          {!sel ? <p className="text-xs text-slate-500 px-5 py-6">Select a pipeline.</p>
            : runs.length === 0 ? <p className="text-xs text-slate-500 px-5 py-6">{msg || "No runs recorded. Click “Fetch live” with a token."}</p>
            : <div className="divide-y divide-white/5">{runs.map(r => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3">
                  <div><p className="text-xs font-semibold text-white">{r.name} {r.branch && <span className="text-slate-600 font-mono">@{r.branch}</span>}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{r.commit ? `${r.commit} · ` : ""}{r.durationSec ? `${r.durationSec}s` : ""}</p></div>
                  <span className={statusBadge(r.status)}>{r.status}</span>
                </div>
              ))}</div>}
          {msg && <p className="text-xs text-slate-500 px-5 py-2">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
