"use client";
import { useState } from "react";
import { Download, Filter, Search, CheckCircle, AlertTriangle, XCircle, Info } from "lucide-react";

const ALL_LOGS = [
  { time: "2026-02-27 15:48:02", user: "admin@expleo.cloud", action: "LOGIN", resource: "console", ip: "122.161.48.12", status: "success" },
  { time: "2026-02-27 15:44:19", user: "deploy-bot", action: "DEPLOY", resource: "expleo-api-v2.4.1", ip: "10.0.0.5", status: "success" },
  { time: "2026-02-27 15:40:33", user: "dev@expleo.cloud", action: "READ", resource: "storage/prod-bucket", ip: "103.21.58.4", status: "success" },
  { time: "2026-02-27 15:32:11", user: "unknown", action: "LOGIN", resource: "console", ip: "185.220.101.5", status: "blocked" },
  { time: "2026-02-27 15:29:47", user: "admin@expleo.cloud", action: "UPDATE", resource: "sg-prod-web/rules", ip: "122.161.48.12", status: "success" },
  { time: "2026-02-27 15:18:02", user: "admin@expleo.cloud", action: "CREATE", resource: "vpc-subnet-4", ip: "122.161.48.12", status: "success" },
  { time: "2026-02-27 14:55:30", user: "devops@expleo.cloud", action: "DELETE", resource: "instance/dev-node-02", ip: "103.21.58.4", status: "success" },
  { time: "2026-02-27 14:40:12", user: "unknown", action: "SCAN", resource: "port:22", ip: "45.33.32.156", status: "blocked" },
  { time: "2026-02-27 14:38:55", user: "unknown", action: "SCAN", resource: "port:3306", ip: "45.33.32.156", status: "blocked" },
  { time: "2026-02-27 14:22:09", user: "deploy-bot", action: "DEPLOY", resource: "expleo-api-v2.4.0", ip: "10.0.0.5", status: "success" },
  { time: "2026-02-27 13:58:41", user: "admin@expleo.cloud", action: "KEY_ROTATE", resource: "kms/prod-key-01", ip: "122.161.48.12", status: "success" },
  { time: "2026-02-27 13:30:00", user: "waf", action: "BLOCK", resource: "sql-injection attempt", ip: "92.204.54.14", status: "blocked" },
  { time: "2026-02-27 13:15:22", user: "dev@expleo.cloud", action: "WRITE", resource: "storage/staging-bucket", ip: "103.21.58.4", status: "success" },
  { time: "2026-02-27 12:44:18", user: "admin@expleo.cloud", action: "MFA_ENROLL", resource: "user/new-dev", ip: "122.161.48.12", status: "success" },
  { time: "2026-02-27 12:10:05", user: "unknown", action: "LOGIN", resource: "console", ip: "198.51.100.7", status: "failed" },
];

const statusIcon = (s: string) => {
  if (s === "success") return <CheckCircle size={12} className="text-green-400" />;
  if (s === "blocked") return <XCircle size={12} className="text-red-400" />;
  if (s === "failed") return <AlertTriangle size={12} className="text-yellow-400" />;
  return <Info size={12} className="text-blue-400" />;
};

const statusBadge = (s: string) => {
  if (s === "success") return <span className="badge-green">{s}</span>;
  if (s === "blocked") return <span className="badge-red">{s}</span>;
  if (s === "failed") return <span className="badge-yellow">{s}</span>;
  return <span className="badge-blue">{s}</span>;
};

export default function LogsPage() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const filtered = ALL_LOGS.filter(l => {
    const matchSearch = search === "" ||
      l.user.includes(search) || l.action.includes(search) ||
      l.resource.includes(search) || l.ip.includes(search);
    const matchFilter = filter === "all" || l.status === filter;
    return matchSearch && matchFilter;
  });

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Events (24h)", value: "24,812", color: "text-white" },
          { label: "Successful", value: "24,659", color: "text-green-400" },
          { label: "Blocked", value: "142", color: "text-red-400" },
          { label: "Failed Auth", value: "11", color: "text-yellow-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search user, action, resource, IP…"
            className="w-full bg-navy-900 border border-white/6 text-xs text-slate-300 placeholder-slate-700 rounded pl-8 pr-3 py-2 outline-none focus:border-gold-500/30 transition-colors"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {["all", "success", "blocked", "failed"].map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`text-xs px-3 py-1.5 rounded border transition-all capitalize ${
                filter === f
                  ? "bg-gold-500/10 border-gold-500/40 text-gold-400"
                  : "border-white/6 text-slate-600 hover:text-slate-400"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        <button className="btn-ghost ml-auto gap-1.5 text-xs">
          <Download size={12} /> Export CSV
        </button>
      </div>

      {/* Log table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["", "Timestamp", "User", "Action", "Resource", "Source IP", "Status"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((log, i) => (
                <tr key={i} className="border-b border-white/4 table-row">
                  <td className="pl-4 py-2.5">{statusIcon(log.status)}</td>
                  <td className="px-4 py-2.5 text-xs font-mono text-slate-500 whitespace-nowrap">{log.time}</td>
                  <td className="px-4 py-2.5 text-xs text-blue-400 font-mono">{log.user}</td>
                  <td className="px-4 py-2.5">
                    <span className="badge-gold">{log.action}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-400 max-w-[200px] truncate">{log.resource}</td>
                  <td className="px-4 py-2.5 text-xs font-mono text-slate-600">{log.ip}</td>
                  <td className="px-4 py-2.5">{statusBadge(log.status)}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-700">No matching log entries found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-white/5 flex items-center justify-between">
          <p className="text-xs text-slate-600">Showing {filtered.length} of {ALL_LOGS.length} entries</p>
          <p className="text-xs text-slate-700">Retained for 90 days · Export available in CSV / JSON / SIEM</p>
        </div>
      </div>
    </div>
  );
}
