"use client";
import { useState, useEffect, useCallback } from "react";
import { TrendingDown, RefreshCw, CheckCircle, XCircle, DollarSign, AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { useCloud } from "@/context/CloudContext";

interface Recommendation {
  id:            string;
  category:      string;
  title:         string;
  description:   string;
  resourceId:    string;
  resourceType:  string;
  region:        string;
  monthlySaving: number;
  effort:        string;
  status:        string;
  provider:      string;
}

const CATEGORY_COLOR: Record<string, string> = {
  idle:        "text-red-400",
  rightsizing: "text-orange-400",
  storage:     "text-yellow-400",
  network:     "text-blue-400",
  reserved:    "text-purple-400",
};

const EFFORT_BADGE: Record<string, string> = {
  low:    "badge-green",
  medium: "badge-yellow",
  high:   "badge-red",
};

function categoryIcon(cat: string) {
  if (cat === "idle")        return <XCircle size={13} className="text-red-400" />;
  if (cat === "rightsizing") return <TrendingDown size={13} className="text-orange-400" />;
  if (cat === "storage")     return <AlertTriangle size={13} className="text-yellow-400" />;
  return <DollarSign size={13} className="text-slate-500" />;
}

export default function CostSavingsPage() {
  const { accounts } = useCloud();
  const [recs,     setRecs]     = useState<Recommendation[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [scanning, setScanning] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab,      setTab]      = useState<"open" | "applied" | "dismissed">("open");

  const loadSaved = useCallback(() => {
    setLoading(true);
    fetch(`/api/cost/optimize?status=${tab}`)
      .then(r => r.json())
      .then(d => { if (d.ok) setRecs(d.recommendations ?? []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [tab]);

  useEffect(() => { loadSaved(); }, [loadSaved]);

  async function runScan() {
    const awsAccounts = accounts.filter(a => a.provider === "aws" || a.provider === "azure");
    if (awsAccounts.length === 0) { alert("Connect a cloud account first."); return; }
    setScanning(true);
    for (const acc of awsAccounts) {
      try {
        await fetch("/api/cost/optimize", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ accountId: acc.id, persist: true }),
        });
      } catch {}
    }
    setScanning(false);
    loadSaved();
  }

  async function updateStatus(id: string, status: string) {
    await fetch("/api/cost/optimize", {
      method:  "PATCH",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ id, status }),
    });
    loadSaved();
  }

  const totalSaving = recs.reduce((s, r) => s + r.monthlySaving, 0);
  const byCategory  = recs.reduce<Record<string, { count: number; saving: number }>>((acc, r) => {
    acc[r.category] = acc[r.category] ?? { count: 0, saving: 0 };
    acc[r.category].count++;
    acc[r.category].saving += r.monthlySaving;
    return acc;
  }, {});

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <TrendingDown size={18} className="text-gold-500" /> Cost Optimizer
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Rightsizing, idle resource detection, and savings recommendations</p>
        </div>
        <button onClick={runScan} disabled={scanning} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
          <RefreshCw size={12} className={scanning ? "animate-spin" : ""} />
          {scanning ? "Scanning…" : "Run Scan"}
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="stat-card">
          <p className="text-xs text-slate-600 mb-1">Est. Monthly Savings</p>
          <p className="text-2xl font-black text-green-400">${totalSaving.toFixed(0)}</p>
        </div>
        <div className="stat-card">
          <p className="text-xs text-slate-600 mb-1">Recommendations</p>
          <p className="text-2xl font-black text-white">{recs.length}</p>
        </div>
        <div className="stat-card">
          <p className="text-xs text-slate-600 mb-1">Quick Wins (Low Effort)</p>
          <p className="text-2xl font-black text-gold-400">{recs.filter(r => r.effort === "low").length}</p>
        </div>
        <div className="stat-card">
          <p className="text-xs text-slate-600 mb-1">Idle Resources</p>
          <p className="text-2xl font-black text-red-400">{recs.filter(r => r.category === "idle").length}</p>
        </div>
      </div>

      {/* Category breakdown */}
      {Object.keys(byCategory).length > 0 && (
        <div className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5">
            <p className="text-sm font-semibold text-white">Savings by Category</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-px bg-white/4">
            {Object.entries(byCategory).sort((a, b) => b[1].saving - a[1].saving).map(([cat, data]) => (
              <div key={cat} className="bg-navy-950 p-4">
                <div className="flex items-center gap-2 mb-2">
                  {categoryIcon(cat)}
                  <span className={`text-xs font-semibold capitalize ${CATEGORY_COLOR[cat] ?? "text-slate-400"}`}>{cat}</span>
                </div>
                <p className="text-lg font-black text-white">{data.count}</p>
                <p className="text-xs text-green-400">${data.saving.toFixed(0)}/mo</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-white/5">
        {(["open", "applied", "dismissed"] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`text-xs px-4 py-2 capitalize transition-colors border-b-2 -mb-px ${tab === t ? "text-white border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Recommendations list */}
      <div className="card rounded-lg overflow-hidden">
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading…</p>
        ) : recs.length === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">
            {tab === "open" ? "No recommendations. Click Run Scan to analyse connected cloud accounts." : `No ${tab} recommendations.`}
          </p>
        ) : (
          <div className="divide-y divide-white/4">
            {recs.map(rec => (
              <div key={rec.id} className="hover:bg-white/2 transition-colors">
                <button
                  onClick={() => setExpanded(e => e === rec.id ? null : rec.id)}
                  className="w-full flex items-center gap-4 px-5 py-4 text-left"
                >
                  {categoryIcon(rec.category)}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{rec.title}</p>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="text-xs text-slate-600">{rec.provider.toUpperCase()} · {rec.resourceType}</span>
                      {rec.region && <span className="text-xs text-slate-600">{rec.region}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {rec.monthlySaving > 0 && (
                      <span className="text-xs font-semibold text-green-400">${rec.monthlySaving.toFixed(0)}/mo</span>
                    )}
                    <span className={`${EFFORT_BADGE[rec.effort] ?? "badge-gray"} text-xs`}>{rec.effort}</span>
                    {expanded === rec.id ? <ChevronDown size={13} className="text-slate-500" /> : <ChevronRight size={13} className="text-slate-500" />}
                  </div>
                </button>

                {expanded === rec.id && (
                  <div className="px-5 pb-4 pl-14">
                    <p className="text-xs text-slate-400 leading-relaxed">{rec.description}</p>
                    {rec.resourceId && (
                      <p className="text-xs font-mono text-slate-600 mt-1">Resource: {rec.resourceId}</p>
                    )}
                    {tab === "open" && (
                      <div className="flex gap-2 mt-3">
                        <button
                          onClick={() => updateStatus(rec.id, "applied")}
                          className="btn-primary text-xs py-1 px-3 flex items-center gap-1"
                        >
                          <CheckCircle size={11} /> Mark Applied
                        </button>
                        <button
                          onClick={() => updateStatus(rec.id, "dismissed")}
                          className="btn-outline text-xs py-1 px-3 flex items-center gap-1"
                        >
                          <XCircle size={11} /> Dismiss
                        </button>
                      </div>
                    )}
                    {tab !== "open" && (
                      <button
                        onClick={() => updateStatus(rec.id, "open")}
                        className="btn-outline text-xs py-1 px-3 mt-3"
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
