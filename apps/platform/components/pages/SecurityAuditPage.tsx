"use client";
import { useState, useEffect, useCallback } from "react";
import {
  Shield, RefreshCw, CheckCircle, XCircle, AlertTriangle,
  ChevronDown, ChevronRight, Download, Play
} from "lucide-react";
import { useCloud } from "@/context/CloudContext";

interface Finding {
  id:          string;
  checkId:     string;
  title:       string;
  severity:    string;
  category:    string;
  description: string;
  resource:    string;
  region:      string;
  status:      string;
  remediation: string;
  provider:    string;
  detectedAt:  string;
}

interface AuditSummary {
  total:      number;
  bySeverity: { critical: number; high: number; medium: number; low: number; info: number };
  score:      number;
}

const SEV_CONFIG: Record<string, { label: string; badge: string; color: string; order: number }> = {
  critical: { label: "Critical", badge: "bg-red-500/20 text-red-400",     color: "text-red-400",    order: 0 },
  high:     { label: "High",     badge: "bg-orange-500/20 text-orange-400",color: "text-orange-400", order: 1 },
  medium:   { label: "Medium",   badge: "bg-yellow-500/20 text-yellow-400",color: "text-yellow-400", order: 2 },
  low:      { label: "Low",      badge: "bg-blue-500/20 text-blue-400",    color: "text-blue-400",   order: 3 },
  info:     { label: "Info",     badge: "bg-slate-500/20 text-slate-400",  color: "text-slate-400",  order: 4 },
};

const CAT_COLORS: Record<string, string> = {
  iam:        "text-purple-400",
  network:    "text-blue-400",
  storage:    "text-yellow-400",
  encryption: "text-green-400",
  monitoring: "text-orange-400",
  compliance: "text-pink-400",
};

export default function SecurityAuditPage() {
  const { accounts } = useCloud();
  const [findings,  setFindings]  = useState<Finding[]>([]);
  const [summary,   setSummary]   = useState<AuditSummary | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [scanning,  setScanning]  = useState(false);
  const [expanded,  setExpanded]  = useState<string | null>(null);
  const [sevFilter, setSevFilter] = useState("all");
  const [catFilter, setCatFilter] = useState("all");
  const [statusTab, setStatusTab] = useState<"open" | "resolved" | "suppressed">("open");

  const loadFindings = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ status: statusTab });
    if (sevFilter !== "all") params.set("severity", sevFilter);
    fetch(`/api/security/audit?${params}`)
      .then(r => r.json())
      .then(d => { if (d.ok) { setFindings(d.findings ?? []); setSummary(d.summary ?? null); } })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [statusTab, sevFilter]);

  useEffect(() => { loadFindings(); }, [loadFindings]);

  async function runAudit() {
    if (accounts.length === 0) { alert("Connect a cloud account first."); return; }
    setScanning(true);
    for (const acc of accounts) {
      try {
        await fetch("/api/security/audit", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ accountId: acc.id, persist: true }),
        });
      } catch {}
    }
    setScanning(false);
    loadFindings();
  }

  async function updateFinding(id: string, status: string) {
    await fetch("/api/security/audit", {
      method:  "PATCH",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ id, status }),
    });
    loadFindings();
  }

  function exportReport() {
    const lines = [
      "Expleo Cloud Security Audit Report",
      `Generated: ${new Date().toISOString()}`,
      `Score: ${summary?.score ?? "N/A"}/100`,
      "",
      "ID,Title,Severity,Category,Resource,Region,Provider,Status,Remediation",
      ...filtered.map(f => [
        f.checkId, `"${f.title}"`, f.severity, f.category, f.resource, f.region, f.provider, f.status, `"${f.remediation}"`
      ].join(",")),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `security-audit-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  }

  const categories = Array.from(new Set(findings.map(f => f.category))).sort();
  const filtered   = findings.filter(f => {
    if (catFilter !== "all" && f.category !== catFilter) return false;
    return true;
  }).sort((a, b) => (SEV_CONFIG[a.severity]?.order ?? 5) - (SEV_CONFIG[b.severity]?.order ?? 5));

  const scoreColor = !summary ? "text-white"
    : summary.score >= 80 ? "text-green-400"
    : summary.score >= 60 ? "text-yellow-400"
    : "text-red-400";

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Shield size={18} className="text-gold-500" /> Security Posture Audit
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">AWS · Azure · GCP — live security findings and remediation</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportReport} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5">
            <Download size={12} /> Export
          </button>
          <button onClick={runAudit} disabled={scanning || accounts.length === 0} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
            {scanning ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
            {scanning ? "Scanning…" : "Run Audit"}
          </button>
        </div>
      </div>

      {/* Score + severity cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="stat-card lg:col-span-2 flex items-center gap-4">
          <div>
            <p className="text-xs text-slate-600 mb-1">Security Score</p>
            <p className={`text-3xl font-black ${scoreColor}`}>{summary?.score ?? "—"}<span className="text-lg text-slate-600">/100</span></p>
          </div>
          {summary && (
            <div className="ml-auto">
              {summary.score >= 80
                ? <CheckCircle size={28} className="text-green-400" />
                : summary.score >= 60
                  ? <AlertTriangle size={28} className="text-yellow-400" />
                  : <XCircle size={28} className="text-red-400" />
              }
            </div>
          )}
        </div>
        {(["critical", "high", "medium", "low"] as const).map(sev => {
          const cfg = SEV_CONFIG[sev];
          const cnt = summary?.bySeverity[sev] ?? 0;
          return (
            <button
              key={sev}
              onClick={() => setSevFilter(f => f === sev ? "all" : sev)}
              className={`stat-card text-left transition-all ${sevFilter === sev ? "ring-1 ring-gold-500/40" : ""}`}
            >
              <p className="text-xs text-slate-600 mb-1">{cfg.label}</p>
              <p className={`text-2xl font-black ${cfg.color}`}>{cnt}</p>
            </button>
          );
        })}
      </div>

      {/* Category filter */}
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setCatFilter("all")}
            className={`text-xs px-3 py-1 rounded border transition-colors ${catFilter === "all" ? "border-gold-500/40 text-gold-400 bg-gold-500/5" : "border-white/8 text-slate-600 hover:text-slate-400"}`}
          >
            All Categories
          </button>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setCatFilter(c => c === cat ? "all" : cat)}
              className={`text-xs px-3 py-1 rounded border capitalize transition-colors ${catFilter === cat ? "border-gold-500/40 text-gold-400 bg-gold-500/5" : "border-white/8 text-slate-600 hover:text-slate-400"}`}
            >
              {cat} ({findings.filter(f => f.category === cat).length})
            </button>
          ))}
        </div>
      )}

      {/* Status tabs */}
      <div className="flex gap-1 border-b border-white/5">
        {(["open", "resolved", "suppressed"] as const).map(t => (
          <button key={t} onClick={() => setStatusTab(t)}
            className={`text-xs px-4 py-2 capitalize transition-colors border-b-2 -mb-px ${statusTab === t ? "text-white border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"}`}>
            {t}
          </button>
        ))}
      </div>

      {/* Findings list */}
      <div className="card rounded-lg overflow-hidden">
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6 flex items-center gap-2">
            <RefreshCw size={12} className="animate-spin" /> Loading findings…
          </p>
        ) : filtered.length === 0 ? (
          <div className="px-5 py-8 text-center">
            {statusTab === "open" && findings.length === 0 ? (
              <>
                <Shield size={32} className="text-slate-700 mx-auto mb-3" />
                <p className="text-sm text-white font-semibold">No findings yet</p>
                <p className="text-xs text-slate-600 mt-1">Click <strong>Run Audit</strong> to scan your connected cloud accounts.</p>
              </>
            ) : (
              <p className="text-xs text-slate-500">No {statusTab} findings{catFilter !== "all" ? ` in category "${catFilter}"` : ""}.</p>
            )}
          </div>
        ) : (
          <>
            <div className="px-5 py-2 border-b border-white/5 flex items-center justify-between">
              <p className="text-xs text-slate-600">{filtered.length} finding{filtered.length !== 1 ? "s" : ""}</p>
            </div>
            <div className="divide-y divide-white/4">
              {filtered.map(f => {
                const sev = SEV_CONFIG[f.severity] ?? SEV_CONFIG.info;
                return (
                  <div key={f.id} className="hover:bg-white/2 transition-colors">
                    <button
                      onClick={() => setExpanded(e => e === f.id ? null : f.id)}
                      className="w-full flex items-center gap-3 px-5 py-3.5 text-left"
                    >
                      <span className={`text-xs px-1.5 py-0.5 rounded shrink-0 ${sev.badge}`}>{sev.label}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{f.title}</p>
                        <div className="flex items-center gap-3 mt-0.5">
                          <span className={`text-xs capitalize ${CAT_COLORS[f.category] ?? "text-slate-500"}`}>{f.category}</span>
                          <span className="text-xs text-slate-600 font-mono">{f.checkId}</span>
                          {f.resource && <span className="text-xs text-slate-600 truncate max-w-32">{f.resource}</span>}
                          <span className="text-xs text-slate-700">{f.provider.toUpperCase()}</span>
                        </div>
                      </div>
                      {expanded === f.id ? <ChevronDown size={13} className="text-slate-500 shrink-0" /> : <ChevronRight size={13} className="text-slate-500 shrink-0" />}
                    </button>

                    {expanded === f.id && (
                      <div className="px-5 pb-4 pl-[72px] border-t border-white/4">
                        <p className="text-xs text-slate-400 leading-relaxed mt-3">{f.description}</p>
                        {f.remediation && (
                          <div className="mt-2 p-2.5 rounded bg-gold-500/5 border border-gold-500/15">
                            <p className="text-xs font-semibold text-gold-400 mb-1">Remediation</p>
                            <p className="text-xs text-slate-400 leading-relaxed">{f.remediation}</p>
                          </div>
                        )}
                        <div className="flex items-center gap-4 mt-2 text-xs text-slate-600">
                          {f.region && <span>Region: {f.region}</span>}
                          <span>Detected: {new Date(f.detectedAt).toLocaleDateString()}</span>
                        </div>
                        {statusTab === "open" && (
                          <div className="flex gap-2 mt-3">
                            <button onClick={() => updateFinding(f.id, "resolved")}
                              className="btn-primary text-xs py-1 px-3 flex items-center gap-1">
                              <CheckCircle size={11} /> Mark Resolved
                            </button>
                            <button onClick={() => updateFinding(f.id, "suppressed")}
                              className="btn-outline text-xs py-1 px-3 flex items-center gap-1">
                              <XCircle size={11} /> Suppress
                            </button>
                          </div>
                        )}
                        {statusTab !== "open" && (
                          <button onClick={() => updateFinding(f.id, "open")}
                            className="btn-outline text-xs py-1 px-3 mt-3">Reopen</button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
