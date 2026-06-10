"use client";
import { useState, useEffect, useCallback } from "react";
import {
  Sparkles, DollarSign, Zap, ShieldAlert, Activity, AlertTriangle,
  Database, Plus, Trash2, GitBranch, Loader, RefreshCw, CheckCircle, Bot
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  AreaChart, Area
} from "recharts";

// ─── Types (mirror /api/llmops responses) ──────────────────────────────────
interface Stats {
  totalCalls: number; totalTokens: number; totalCostUsd: number;
  errorCount: number; errorRate: number; guardrailBlocks: number;
  avgLatencyMs: number; p50LatencyMs: number; p95LatencyMs: number;
  avgEvalScore: number | null;
  byProvider: { provider: string; calls: number; costUsd: number; tokens: number }[];
  byModel: { model: string; calls: number; costUsd: number; tokens: number }[];
}
interface Call {
  id: string; provider: string; model: string; operation: string; application: string;
  promptTokens: number; completionTokens: number; totalTokens: number; costUsd: number;
  latencyMs: number; status: string; errorMessage: string;
  guardrailBlocked: boolean; guardrailReason: string; evalScore: number | null;
  promptKey: string; promptVersion: string; createdAt: string;
}
interface PromptVersion { id: string; version: number; content: string; changelog: string; createdBy: string; createdAt: string }
interface Template {
  id: string; key: string; name: string; description: string; provider: string; model: string;
  currentVersion: number; status: string; versions: PromptVersion[]; updatedAt: string;
}

const PROVIDER_LABEL: Record<string, string> = {
  openai: "OpenAI", "azure-openai": "Azure OpenAI", anthropic: "Claude", google: "Gemini",
};
const PROVIDER_COLOR: Record<string, string> = {
  openai: "#10b981", "azure-openai": "#3b82f6", anthropic: "#f59e0b", google: "#a855f7",
};
const fmtUsd = (n: number) => "$" + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNum = (n: number) => n.toLocaleString();

type Tab = "overview" | "calls" | "guardrails" | "prompts";

export default function GenAiOpsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, p] = await Promise.all([
        fetch("/api/llmops/calls?take=1000").then(r => r.json()),
        fetch("/api/llmops/prompts").then(r => r.json()),
      ]);
      if (c.ok) { setStats(c.stats); setCalls(c.calls); }
      if (p.ok) setTemplates(p.templates);
    } catch { /* ignore */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const seed = async () => {
    setBusy(true);
    try { await fetch("/api/llmops/seed", { method: "POST" }); await load(); }
    finally { setBusy(false); }
  };
  const clearAll = async () => {
    if (!confirm("Clear all LLM telemetry for your tenant?")) return;
    setBusy(true);
    try { await fetch("/api/llmops/calls", { method: "DELETE" }); await load(); }
    finally { setBusy(false); }
  };

  const empty = !loading && (stats?.totalCalls ?? 0) === 0;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-black text-white flex items-center gap-2">
            <Sparkles size={18} style={{ color: "#7C3AED" }} /> GenAI Ops · LLMOps
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Unified token/cost, latency, eval &amp; guardrail observability across OpenAI, Azure OpenAI, Claude &amp; Gemini — the <strong>FinOps-for-AI</strong> &amp; <strong>LLM observability</strong> layer.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} disabled={busy} className="px-3 py-2 rounded text-xs font-semibold text-slate-300 border border-white/10 hover:bg-white/5 flex items-center gap-1.5">
            <RefreshCw size={13} /> Refresh
          </button>
          <button onClick={seed} disabled={busy} className="px-3 py-2 rounded text-xs font-semibold text-white flex items-center gap-1.5" style={{ background: "#7C3AED" }}>
            {busy ? <Loader size={13} className="animate-spin" /> : <Database size={13} />} Generate sample data
          </button>
          {!empty && (
            <button onClick={clearAll} disabled={busy} className="px-3 py-2 rounded text-xs font-semibold text-red-400 border border-red-400/20 hover:bg-red-400/5 flex items-center gap-1.5">
              <Trash2 size={13} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-white/5">
        {([["overview", "Overview"], ["calls", "Calls"], ["guardrails", "Guardrails"], ["prompts", "Prompt Registry"]] as [Tab, string][]).map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`px-4 py-2 text-xs font-semibold border-b-2 -mb-px transition-colors ${tab === id ? "text-white border-[#7C3AED]" : "text-slate-500 border-transparent hover:text-slate-300"}`}>
            {label}
            {id === "guardrails" && (stats?.guardrailBlocks ?? 0) > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] bg-orange-500/20 text-orange-400">{stats!.guardrailBlocks}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading telemetry…</p>
      ) : empty ? (
        <div className="card rounded-lg px-6 py-12 text-center flex flex-col items-center gap-3">
          <Sparkles size={28} className="text-slate-600" />
          <p className="text-sm font-semibold text-white">No LLM telemetry yet</p>
          <p className="text-xs text-slate-500 max-w-md">Ingest calls via <code className="text-blue-400">POST /api/llmops/calls</code> from your apps, or generate a realistic sample dataset to explore the dashboards.</p>
          <button onClick={seed} disabled={busy} className="mt-2 px-4 py-2 rounded text-xs font-semibold text-white flex items-center gap-1.5" style={{ background: "#7C3AED" }}>
            {busy ? <Loader size={13} className="animate-spin" /> : <Database size={13} />} Generate sample data
          </button>
        </div>
      ) : (
        <>
          {tab === "overview" && stats && <Overview stats={stats} calls={calls} />}
          {tab === "calls" && <CallsTable calls={calls} />}
          {tab === "guardrails" && <Guardrails calls={calls} stats={stats} />}
          {tab === "prompts" && <Prompts templates={templates} reload={load} />}
        </>
      )}
    </div>
  );
}

// ─── Overview tab ───────────────────────────────────────────────────────────
function Overview({ stats, calls }: { stats: Stats; calls: Call[] }) {
  const cards = [
    { label: "Total Calls", value: fmtNum(stats.totalCalls), icon: Activity, color: "#3b82f6" },
    { label: "Total Cost (AI)", value: fmtUsd(stats.totalCostUsd), icon: DollarSign, color: "#10b981" },
    { label: "Total Tokens", value: fmtNum(stats.totalTokens), icon: Zap, color: "#f59e0b" },
    { label: "p95 Latency", value: `${fmtNum(stats.p95LatencyMs)} ms`, icon: Activity, color: "#a855f7" },
    { label: "Error Rate", value: `${(stats.errorRate * 100).toFixed(1)}%`, icon: AlertTriangle, color: "#ef4444" },
    { label: "Guardrail Blocks", value: fmtNum(stats.guardrailBlocks), icon: ShieldAlert, color: "#f97316" },
    { label: "Avg Eval Score", value: stats.avgEvalScore != null ? stats.avgEvalScore.toFixed(2) : "—", icon: CheckCircle, color: "#22c55e" },
    { label: "Avg Latency", value: `${fmtNum(stats.avgLatencyMs)} ms`, icon: Activity, color: "#64748b" },
  ];

  // Cost per day (FinOps-for-AI trend)
  const byDay = new Map<string, number>();
  for (const c of calls) {
    const d = new Date(c.createdAt).toISOString().slice(0, 10);
    byDay.set(d, (byDay.get(d) ?? 0) + c.costUsd);
  }
  const trend = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, cost]) => ({ day: day.slice(5), cost: Math.round(cost * 100) / 100 }));

  // model → provider (for the per-model table)
  const modelProvider = new Map<string, string>();
  for (const c of calls) if (!modelProvider.has(c.model)) modelProvider.set(c.model, c.provider);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(c => (
          <div key={c.label} className="stat-card">
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-600 mb-1">{c.label}</p>
              <c.icon size={14} style={{ color: c.color }} />
            </div>
            <p className="text-xl font-black text-white">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card rounded-lg p-5">
          <p className="text-sm font-semibold text-white mb-3">AI Spend Trend (daily)</p>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={trend}>
              <defs><linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7C3AED" stopOpacity={0.5} />
                <stop offset="100%" stopColor="#7C3AED" stopOpacity={0} />
              </linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#64748b" }} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickFormatter={(v) => `$${v}`} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 8, fontSize: 12 }} formatter={(v: number) => [fmtUsd(v), "cost"]} />
              <Area type="monotone" dataKey="cost" stroke="#7C3AED" fill="url(#costGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card rounded-lg p-5">
          <p className="text-sm font-semibold text-white mb-3">Cost by Provider</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={stats.byProvider.map(p => ({ name: PROVIDER_LABEL[p.provider] ?? p.provider, cost: p.costUsd, fill: PROVIDER_COLOR[p.provider] ?? "#64748b" }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickFormatter={(v) => `$${v}`} />
              <Tooltip cursor={{ fill: "#ffffff08" }} contentStyle={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 8, fontSize: 12 }} formatter={(v: number) => [fmtUsd(v), "cost"]} />
              <Bar dataKey="cost" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white">Cost &amp; Usage by Model</p></div>
        <table className="w-full">
          <thead><tr className="border-b border-white/5">
            {["Model", "Provider", "Calls", "Tokens", "Cost", "Share"].map(h => <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-2.5">{h}</th>)}
          </tr></thead>
          <tbody>
            {stats.byModel.map(m => {
              const share = stats.totalCostUsd ? (m.costUsd / stats.totalCostUsd) * 100 : 0;
              const prov = modelProvider.get(m.model) ?? "";
              return (
                <tr key={m.model} className="border-b border-white/4">
                  <td className="px-5 py-2.5 text-xs font-mono text-blue-400">{m.model}</td>
                  <td className="px-5 py-2.5 text-xs" style={{ color: PROVIDER_COLOR[prov] ?? "#94a3b8" }}>{PROVIDER_LABEL[prov] ?? "—"}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-300">{fmtNum(m.calls)}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-300">{fmtNum(m.tokens)}</td>
                  <td className="px-5 py-2.5 text-xs font-semibold text-green-400">{fmtUsd(m.costUsd)}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-400">{share.toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Calls tab ──────────────────────────────────────────────────────────────
function statusBadge(s: string) {
  if (s === "success") return "badge-green";
  if (s === "blocked") return "badge-yellow";
  return "badge-red";
}
function CallsTable({ calls }: { calls: Call[] }) {
  return (
    <div className="card rounded-lg overflow-hidden">
      <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white">Recent LLM Calls ({calls.length})</p></div>
      <div className="overflow-x-auto max-h-[60vh]">
        <table className="w-full">
          <thead className="sticky top-0 bg-navy-900"><tr className="border-b border-white/5">
            {["Time", "Provider", "Model", "App", "Op", "Tokens", "Cost", "Latency", "Eval", "Status"].map(h => <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-2.5 whitespace-nowrap">{h}</th>)}
          </tr></thead>
          <tbody>
            {calls.slice(0, 300).map(c => (
              <tr key={c.id} className="border-b border-white/4">
                <td className="px-4 py-2 text-xs text-slate-500 whitespace-nowrap">{new Date(c.createdAt).toLocaleString()}</td>
                <td className="px-4 py-2 text-xs"><span style={{ color: PROVIDER_COLOR[c.provider] }}>{PROVIDER_LABEL[c.provider] ?? c.provider}</span></td>
                <td className="px-4 py-2 text-xs font-mono text-blue-400 whitespace-nowrap">{c.model}</td>
                <td className="px-4 py-2 text-xs text-slate-400">{c.application || "—"}</td>
                <td className="px-4 py-2 text-xs text-slate-500">{c.operation}</td>
                <td className="px-4 py-2 text-xs text-slate-300">{fmtNum(c.totalTokens)}</td>
                <td className="px-4 py-2 text-xs text-green-400">{fmtUsd(c.costUsd)}</td>
                <td className="px-4 py-2 text-xs text-slate-300">{fmtNum(c.latencyMs)} ms</td>
                <td className="px-4 py-2 text-xs text-slate-400">{c.evalScore != null ? c.evalScore.toFixed(2) : "—"}</td>
                <td className="px-4 py-2"><span className={statusBadge(c.status)}>{c.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Guardrails tab ───────────────────────────────────────────────────────────
function Guardrails({ calls, stats }: { calls: Call[]; stats: Stats | null }) {
  const blocked = calls.filter(c => c.guardrailBlocked);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="stat-card"><p className="text-xs text-slate-600 mb-1">Total Blocks</p><p className="text-xl font-black text-orange-400">{fmtNum(stats?.guardrailBlocks ?? 0)}</p></div>
        <div className="stat-card"><p className="text-xs text-slate-600 mb-1">Block Rate</p><p className="text-xl font-black text-white">{stats && stats.totalCalls ? ((stats.guardrailBlocks / stats.totalCalls) * 100).toFixed(1) : "0"}%</p></div>
        <div className="stat-card"><p className="text-xs text-slate-600 mb-1">Errors</p><p className="text-xl font-black text-red-400">{fmtNum(stats?.errorCount ?? 0)}</p></div>
      </div>
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white flex items-center gap-2"><ShieldAlert size={14} className="text-orange-400" /> Blocked by Guardrails</p></div>
        {blocked.length === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">No guardrail violations recorded. ✅</p>
        ) : (
          <div className="divide-y divide-white/5 max-h-[55vh] overflow-y-auto">
            {blocked.map(c => (
              <div key={c.id} className="px-5 py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white">{c.guardrailReason || "Guardrail violation"}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    <span style={{ color: PROVIDER_COLOR[c.provider] }}>{PROVIDER_LABEL[c.provider] ?? c.provider}</span>
                    {" · "}<span className="font-mono text-blue-400">{c.model}</span>
                    {" · "}{c.application || "—"}{" · "}{new Date(c.createdAt).toLocaleString()}
                  </p>
                </div>
                <span className="badge-yellow shrink-0">blocked</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Prompt registry tab ──────────────────────────────────────────────────────
function Prompts({ templates, reload }: { templates: Template[]; reload: () => void }) {
  const [showCreate, setShowCreate] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [form, setForm] = useState({ key: "", name: "", description: "", provider: "anthropic", model: "", content: "" });
  const [verForm, setVerForm] = useState<{ id: string; content: string; changelog: string } | null>(null);
  const [err, setErr] = useState("");

  const create = async () => {
    setErr("");
    const res = await fetch("/api/llmops/prompts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const d = await res.json();
    if (!d.ok) { setErr(typeof d.error === "string" ? d.error : "Validation failed (key format / required fields)"); return; }
    setShowCreate(false); setForm({ key: "", name: "", description: "", provider: "anthropic", model: "", content: "" }); reload();
  };
  const publish = async () => {
    if (!verForm) return;
    await fetch("/api/llmops/prompts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId: verForm.id, content: verForm.content, changelog: verForm.changelog }) });
    setVerForm(null); reload();
  };
  const del = async (id: string) => { if (!confirm("Delete this prompt template?")) return; await fetch(`/api/llmops/prompts?id=${id}`, { method: "DELETE" }); reload(); };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">Versioned prompt governance — track every change with changelogs for safe rollbacks and audit.</p>
        <button onClick={() => setShowCreate(s => !s)} className="px-3 py-2 rounded text-xs font-semibold text-white flex items-center gap-1.5" style={{ background: "#7C3AED" }}>
          <Plus size={13} /> New Prompt
        </button>
      </div>

      {showCreate && (
        <div className="card rounded-lg p-5 flex flex-col gap-3">
          {err && <p className="text-xs text-red-400">{err}</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Key (stable id)</span>
              <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" placeholder="rca.root-cause.v2" value={form.key} onChange={e => setForm({ ...form, key: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Name</span>
              <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" placeholder="RCA · Root Cause Analysis" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Provider</span>
              <select className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value })}>
                <option value="anthropic">Claude</option><option value="openai">OpenAI</option><option value="azure-openai">Azure OpenAI</option><option value="google">Gemini</option>
              </select></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Model (optional)</span>
              <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" placeholder="claude-3-5-sonnet" value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} /></label>
          </div>
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Description</span>
            <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-slate-500">Prompt content (v1)</span>
            <textarea rows={4} className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white font-mono" value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} /></label>
          <div className="flex gap-2"><button onClick={create} className="px-4 py-2 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>Create</button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded text-xs font-semibold text-slate-400 border border-white/10">Cancel</button></div>
        </div>
      )}

      {templates.length === 0 ? (
        <p className="text-xs text-slate-500">No prompt templates yet. Create one or generate sample data.</p>
      ) : templates.map(t => (
        <div key={t.id} className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white flex items-center gap-2"><Bot size={14} className="text-[#7C3AED]" /> {t.name}
                <span className="text-xs font-mono text-slate-500">{t.key}</span></p>
              <p className="text-xs text-slate-500 mt-0.5">{t.description || "—"}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="badge-green">v{t.currentVersion}</span>
              <button onClick={() => setExpanded(expanded === t.id ? null : t.id)} className="px-2.5 py-1.5 rounded text-xs text-slate-400 border border-white/10 hover:bg-white/5 flex items-center gap-1"><GitBranch size={12} /> History</button>
              <button onClick={() => setVerForm({ id: t.id, content: t.versions[0]?.content ?? "", changelog: "" })} className="px-2.5 py-1.5 rounded text-xs text-white" style={{ background: "#334155" }}>+ Version</button>
              <button onClick={() => del(t.id)} className="p-1.5 rounded text-red-400 hover:bg-red-400/10"><Trash2 size={13} /></button>
            </div>
          </div>

          {verForm?.id === t.id && (
            <div className="px-5 py-3 border-t border-white/5 flex flex-col gap-2 bg-navy-950/40">
              <p className="text-xs text-slate-400">Publishing <strong>v{t.currentVersion + 1}</strong></p>
              <textarea rows={3} className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white font-mono" value={verForm.content} onChange={e => setVerForm({ ...verForm, content: e.target.value })} />
              <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white" placeholder="Changelog (what changed?)" value={verForm.changelog} onChange={e => setVerForm({ ...verForm, changelog: e.target.value })} />
              <div className="flex gap-2"><button onClick={publish} className="px-3 py-1.5 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>Publish</button>
                <button onClick={() => setVerForm(null)} className="px-3 py-1.5 rounded text-xs text-slate-400 border border-white/10">Cancel</button></div>
            </div>
          )}

          {expanded === t.id && (
            <div className="border-t border-white/5 divide-y divide-white/5">
              {t.versions.map(v => (
                <div key={v.id} className="px-5 py-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-white">v{v.version} {v.version === t.currentVersion && <span className="badge-green ml-1">current</span>}</p>
                    <p className="text-xs text-slate-600">{v.createdBy} · {new Date(v.createdAt).toLocaleDateString()}</p>
                  </div>
                  {v.changelog && <p className="text-xs text-slate-500 mt-1">{v.changelog}</p>}
                  <pre className="text-xs text-slate-400 mt-2 whitespace-pre-wrap font-mono bg-navy-950/60 rounded p-2 border border-white/5">{v.content}</pre>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
