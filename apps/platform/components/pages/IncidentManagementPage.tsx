"use client";
import { useState, useEffect, useCallback } from "react";
import {
  Siren, Plus, Clock, CheckCircle, AlertTriangle, XCircle,
  ChevronDown, ChevronRight, Loader, Trash2, MessageSquare
} from "lucide-react";
import Modal from "@/components/Modal";
import { safeFetch } from "@/lib/safeFetch";

type Severity = "critical" | "high" | "medium" | "low";
type Status   = "open" | "investigating" | "mitigated" | "resolved";

interface TimelineEntry { ts: string; msg: string; by: string; }

interface Incident {
  id: string;
  title: string;
  severity: Severity;
  status: Status;
  affected: string;
  description: string;
  timeline: TimelineEntry[];
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const SEV_CONFIG: Record<Severity, { label: string; color: string; bg: string }> = {
  critical: { label: "Critical", color: "text-red-400",    bg: "bg-red-400/10" },
  high:     { label: "High",     color: "text-orange-400", bg: "bg-orange-400/10" },
  medium:   { label: "Medium",   color: "text-yellow-400", bg: "bg-yellow-400/10" },
  low:      { label: "Low",      color: "text-blue-400",   bg: "bg-blue-400/10" },
};

const STATUS_CONFIG: Record<Status, { label: string; color: string; icon: typeof CheckCircle }> = {
  open:          { label: "Open",          color: "text-red-400",    icon: XCircle },
  investigating: { label: "Investigating", color: "text-yellow-400", icon: AlertTriangle },
  mitigated:     { label: "Mitigated",     color: "text-blue-400",   icon: Clock },
  resolved:      { label: "Resolved",      color: "text-green-400",  icon: CheckCircle },
};

const STATUS_FLOW: Status[] = ["open", "investigating", "mitigated", "resolved"];

function IncidentCard({ incident, onUpdate, onDelete }: {
  incident: Incident;
  onUpdate: (id: string, patch: Partial<Incident> & { timelineEntry?: string }) => Promise<void>;
  onDelete: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const sev = SEV_CONFIG[incident.severity];
  const status = STATUS_CONFIG[incident.status];
  const StatusIcon = status.icon;

  const nextStatus = STATUS_FLOW[STATUS_FLOW.indexOf(incident.status) + 1] as Status | undefined;

  async function advance() {
    if (!nextStatus) return;
    setSaving(true);
    await onUpdate(incident.id, { status: nextStatus });
    setSaving(false);
  }

  async function addNote() {
    if (!note.trim()) return;
    setSaving(true);
    await onUpdate(incident.id, { timelineEntry: note });
    setNote("");
    setSaving(false);
  }

  const duration = incident.resolvedAt
    ? `${Math.round((new Date(incident.resolvedAt).getTime() - new Date(incident.createdAt).getTime()) / 60000)}m`
    : `${Math.round((Date.now() - new Date(incident.createdAt).getTime()) / 60000)}m ongoing`;

  return (
    <div className={`card rounded-lg overflow-hidden border-l-2 ${sev.color.replace("text-", "border-l-")}`}>
      <button className="w-full flex items-center gap-3 p-4 hover:bg-white/2 transition-colors text-left" onClick={() => setExpanded(e => !e)}>
        <div className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${sev.bg} ${sev.color}`}>{sev.label}</div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white truncate">{incident.title}</p>
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            <span className={`flex items-center gap-1 text-xs ${status.color}`}>
              <StatusIcon size={10} /> {status.label}
            </span>
            {incident.affected && <span className="text-xs text-slate-600">Affected: {incident.affected}</span>}
            <span className="text-xs text-slate-700">{duration}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {nextStatus && (
            <button
              onClick={e => { e.stopPropagation(); advance(); }}
              disabled={saving}
              className="btn-outline text-xs py-1 px-2"
            >
              → {STATUS_CONFIG[nextStatus].label}
            </button>
          )}
          <button onClick={e => { e.stopPropagation(); onDelete(incident.id); }} className="p-1 text-slate-700 hover:text-red-400 transition-colors">
            <Trash2 size={12} />
          </button>
          {expanded ? <ChevronDown size={13} className="text-slate-600" /> : <ChevronRight size={13} className="text-slate-600" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-white/5 p-4 space-y-4">
          {incident.description && (
            <p className="text-xs text-slate-400 leading-relaxed">{incident.description}</p>
          )}

          {/* Timeline */}
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-2">Timeline</p>
            <div className="relative pl-4 border-l border-white/8 space-y-2">
              {incident.timeline.map((entry, i) => (
                <div key={i} className="relative">
                  <div className="absolute -left-[17px] w-2 h-2 rounded-full bg-gold-500/60 top-1" />
                  <p className="text-xs text-slate-400">{entry.msg}</p>
                  <p className="text-xs text-slate-700 mt-0.5">{new Date(entry.ts).toLocaleString()} · {entry.by}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Add note */}
          {incident.status !== "resolved" && (
            <div className="flex gap-2">
              <input
                type="text"
                value={note}
                onChange={e => setNote(e.target.value)}
                onKeyDown={e => e.key === "Enter" && addNote()}
                placeholder="Add timeline note…"
                className="input-field flex-1 text-xs py-1.5"
              />
              <button onClick={addNote} disabled={saving || !note.trim()} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1">
                {saving ? <Loader size={11} className="animate-spin" /> : <MessageSquare size={11} />} Add
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function IncidentManagementPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [filter, setFilter] = useState<"active" | "resolved" | "all">("active");
  const [form, setForm] = useState({ title: "", severity: "medium" as Severity, affected: "", description: "" });
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await safeFetch<{ ok: boolean; incidents: Incident[] }>("/api/incidents");
      if (data.ok) setIncidents(data.incidents);
    } catch (_e) { /* silently ignore auth/network errors */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function create() {
    if (!form.title.trim()) return;
    setCreating(true);
    try {
      const data = await safeFetch<{ ok: boolean; incident: Incident }>("/api/incidents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      if (data.ok) {
        setIncidents(prev => [data.incident, ...prev]);
        setForm({ title: "", severity: "medium", affected: "", description: "" });
        setShowCreate(false);
      }
    } catch (_e) { /* silently ignore */ }
    setCreating(false);
  }

  async function update(id: string, patch: Partial<Incident> & { timelineEntry?: string }) {
    try {
      const data = await safeFetch<{ ok: boolean; incident: Incident }>("/api/incidents", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch }) });
      if (data.ok) setIncidents(prev => prev.map(i => i.id === id ? { ...i, ...data.incident } : i));
    } catch (_e) { /* silently ignore */ }
  }

  async function remove(id: string) {
    await fetch("/api/incidents", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setIncidents(prev => prev.filter(i => i.id !== id));
  }

  const active   = incidents.filter(i => i.status !== "resolved");
  const resolved = incidents.filter(i => i.status === "resolved");
  const displayed = filter === "active" ? active : filter === "resolved" ? resolved : incidents;

  const mttr = resolved.length > 0
    ? Math.round(resolved.reduce((s, i) => {
        if (!i.resolvedAt) return s;
        return s + (new Date(i.resolvedAt).getTime() - new Date(i.createdAt).getTime()) / 60000;
      }, 0) / resolved.length)
    : null;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Siren size={18} className="text-gold-500" /> Incident Management
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Track, triage, and resolve infrastructure incidents</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
          <Plus size={12} /> New Incident
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Active",    value: active.length,                                                          color: active.length > 0 ? "text-red-400" : "text-green-400" },
          { label: "Critical",  value: active.filter(i => i.severity === "critical").length,                   color: "text-red-400" },
          { label: "Resolved",  value: resolved.length,                                                        color: "text-green-400" },
          { label: "MTTR",      value: mttr !== null ? `${mttr}m` : "—",                                       color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filter */}
      <div className="flex gap-1">
        {(["active", "all", "resolved"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`text-xs px-3 py-1.5 rounded capitalize transition-colors ${filter === f ? "bg-gold-500/10 text-gold-400 font-semibold" : "text-slate-600 hover:text-slate-400"}`}>
            {f === "active" ? `Active (${active.length})` : f === "all" ? `All (${incidents.length})` : `Resolved (${resolved.length})`}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center gap-2 text-slate-600 text-sm"><Loader size={14} className="animate-spin" /> Loading…</div>
      ) : displayed.length === 0 ? (
        <div className="card rounded-lg p-8 text-center">
          <CheckCircle size={32} className="text-green-400/50 mx-auto mb-3" />
          <p className="text-sm text-slate-500">{filter === "active" ? "No active incidents — all systems operational." : "No incidents found."}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {displayed.map(i => <IncidentCard key={i.id} incident={i} onUpdate={update} onDelete={remove} />)}
        </div>
      )}

      {/* Create modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Incident">
        <div className="flex flex-col gap-4 p-1">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Title *</label>
            <input className="input-field w-full" placeholder="Brief description of the incident" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Severity</label>
              <select className="input-field w-full" value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value as Severity }))}>
                {(["critical", "high", "medium", "low"] as Severity[]).map(s => <option key={s} value={s}>{SEV_CONFIG[s].label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Affected Component</label>
              <input className="input-field w-full" placeholder="e.g. prod-api, RDS cluster" value={form.affected} onChange={e => setForm(f => ({ ...f, affected: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Description</label>
            <textarea className="input-field w-full h-20 resize-none" placeholder="What happened? Initial assessment…" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowCreate(false)} className="btn-outline text-xs py-1.5 px-4">Cancel</button>
            <button onClick={create} disabled={creating || !form.title.trim()} className="btn-primary text-xs py-1.5 px-4 flex items-center gap-1.5">
              {creating ? <Loader size={11} className="animate-spin" /> : <Plus size={11} />} Create
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
