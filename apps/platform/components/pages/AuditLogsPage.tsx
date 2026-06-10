"use client";
import { useState, useEffect, useCallback } from "react";
import { ScrollText, RefreshCw, Loader, Download, Filter, CheckCircle, XCircle } from "lucide-react";
import { safeFetch } from "@/lib/safeFetch";

interface AuditEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  region: string;
  metadata: string;
  ipAddress: string;
  outcome: string;
  createdAt: string;
  user?: { name: string; email: string };
  cloudAccount?: { name: string; provider: string } | null;
}

const OUTCOME_STYLES: Record<string, string> = {
  success: "text-green-400",
  failure: "text-red-400",
  error:   "text-red-400",
};

const ACTION_COLORS: Record<string, string> = {
  ec2_start:     "text-blue-400",
  ec2_stop:      "text-yellow-400",
  ec2_terminate: "text-red-400",
  ec2_reboot:    "text-orange-400",
  s3_create:     "text-green-400",
  s3_delete:     "text-red-400",
  iac_apply:     "text-purple-400",
  login:         "text-slate-400",
  signup:        "text-slate-400",
};

export default function AuditLogsPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterAction, setFilterAction] = useState("");
  const [filterOutcome, setFilterOutcome] = useState("all");
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ take: "200" });
      const data = await safeFetch<{ ok: boolean; logs: AuditEntry[] }>(`/api/audit?${params}`);
      if (data.ok) setEntries(data.logs);
    } catch (_e) { /* silently ignore */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = entries.filter(e => {
    if (filterAction && !e.action.toLowerCase().includes(filterAction.toLowerCase())) return false;
    if (filterOutcome !== "all" && e.outcome !== filterOutcome) return false;
    return true;
  });

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

  function exportCSV() {
    const header = "id,action,resourceType,resourceId,outcome,ip,timestamp";
    const rows = filtered.map(e =>
      `"${e.id}","${e.action}","${e.resourceType}","${e.resourceId}","${e.outcome}","${e.ipAddress}","${e.createdAt}"`
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  }

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ScrollText size={18} className="text-gold-500" /> Audit Logs
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Full tamper-evident trail of all user and system actions</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5">
            <RefreshCw size={12} /> Refresh
          </button>
          <button onClick={exportCSV} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5">
            <Download size={12} /> Export CSV
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total Events",   value: entries.length,                                          color: "text-white" },
          { label: "Successful",     value: entries.filter(e => e.outcome === "success").length,     color: "text-green-400" },
          { label: "Failed/Errors",  value: entries.filter(e => e.outcome !== "success").length,     color: "text-red-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="flex items-center gap-2 bg-navy-900 border border-white/8 rounded px-3 py-1.5">
          <Filter size={11} className="text-slate-600" />
          <input
            type="text"
            placeholder="Filter by action…"
            value={filterAction}
            onChange={e => { setFilterAction(e.target.value); setPage(0); }}
            className="bg-transparent text-xs text-white outline-none w-36 placeholder:text-slate-700"
          />
        </div>
        <select
          value={filterOutcome}
          onChange={e => { setFilterOutcome(e.target.value); setPage(0); }}
          className="input-field text-xs py-1.5 px-3"
        >
          <option value="all">All outcomes</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
          <option value="error">Error</option>
        </select>
        <span className="text-xs text-slate-600 self-center">{filtered.length} events</span>
      </div>

      {/* Table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Timestamp", "Action", "Resource Type", "Resource ID", "Outcome", "IP Address"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-3 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center"><Loader size={16} className="animate-spin text-slate-600 mx-auto" /></td></tr>
              ) : paged.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-600">No audit events found</td></tr>
              ) : paged.map(e => (
                <tr key={e.id} className="border-b border-white/4 hover:bg-white/2 transition-colors">
                  <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{new Date(e.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5">
                    <span className={`text-xs font-mono font-semibold ${ACTION_COLORS[e.action] ?? "text-slate-400"}`}>{e.action}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{e.resourceType}</td>
                  <td className="px-4 py-2.5 text-xs font-mono text-slate-500 max-w-[140px] truncate">{e.resourceId}</td>
                  <td className="px-4 py-2.5">
                    <div className={`flex items-center gap-1 text-xs font-semibold ${OUTCOME_STYLES[e.outcome] ?? "text-slate-500"}`}>
                      {e.outcome === "success" ? <CheckCircle size={10} /> : <XCircle size={10} />}
                      {e.outcome}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs font-mono text-slate-600">{e.ipAddress || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-white/5">
            <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0} className="btn-ghost text-xs py-1 px-3 disabled:opacity-30">← Prev</button>
            <span className="text-xs text-slate-600">Page {page + 1} of {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1} className="btn-ghost text-xs py-1 px-3 disabled:opacity-30">Next →</button>
          </div>
        )}
      </div>
    </div>
  );
}
