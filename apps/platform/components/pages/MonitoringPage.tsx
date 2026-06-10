"use client";
import { useState, useEffect, useRef } from "react";
import { useCloud } from "@/context/CloudContext";
import {
  Activity, RefreshCw, Loader, AlertTriangle, CheckCircle,
  XCircle, Clock, Wifi, WifiOff, ChevronDown, ChevronRight
} from "lucide-react";
import {
  LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, Legend
} from "recharts";
import { safeJson } from "@/lib/safeFetch";

interface UptimeCheck {
  id: string;
  name: string;
  url: string;
  status: "up" | "down" | "degraded";
  latency: number;
  uptime: string;
  lastChecked: string;
}

interface Incident {
  id: string;
  title: string;
  severity: "critical" | "high" | "medium" | "low";
  status: "open" | "resolved";
  time: string;
  duration: string;
  affected: string;
}

const UPTIME_CHECKS: UptimeCheck[] = [
  { id: "u1", name: "API Gateway (prod)", url: "https://api.expleo.cloud/health", status: "up", latency: 42, uptime: "99.98%", lastChecked: "10s ago" },
  { id: "u2", name: "Web App (prod)", url: "https://app.expleo.cloud", status: "up", latency: 88, uptime: "99.95%", lastChecked: "10s ago" },
  { id: "u3", name: "Auth Service", url: "https://auth.expleo.cloud", status: "up", latency: 31, uptime: "100%", lastChecked: "10s ago" },
  { id: "u4", name: "ML Inference API", url: "https://ml.expleo.cloud/v1/predict", status: "degraded", latency: 1840, uptime: "99.12%", lastChecked: "10s ago" },
  { id: "u5", name: "Database (replica)", url: "db-replica.internal", status: "up", latency: 12, uptime: "99.99%", lastChecked: "10s ago" },
  { id: "u6", name: "CDN Edge", url: "https://cdn.expleo.cloud", status: "down", latency: 0, uptime: "97.82%", lastChecked: "2m ago" },
];

const INCIDENTS: Incident[] = [
  { id: "i1", title: "ML Inference API elevated latency", severity: "high", status: "open", time: "12m ago", duration: "12m", affected: "ML Inference API" },
  { id: "i2", title: "CDN Edge node failure in ap-south-1b", severity: "critical", status: "open", time: "2m ago", duration: "2m", affected: "CDN Edge" },
  { id: "i3", title: "EC2 instance prod-worker-03 CPU spike", severity: "medium", status: "resolved", time: "3h ago", duration: "14m", affected: "prod-worker-03" },
  { id: "i4", title: "RDS connection pool exhausted", severity: "high", status: "resolved", time: "1d ago", duration: "6m", affected: "prod-db-01" },
  { id: "i5", title: "Lambda cold start degradation", severity: "low", status: "resolved", time: "2d ago", duration: "22m", affected: "payment-handler" },
];

const SEV_COLORS: Record<Incident["severity"], string> = {
  critical: "badge-red", high: "text-orange-400 text-xs font-semibold px-2 py-0.5 rounded bg-orange-400/10",
  medium: "badge-yellow", low: "badge-blue"
};

function generateMetricSeries(base: number, variance: number, points = 20) {
  return Array.from({ length: points }, (_, i) => ({
    t: `${i}m`,
    v: Math.max(0, base + (Math.random() - 0.5) * variance * 2),
  }));
}

export default function MonitoringPage() {
  const { accounts } = useCloud();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<Record<string, { cpu: { instanceId: string; datapoints: {time: Date|undefined; avg: number; max: number}[] }[] }>>({});
  const [selectedInstance, setSelectedInstance] = useState<string | null>(null);
  const [logGroupName, setLogGroupName] = useState("");
  const [logGroups, setLogGroups] = useState<{ name: string; storedBytes: number; retentionDays: number }[]>([]);
  const [logEvents, setLogEvents] = useState<{ timestamp: number; message: string; stream: string }[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [filterPattern, setFilterPattern] = useState("");
  const [expandedSection, setExpandedSection] = useState<string>("uptime");

  // Mock rolling metric data
  const [cpuData, setCpuData] = useState(() => generateMetricSeries(45, 20));
  const [memData, setMemData] = useState(() => generateMetricSeries(62, 15));
  const [netData, setNetData] = useState(() => generateMetricSeries(120, 80));

  // Simulate live metrics rolling updates
  useEffect(() => {
    const id = setInterval(() => {
      setCpuData(prev => [...prev.slice(1), { t: "now", v: Math.max(0, Math.min(100, (prev.at(-1)?.v ?? 45) + (Math.random() - 0.5) * 12)) }]);
      setMemData(prev => [...prev.slice(1), { t: "now", v: Math.max(0, Math.min(100, (prev.at(-1)?.v ?? 62) + (Math.random() - 0.5) * 6)) }]);
      setNetData(prev => [...prev.slice(1), { t: "now", v: Math.max(0, (prev.at(-1)?.v ?? 120) + (Math.random() - 0.5) * 60) }]);
    }, 2000);
    return () => clearInterval(id);
  }, []);

  const awsAccounts = accounts.filter(a => a.provider === "aws" && a.credentials.accessKeyId && a.credentials.secretAccessKey);

  const fetchMetrics = async (accId: string) => {
    const acc = accounts.find(a => a.id === accId);
    if (!acc) return;
    const ec2List = (acc.liveData?.ec2 as { id: string }[] | undefined) ?? [];
    const instanceIds = ec2List.slice(0, 5).map(i => i.id).filter(Boolean);
    setLoadingId(accId);
    try {
      const res = await fetch("/api/cloud/aws/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKeyId: acc.credentials.accessKeyId, secretAccessKey: acc.credentials.secretAccessKey, region: acc.credentials.region ?? "us-east-1", instanceIds }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      if (data.ok) setLiveMetrics(prev => ({ ...prev, [accId]: data }));
    } finally { setLoadingId(null); }
  };

  const fetchLogGroups = async () => {
    if (!awsAccounts[0]) return;
    const acc = awsAccounts[0];
    setLogLoading(true);
    try {
      const res = await fetch("/api/cloud/aws/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKeyId: acc.credentials.accessKeyId, secretAccessKey: acc.credentials.secretAccessKey }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      if (data.ok) setLogGroups(data.logGroups ?? []);
    } finally { setLogLoading(false); }
  };

  const fetchLogs = async () => {
    if (!awsAccounts[0] || !logGroupName) return;
    const acc = awsAccounts[0];
    setLogLoading(true);
    try {
      const res = await fetch("/api/cloud/aws/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKeyId: acc.credentials.accessKeyId, secretAccessKey: acc.credentials.secretAccessKey, logGroupName, filterPattern }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      if (data.ok) setLogEvents(data.events ?? []);
    } finally { setLogLoading(false); }
  };

  const lastCpu = cpuData.at(-1)?.v ?? 0;
  const lastMem = memData.at(-1)?.v ?? 0;
  const lastNet = netData.at(-1)?.v ?? 0;

  const toggle = (s: string) => setExpandedSection(prev => prev === s ? "" : s);

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Summary stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Services Up", value: `${UPTIME_CHECKS.filter(u => u.status === "up").length}/${UPTIME_CHECKS.length}`, color: "text-green-400" },
          { label: "Open Incidents", value: INCIDENTS.filter(i => i.status === "open").length.toString(), color: "text-red-400" },
          { label: "Avg CPU", value: `${lastCpu.toFixed(1)}%`, color: lastCpu > 80 ? "text-red-400" : lastCpu > 60 ? "text-yellow-400" : "text-green-400" },
          { label: "Avg Memory", value: `${lastMem.toFixed(1)}%`, color: lastMem > 85 ? "text-red-400" : "text-white" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Live metric charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[
          { label: "CPU Utilisation %", data: cpuData, color: "#C8962E", val: lastCpu },
          { label: "Memory Usage %", data: memData, color: "#4285F4", val: lastMem },
          { label: "Network I/O (MB/s)", data: netData, color: "#34A853", val: lastNet },
        ].map(m => (
          <div key={m.label} className="card rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-white">{m.label}</p>
              <span className="text-sm font-black" style={{ color: m.color }}>{m.val.toFixed(1)}</span>
            </div>
            <ResponsiveContainer width="100%" height={100}>
              <AreaChart data={m.data}>
                <defs>
                  <linearGradient id={`grad-${m.label}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={m.color} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={m.color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="t" hide />
                <YAxis hide domain={[0, m.label.includes("Network") ? "auto" : 100]} />
                <Tooltip formatter={(v: number) => [v.toFixed(1), m.label]} contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, fontSize: 11 }} />
                <Area type="monotone" dataKey="v" stroke={m.color} strokeWidth={1.5} fill={`url(#grad-${m.label})`} dot={false} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ))}
      </div>

      {/* Live CloudWatch fetch */}
      {awsAccounts.length > 0 && (
        <div className="card rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-white">Live CloudWatch Metrics</p>
            <div className="flex gap-2">
              {awsAccounts.map(acc => (
                <button key={acc.id} onClick={() => fetchMetrics(acc.id)} disabled={loadingId === acc.id} className="btn-outline text-xs py-1 px-2.5 gap-1.5">
                  {loadingId === acc.id ? <Loader size={11} className="animate-spin" /> : <RefreshCw size={11} />}
                  {acc.name}
                </button>
              ))}
            </div>
          </div>
          {Object.entries(liveMetrics).map(([accId, data]) => (
            <div key={accId} className="space-y-3">
              {(data.cpu ?? []).map(inst => (
                inst.datapoints.length > 0 && (
                  <div key={inst.instanceId}>
                    <p className="text-xs text-slate-600 mb-1 font-mono">{inst.instanceId} — CPU Utilisation</p>
                    <ResponsiveContainer width="100%" height={80}>
                      <LineChart data={inst.datapoints}>
                        <XAxis dataKey="time" hide />
                        <YAxis domain={[0, 100]} hide />
                        <Tooltip formatter={(v: number) => [`${v}%`, "CPU Avg"]} contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, fontSize: 11 }} />
                        <Line type="monotone" dataKey="avg" stroke="#FF9900" strokeWidth={1.5} dot={false} />
                        <Line type="monotone" dataKey="max" stroke="#FF990060" strokeWidth={1} dot={false} strokeDasharray="4 2" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )
              ))}
            </div>
          ))}
          {Object.keys(liveMetrics).length === 0 && (
            <p className="text-xs text-slate-700 italic">Click an account above to fetch real CloudWatch CPU data. Requires EC2 instances to be synced first.</p>
          )}
        </div>
      )}

      {/* Uptime checks */}
      <div className="card rounded-lg overflow-hidden">
        <button onClick={() => toggle("uptime")} className="flex items-center justify-between w-full p-4 hover:bg-white/[0.01] transition-colors">
          <p className="text-xs font-semibold text-white flex items-center gap-2"><Wifi size={13} className="text-green-400" /> Uptime Checks</p>
          {expandedSection === "uptime" ? <ChevronDown size={13} className="text-slate-600" /> : <ChevronRight size={13} className="text-slate-600" />}
        </button>
        {expandedSection === "uptime" && (
          <table className="w-full">
            <thead><tr className="border-t border-white/5">{["Service", "URL", "Status", "Latency", "Uptime", "Last Checked"].map(h => <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-2">{h}</th>)}</tr></thead>
            <tbody>
              {UPTIME_CHECKS.map(u => (
                <tr key={u.id} className="border-t border-white/4 table-row">
                  <td className="px-5 py-3 text-xs font-semibold text-white">{u.name}</td>
                  <td className="px-5 py-3 text-xs font-mono text-blue-400/70 truncate max-w-[200px]">{u.url}</td>
                  <td className="px-5 py-3">
                    <span className={u.status === "up" ? "badge-green" : u.status === "degraded" ? "badge-yellow" : "badge-red"}>
                      {u.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400">{u.latency > 0 ? `${u.latency}ms` : "—"}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{u.uptime}</td>
                  <td className="px-5 py-3 text-xs text-slate-600">{u.lastChecked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Incident timeline */}
      <div className="card rounded-lg overflow-hidden">
        <button onClick={() => toggle("incidents")} className="flex items-center justify-between w-full p-4 hover:bg-white/[0.01] transition-colors">
          <p className="text-xs font-semibold text-white flex items-center gap-2">
            <AlertTriangle size={13} className="text-yellow-400" /> Incident Timeline
            {INCIDENTS.filter(i => i.status === "open").length > 0 && (
              <span className="badge-red">{INCIDENTS.filter(i => i.status === "open").length} open</span>
            )}
          </p>
          {expandedSection === "incidents" ? <ChevronDown size={13} className="text-slate-600" /> : <ChevronRight size={13} className="text-slate-600" />}
        </button>
        {expandedSection === "incidents" && (
          <div className="px-5 pb-4 space-y-3">
            {INCIDENTS.map(inc => (
              <div key={inc.id} className={`p-3 rounded-lg border flex items-start gap-3 ${inc.status === "open" ? "border-red-500/20 bg-red-500/5" : "border-white/5 bg-navy-950"}`}>
                <div className="mt-0.5 shrink-0">
                  {inc.status === "open" ? <XCircle size={13} className="text-red-400" /> : <CheckCircle size={13} className="text-green-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-semibold text-white">{inc.title}</p>
                    <span className={SEV_COLORS[inc.severity]}>{inc.severity}</span>
                    <span className={inc.status === "open" ? "badge-red" : "badge-green"}>{inc.status}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">Affected: {inc.affected} · Duration: {inc.duration} · {inc.time}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* CloudWatch Logs */}
      {awsAccounts.length > 0 && (
        <div className="card rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-white">CloudWatch Log Viewer</p>
            <button onClick={fetchLogGroups} disabled={logLoading} className="btn-outline text-xs py-1 px-2.5 gap-1.5">
              {logLoading ? <Loader size={11} className="animate-spin" /> : <RefreshCw size={11} />}
              Load Log Groups
            </button>
          </div>
          <div className="flex gap-2 mb-3 flex-wrap">
            {logGroups.length > 0 ? (
              <select value={logGroupName} onChange={e => setLogGroupName(e.target.value)}
                className="flex-1 bg-navy-950 border border-white/8 text-white text-xs rounded-lg px-3 py-2 outline-none">
                <option value="">Select log group…</option>
                {logGroups.map(g => <option key={g.name} value={g.name ?? ""}>{g.name}</option>)}
              </select>
            ) : (
              <input value={logGroupName} onChange={e => setLogGroupName(e.target.value)} placeholder="Log group name (e.g. /aws/lambda/my-fn)"
                className="flex-1 bg-navy-950 border border-white/8 text-white text-xs rounded-lg px-3 py-2 outline-none focus:border-gold-500/30 transition-colors font-mono" />
            )}
            <input value={filterPattern} onChange={e => setFilterPattern(e.target.value)} placeholder="Filter pattern (optional)"
              className="w-48 bg-navy-950 border border-white/8 text-white text-xs rounded-lg px-3 py-2 outline-none focus:border-gold-500/30 transition-colors font-mono" />
            <button onClick={fetchLogs} disabled={!logGroupName || logLoading} className="btn-primary text-xs py-2 px-3">
              {logLoading ? <Loader size={11} className="animate-spin" /> : "Fetch Logs"}
            </button>
          </div>
          {logEvents.length > 0 ? (
            <div className="bg-navy-950 rounded-lg border border-white/5 max-h-64 overflow-y-auto font-mono text-xs p-3 space-y-1">
              {logEvents.map((e, i) => (
                <div key={i} className="flex gap-3">
                  <span className="text-slate-700 shrink-0">{new Date(e.timestamp).toLocaleTimeString()}</span>
                  <span className="text-slate-400">{e.message}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-700 italic">Select a log group and click Fetch Logs to view real CloudWatch logs.</p>
          )}
        </div>
      )}
    </div>
  );
}
