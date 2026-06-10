"use client";
import { useState } from "react";
import { Plus, Trash2, Bell, CheckCircle, AlertTriangle, XCircle, Edit2 } from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";

type Severity = "critical" | "high" | "medium" | "low";
type AlertStatus = "active" | "acknowledged" | "resolved";

interface Alert {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  status: AlertStatus;
  source: string;
  time: string;
}

const INIT_ALERTS: Alert[] = [
  { id: "a1", title: "High Memory Usage", description: "prod-worker-03 memory usage exceeded 92% for 10+ minutes.", severity: "high", status: "active", source: "Compute Monitor", time: "8m ago" },
  { id: "a2", title: "WAF: SQL Injection Blocked", description: "142 SQL injection attempts blocked from IP 92.204.54.14.", severity: "medium", status: "active", source: "WAF", time: "2h ago" },
  { id: "a3", title: "Failed Login Attempts", description: "11 failed login attempts from 3 distinct IPs in 5 minutes.", severity: "high", status: "acknowledged", source: "Auth Monitor", time: "3h ago" },
  { id: "a4", title: "SSL Certificate Expiry", description: "Certificate for api.expleo.cloud expires in 14 days.", severity: "medium", status: "active", source: "Certificate Manager", time: "1d ago" },
  { id: "a5", title: "Disk Usage Warning", description: "prod-db-vol-01 at 78% capacity.", severity: "low", status: "acknowledged", source: "Storage Monitor", time: "2d ago" },
  { id: "a6", title: "Port Scan Detected", description: "Sequential port scan detected from 45.33.32.156.", severity: "high", status: "resolved", source: "IDS", time: "2d ago" },
];

const severityBadge = (s: Severity) => {
  const map = { critical: "badge-red", high: "badge-yellow", medium: "badge-blue", low: "text-xs text-slate-500 border border-white/8 px-2 py-0.5 rounded" };
  return <span className={map[s]}>{s}</span>;
};

const statusIcon = (s: AlertStatus) => {
  if (s === "active") return <Bell size={12} className="text-yellow-400" />;
  if (s === "acknowledged") return <AlertTriangle size={12} className="text-blue-400" />;
  return <CheckCircle size={12} className="text-green-400" />;
};

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];
const SOURCES = ["Compute Monitor", "WAF", "Auth Monitor", "Certificate Manager", "Storage Monitor", "IDS", "Network Monitor"];

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>(INIT_ALERTS);
  const [addOpen, setAddOpen] = useState(false);
  const [editAlert, setEditAlert] = useState<Alert | null>(null);
  const [deleteAlert, setDeleteAlert] = useState<Alert | null>(null);
  const [filter, setFilter] = useState<"all" | AlertStatus>("all");

  const [form, setForm] = useState<{ title: string; description: string; severity: Severity; source: string }>({
    title: "", description: "", severity: "medium", source: "Compute Monitor"
  });

  const handleAdd = () => {
    if (!form.title) return;
    setAlerts(prev => [{
      id: `a${Date.now()}`, ...form, status: "active", time: "Just now"
    }, ...prev]);
    setForm({ title: "", description: "", severity: "medium", source: "Compute Monitor" });
    setAddOpen(false);
  };

  const handleEdit = () => {
    if (!editAlert) return;
    setAlerts(prev => prev.map(a => a.id === editAlert.id ? editAlert : a));
    setEditAlert(null);
  };

  const acknowledge = (id: string) => setAlerts(prev => prev.map(a => a.id === id ? { ...a, status: "acknowledged" } : a));
  const resolve = (id: string) => setAlerts(prev => prev.map(a => a.id === id ? { ...a, status: "resolved" } : a));

  const filtered = filter === "all" ? alerts : alerts.filter(a => a.status === filter);

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Alerts", value: alerts.length.toString(), color: "text-white" },
          { label: "Active", value: alerts.filter(a => a.status === "active").length.toString(), color: "text-yellow-400" },
          { label: "Critical / High", value: alerts.filter(a => a.severity === "critical" || a.severity === "high").length.toString(), color: "text-red-400" },
          { label: "Resolved", value: alerts.filter(a => a.status === "resolved").length.toString(), color: "text-green-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        {(["all", "active", "acknowledged", "resolved"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`text-xs px-3 py-1.5 rounded border capitalize transition-all ${filter === f ? "bg-gold-500/10 border-gold-500/40 text-gold-400" : "border-white/6 text-slate-600 hover:text-slate-400"}`}>
            {f}
          </button>
        ))}
        <button onClick={() => setAddOpen(true)} className="btn-primary ml-auto">
          <Plus size={12} /> New Alert Rule
        </button>
      </div>

      {/* Alerts list */}
      <div className="card rounded-lg overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {["", "Alert", "Source", "Severity", "Status", "Time", "Actions"].map(h => (
                <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(alert => (
              <tr key={alert.id} className="border-b border-white/4 table-row">
                <td className="pl-5 py-3">{statusIcon(alert.status)}</td>
                <td className="px-5 py-3">
                  <p className="text-xs font-semibold text-white">{alert.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5 max-w-xs truncate">{alert.description}</p>
                </td>
                <td className="px-5 py-3 text-xs text-slate-500">{alert.source}</td>
                <td className="px-5 py-3">{severityBadge(alert.severity)}</td>
                <td className="px-5 py-3">
                  <span className={alert.status === "active" ? "badge-yellow" : alert.status === "acknowledged" ? "badge-blue" : "badge-green"}>
                    {alert.status}
                  </span>
                </td>
                <td className="px-5 py-3 text-xs text-slate-600">{alert.time}</td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-1.5">
                    {alert.status === "active" && (
                      <button onClick={() => acknowledge(alert.id)}
                        className="text-xs px-2 py-1 rounded border border-blue-500/30 text-blue-400 hover:bg-blue-500/10 transition-colors">
                        Ack
                      </button>
                    )}
                    {alert.status !== "resolved" && (
                      <button onClick={() => resolve(alert.id)}
                        className="text-xs px-2 py-1 rounded border border-green-500/30 text-green-400 hover:bg-green-500/10 transition-colors">
                        Resolve
                      </button>
                    )}
                    <button onClick={() => setEditAlert({ ...alert })} className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors"><Edit2 size={11} /></button>
                    <button onClick={() => setDeleteAlert(alert)} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors"><Trash2 size={11} /></button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-8 text-center text-xs text-slate-700">No alerts matching this filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Create Alert Rule">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Alert Title</label>
            <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Description</label>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors resize-none" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">Severity</label>
              <select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value as Severity }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {SEVERITIES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Source</label>
              <select value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {SOURCES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button onClick={() => setAddOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAdd} className="btn-primary">Create Alert</button>
          </div>
        </div>
      </Modal>

      {/* Edit modal */}
      <Modal open={!!editAlert} onClose={() => setEditAlert(null)} title="Edit Alert">
        {editAlert && (
          <div className="flex flex-col gap-4">
            <div>
              <label className="section-label block mb-1.5">Title</label>
              <input value={editAlert.title} onChange={e => setEditAlert(a => a ? { ...a, title: e.target.value } : a)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="section-label block mb-1.5">Severity</label>
                <select value={editAlert.severity} onChange={e => setEditAlert(a => a ? { ...a, severity: e.target.value as Severity } : a)}
                  className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                  {SEVERITIES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="section-label block mb-1.5">Status</label>
                <select value={editAlert.status} onChange={e => setEditAlert(a => a ? { ...a, status: e.target.value as AlertStatus } : a)}
                  className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                  {["active", "acknowledged", "resolved"].map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button onClick={() => setEditAlert(null)} className="btn-ghost">Cancel</button>
              <button onClick={handleEdit} className="btn-primary">Save</button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteAlert} onClose={() => setDeleteAlert(null)} onConfirm={() => {
          setAlerts(prev => prev.filter(a => a.id !== deleteAlert?.id));
          setDeleteAlert(null);
        }}
        title="Delete Alert" message={`Delete alert "${deleteAlert?.title}"? This cannot be undone.`}
        confirmLabel="Delete" danger
      />
    </div>
  );
}
