"use client";
import { useState, useEffect, useCallback } from "react";
import {
  CalendarClock, Plus, Trash2, Play, Pause, RefreshCw,
  CheckCircle, XCircle, Clock, AlertTriangle
} from "lucide-react";

interface SchedulerJob {
  id:         string;
  name:       string;
  jobType:    string;
  schedule:   string;
  enabled:    boolean;
  lastRun:    string | null;
  nextRun:    string | null;
  lastStatus: string;
  lastOutput: string;
  config:     string;
  createdAt:  string;
}

const JOB_TYPE_LABELS: Record<string, string> = {
  drift_scan:      "Drift Detection",
  anomaly_detect:  "Anomaly Detection",
  health_check:    "Health Check",
  security_audit:  "Security Audit",
  cost_optimize:   "Cost Optimization",
  tag_compliance:  "Tag Compliance",
};

const SCHEDULE_PRESETS = [
  { label: "Every 15 min", value: "*/15 * * * *" },
  { label: "Hourly",       value: "0 * * * *"    },
  { label: "Every 6 hrs",  value: "0 */6 * * *"  },
  { label: "Daily",        value: "0 0 * * *"    },
  { label: "Weekly",       value: "0 0 * * 1"    },
];

const STATUS_CONFIG: Record<string, { icon: typeof CheckCircle; color: string; label: string }> = {
  pending: { icon: Clock,        color: "text-slate-500",  label: "Pending"  },
  running: { icon: RefreshCw,    color: "text-blue-400",   label: "Running"  },
  success: { icon: CheckCircle,  color: "text-green-400",  label: "Success"  },
  error:   { icon: XCircle,      color: "text-red-400",    label: "Error"    },
  warning: { icon: AlertTriangle,color: "text-yellow-400", label: "Warning"  },
};

function StatusIcon({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  return <Icon size={13} className={cfg.color} />;
}

export default function SchedulerPage() {
  const [jobs,    setJobs]    = useState<SchedulerJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating,setCreating]= useState(false);
  const [form,    setForm]    = useState({ name: "", jobType: "health_check", schedule: "0 0 * * *", enabled: true });

  const load = useCallback(() => {
    setLoading(true);
    fetch("/api/scheduler")
      .then(r => r.json())
      .then(d => { if (d.ok) setJobs(d.jobs ?? []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createJob() {
    if (!form.name.trim()) return;
    const res = await fetch("/api/scheduler", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(form),
    });
    const data = await res.json();
    if (data.ok) { setCreating(false); setForm({ name: "", jobType: "health_check", schedule: "0 0 * * *", enabled: true }); load(); }
  }

  async function toggleJob(job: SchedulerJob) {
    await fetch("/api/scheduler", {
      method:  "PATCH",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ id: job.id, enabled: !job.enabled }),
    });
    load();
  }

  async function deleteJob(id: string) {
    await fetch(`/api/scheduler?id=${id}`, { method: "DELETE" });
    load();
  }

  const enabled  = jobs.filter(j => j.enabled).length;
  const lastError = jobs.filter(j => j.lastStatus === "error").length;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <CalendarClock size={18} className="text-gold-500" /> Automation Scheduler
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Schedule recurring cloud scans and audits</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5">
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button onClick={() => setCreating(true)} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
            <Plus size={12} /> New Job
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Jobs",    value: jobs.length,                        color: "text-white"       },
          { label: "Active",        value: enabled,                            color: "text-green-400"   },
          { label: "Disabled",      value: jobs.length - enabled,              color: "text-slate-500"   },
          { label: "Errors (last)", value: lastError,                          color: lastError > 0 ? "text-red-400" : "text-green-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Create modal */}
      {creating && (
        <div className="card rounded-lg p-5 border border-gold-500/20">
          <p className="text-sm font-semibold text-white mb-4">Create New Scheduled Job</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-600 block mb-1">Job Name</label>
              <input
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Nightly Security Audit"
                className="w-full bg-navy-900 border border-white/8 text-xs text-white rounded px-3 py-2 outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600 block mb-1">Job Type</label>
              <select
                value={form.jobType}
                onChange={e => setForm(f => ({ ...f, jobType: e.target.value }))}
                className="w-full bg-navy-900 border border-white/8 text-xs text-white rounded px-3 py-2 outline-none"
              >
                {Object.entries(JOB_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 block mb-1">Schedule (Cron)</label>
              <div className="flex gap-2">
                <input
                  value={form.schedule}
                  onChange={e => setForm(f => ({ ...f, schedule: e.target.value }))}
                  className="flex-1 bg-navy-900 border border-white/8 text-xs text-white font-mono rounded px-3 py-2 outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {SCHEDULE_PRESETS.map(p => (
                  <button
                    key={p.value}
                    onClick={() => setForm(f => ({ ...f, schedule: p.value }))}
                    className={`text-xs px-2 py-0.5 rounded border transition-colors ${form.schedule === p.value ? "border-gold-500/40 text-gold-400 bg-gold-500/5" : "border-white/8 text-slate-600 hover:text-slate-400"}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <input
                type="checkbox"
                id="enabled"
                checked={form.enabled}
                onChange={e => setForm(f => ({ ...f, enabled: e.target.checked }))}
                className="accent-gold-500"
              />
              <label htmlFor="enabled" className="text-xs text-slate-400">Enable immediately</label>
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <button onClick={createJob} className="btn-primary text-xs py-1.5 px-4">Create Job</button>
            <button onClick={() => setCreating(false)} className="btn-outline text-xs py-1.5 px-4">Cancel</button>
          </div>
        </div>
      )}

      {/* Jobs list */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5">
          <p className="text-sm font-semibold text-white">Scheduled Jobs</p>
        </div>
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading jobs…</p>
        ) : jobs.length === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">No scheduled jobs. Click <strong>New Job</strong> to create automated scans.</p>
        ) : (
          <div className="divide-y divide-white/4">
            {jobs.map(job => (
              <div key={job.id} className="flex items-center gap-4 px-5 py-4 hover:bg-white/2 transition-colors">
                <div className="flex items-center gap-2 w-6">
                  <StatusIcon status={job.lastStatus} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-semibold text-white">{job.name}</p>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-white/5 text-slate-500">
                      {JOB_TYPE_LABELS[job.jobType] ?? job.jobType}
                    </span>
                    {!job.enabled && <span className="badge-yellow">Disabled</span>}
                  </div>
                  <div className="flex items-center gap-4 mt-1">
                    <p className="text-xs text-slate-600 font-mono">{job.schedule}</p>
                    {job.lastRun && (
                      <p className="text-xs text-slate-600">Last: {new Date(job.lastRun).toLocaleString()}</p>
                    )}
                    {job.nextRun && job.enabled && (
                      <p className="text-xs text-slate-600">Next: {new Date(job.nextRun).toLocaleString()}</p>
                    )}
                  </div>
                  {job.lastOutput && job.lastStatus === "error" && (
                    <p className="text-xs text-red-400/70 mt-1 truncate max-w-lg">{job.lastOutput}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => toggleJob(job)}
                    title={job.enabled ? "Disable" : "Enable"}
                    className="p-1.5 rounded hover:bg-white/5 transition-colors text-slate-500 hover:text-white"
                  >
                    {job.enabled ? <Pause size={13} /> : <Play size={13} />}
                  </button>
                  <button
                    onClick={() => deleteJob(job.id)}
                    className="p-1.5 rounded hover:bg-red-400/10 transition-colors text-slate-600 hover:text-red-400"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Schedule reference */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5">
          <p className="text-sm font-semibold text-white">Cron Reference</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-px bg-white/4">
          {[
            { expr: "*/15 * * * *", desc: "Every 15 minutes" },
            { expr: "0 * * * *",    desc: "Every hour"       },
            { expr: "0 */6 * * *",  desc: "Every 6 hours"   },
            { expr: "0 0 * * *",    desc: "Daily at midnight"},
            { expr: "0 0 * * 1",    desc: "Weekly (Monday)"  },
          ].map(r => (
            <div key={r.expr} className="bg-navy-950 p-4">
              <p className="text-xs font-mono text-gold-400">{r.expr}</p>
              <p className="text-xs text-slate-600 mt-1">{r.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
