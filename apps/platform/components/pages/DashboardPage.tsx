"use client";
import { useState, useEffect } from "react";
import {
  Server, HardDrive, Shield, TrendingUp, TrendingDown,
  Activity, AlertTriangle, CheckCircle, Cloud, GitCompare,
  Siren, Heart, Loader
} from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar
} from "recharts";

const cpuData = [
  { t: "00:00", v: 32 }, { t: "04:00", v: 28 }, { t: "08:00", v: 55 },
  { t: "10:00", v: 72 }, { t: "12:00", v: 68 }, { t: "14:00", v: 81 },
  { t: "16:00", v: 74 }, { t: "18:00", v: 62 }, { t: "20:00", v: 48 },
  { t: "22:00", v: 41 }, { t: "Now", v: 58 },
];

const deployData = [
  { day: "Mon", deploys: 4 }, { day: "Tue", deploys: 7 }, { day: "Wed", deploys: 3 },
  { day: "Thu", deploys: 9 }, { day: "Fri", deploys: 12 }, { day: "Sat", deploys: 5 },
  { day: "Sun", deploys: 2 },
];

interface DashStats {
  connectedAccounts: number;
  totalAccounts: number;
  openIncidents: number;
  criticalIncidents: number;
  driftCount: number;
  totalCompute: number;
  totalStorage: number;
  activeHealingRules: number;
  triggeredBudgets: number;
}

interface AuditEntry {
  id: string;
  action: string;
  resourceType: string;
  outcome: string;
  time: string;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashStats | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then(text => {
        if (!text) return;
        const d = JSON.parse(text);
        if (d.ok) { setStats(d.stats); setAudit(d.recentAudit ?? []); }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const statCards = stats ? [
    { label: "Cloud Accounts",    value: `${stats.connectedAccounts}/${stats.totalAccounts}`, sub: "connected",              icon: Cloud,       trend: "", up: true },
    { label: "Compute Resources", value: String(stats.totalCompute),                          sub: "across all providers",    icon: Server,      trend: "", up: true },
    { label: "Open Incidents",    value: String(stats.openIncidents),                         sub: `${stats.criticalIncidents} critical`, icon: Siren, trend: "", up: stats.openIncidents === 0 },
    { label: "Config Drifts",     value: String(stats.driftCount),                            sub: "pending remediation",     icon: GitCompare,  trend: "", up: stats.driftCount === 0 },
    { label: "Healing Rules",     value: String(stats.activeHealingRules),                    sub: "active rules",            icon: Heart,       trend: "", up: true },
    { label: "Budget Alerts",     value: String(stats.triggeredBudgets),                      sub: "thresholds breached",     icon: Shield,      trend: "", up: stats.triggeredBudgets === 0 },
  ] : [];

  const activityItems = audit.length > 0
    ? audit.map(a => ({
        icon: a.outcome === "success" ? CheckCircle : AlertTriangle,
        color: a.outcome === "success" ? "text-green-400" : "text-red-400",
        msg: `${a.action} on ${a.resourceType}`,
        time: new Date(a.time).toLocaleTimeString(),
      }))
    : [
        { icon: CheckCircle, color: "text-green-400",  msg: "Deployment expleo-api-v2.4.1 succeeded",        time: "2m ago" },
        { icon: AlertTriangle, color: "text-yellow-400", msg: "High memory usage on prod-worker-03",          time: "8m ago" },
        { icon: CheckCircle, color: "text-green-400",  msg: "SSL certificate auto-renewed for expleo.cloud", time: "1h ago" },
        { icon: AlertTriangle, color: "text-red-400",   msg: "WAF blocked 142 suspicious requests",           time: "2h ago" },
      ];

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stat cards */}
      {loading ? (
        <div className="flex items-center gap-2 text-slate-600 text-sm">
          <Loader size={14} className="animate-spin" /> Loading live stats…
        </div>
      ) : (
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="stat-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500">{s.label}</p>
                <div className="w-7 h-7 rounded border border-white/6 flex items-center justify-center bg-navy-900">
                  <Icon size={13} className="text-gold-500" />
                </div>
              </div>
              <div>
                <p className="text-2xl font-black text-white">{s.value}</p>
                <p className="text-xs text-slate-600 mt-0.5">{s.sub}</p>
              </div>
              <div className={`flex items-center gap-1 text-xs font-semibold ${s.up ? "text-green-400" : "text-red-400"}`}>
                {s.up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* CPU chart */}
        <div className="lg:col-span-2 card rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-sm font-semibold text-white">CPU Utilisation</p>
              <p className="text-xs text-slate-600">Aggregate across all nodes — today</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Activity size={12} className="text-gold-500" />
              <span className="text-gold-400 text-xs font-bold">58%</span>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={cpuData}>
              <defs>
                <linearGradient id="cpuGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C8962E" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#C8962E" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="t" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} domain={[0, 100]} />
              <Tooltip
                contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(200,150,46,0.2)", borderRadius: 6, fontSize: 11 }}
                labelStyle={{ color: "#94A3B8" }}
                itemStyle={{ color: "#C8962E" }}
              />
              <Area type="monotone" dataKey="v" stroke="#C8962E" strokeWidth={1.5} fill="url(#cpuGrad)" name="CPU %" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Deploys chart */}
        <div className="card rounded-lg p-5">
          <p className="text-sm font-semibold text-white mb-1">Deployments</p>
          <p className="text-xs text-slate-600 mb-4">This week</p>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={deployData} barSize={14}>
              <XAxis dataKey="day" tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#334155", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(200,150,46,0.2)", borderRadius: 6, fontSize: 11 }}
                labelStyle={{ color: "#94A3B8" }}
                itemStyle={{ color: "#C8962E" }}
              />
              <Bar dataKey="deploys" fill="#C8962E" opacity={0.8} radius={[2, 2, 0, 0]} name="Deploys" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Activity feed */}
      <div className="card rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm font-semibold text-white">Recent Activity</p>
          {audit.length > 0 && <span className="text-xs text-slate-600">Live from audit log</span>}
        </div>
        <div className="flex flex-col divide-y divide-white/4">
          {activityItems.map((item, i) => {
            const Icon = item.icon;
            return (
              <div key={i} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <Icon size={13} className={`mt-0.5 shrink-0 ${item.color}`} />
                <p className="text-xs text-slate-400 flex-1">{item.msg}</p>
                <span className="text-xs text-slate-600 shrink-0">{item.time}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
