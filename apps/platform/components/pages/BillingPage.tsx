"use client";
import { useState, useEffect } from "react";
import { useCloud } from "@/context/CloudContext";
import {
  DollarSign, TrendingUp, TrendingDown, AlertTriangle,
  RefreshCw, Loader, Plus, Trash2, CheckCircle
} from "lucide-react";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend
} from "recharts";
import Modal, { ConfirmDialog } from "@/components/Modal";
import { safeJson } from "@/lib/safeFetch";

interface BudgetAlert {
  id: string;
  name: string;
  provider: string;
  limit: number;
  current: number;
  threshold: number;
}

const COLORS = ["#FF9900", "#0078D4", "#4285F4", "#34A853", "#EA4335", "#FBBC04", "#9B59B6", "#1ABC9C"];

const MOCK_MONTHLY = [
  { period: "2025-09", cost: 8420 },
  { period: "2025-10", cost: 9100 },
  { period: "2025-11", cost: 8750 },
  { period: "2025-12", cost: 10200 },
  { period: "2026-01", cost: 11400 },
  { period: "2026-02", cost: 13860 },
];

const MOCK_BY_SERVICE = [
  { service: "Amazon EC2", cost: 4210 },
  { service: "Azure Virtual Machines", cost: 3150 },
  { service: "GCP Vertex AI", cost: 2880 },
  { service: "Amazon RDS", cost: 1240 },
  { service: "Amazon S3", cost: 820 },
  { service: "Azure Blob Storage", cost: 610 },
  { service: "AWS Lambda", cost: 380 },
  { service: "Cloud Run", cost: 320 },
  { service: "CloudWatch", cost: 180 },
  { service: "Other", cost: 70 },
];

const SAVINGS_TIPS = [
  { title: "Reserved Instances", saving: "$1,240/mo", detail: "14 EC2 instances running on-demand — switch to 1yr Reserved for 40% savings.", provider: "AWS" },
  { title: "Rightsizing", saving: "$680/mo", detail: "6 instances over-provisioned. Downsize to next tier based on 30-day CPU < 20%.", provider: "AWS" },
  { title: "Azure Hybrid Benefit", saving: "$420/mo", detail: "Apply Windows Server licenses to 4 Azure VMs using existing licenses.", provider: "Azure" },
  { title: "GCP Committed Use", saving: "$890/mo", detail: "Commit 1yr on Vertex AI workloads for 37% discount vs on-demand.", provider: "GCP" },
  { title: "S3 Intelligent-Tiering", saving: "$210/mo", detail: "Move prod-backups bucket to Intelligent-Tiering — 65% of objects untouched >30d.", provider: "AWS" },
];

export default function BillingPage() {
  const { accounts } = useCloud();
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [liveData, setLiveData] = useState<Record<string, { monthly: {period:string;cost:number}[]; byService: {service:string;cost:number}[]; forecast: number | null }>>({});
  const [budgets, setBudgets] = useState<BudgetAlert[]>([
    { id: "b1", name: "AWS Monthly Cap", provider: "AWS", limit: 12000, current: 4830, threshold: 80 },
    { id: "b2", name: "Azure Enterprise", provider: "Azure", limit: 5000, current: 3150, threshold: 70 },
    { id: "b3", name: "GCP ML Platform", provider: "GCP", limit: 8000, current: 5880, threshold: 75 },
  ]);
  const [addBudgetOpen, setAddBudgetOpen] = useState(false);
  const [deleteBudget, setDeleteBudget] = useState<BudgetAlert | null>(null);
  const [budgetForm, setBudgetForm] = useState({ name: "", provider: "AWS", limit: 10000, threshold: 80 });

  const awsAccounts = accounts.filter(a => a.provider === "aws" && a.credentials.accessKeyId && a.credentials.secretAccessKey);

  const fetchBilling = async (accId: string) => {
    const acc = accounts.find(a => a.id === accId);
    if (!acc) return;
    setLoadingId(accId);
    try {
      const res = await fetch("/api/cloud/aws/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKeyId: acc.credentials.accessKeyId, secretAccessKey: acc.credentials.secretAccessKey }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      if (data.ok) setLiveData(prev => ({ ...prev, [accId]: data as { monthly: {period:string;cost:number}[]; byService: {service:string;cost:number}[]; forecast: number | null } }));
    } finally {
      setLoadingId(null);
    }
  };

  // Use mock data merged with any live data
  const allMonthly = Object.values(liveData).length > 0
    ? Object.values(liveData).flatMap(d => d.monthly)
    : MOCK_MONTHLY;

  const allServices = Object.values(liveData).length > 0
    ? Object.values(liveData).flatMap(d => d.byService)
    : MOCK_BY_SERVICE;

  const totalThisMonth = allServices.reduce((s, d) => s + d.cost, 0);
  const lastMonth = MOCK_MONTHLY[MOCK_MONTHLY.length - 2]?.cost ?? 0;
  const momChange = lastMonth > 0 ? (((totalThisMonth - lastMonth) / lastMonth) * 100).toFixed(1) : "0";
  const isUp = parseFloat(momChange) >= 0;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "MTD Spend", value: `$${totalThisMonth.toLocaleString()}`, sub: `${isUp ? "▲" : "▼"} ${Math.abs(parseFloat(momChange))}% vs last month`, warn: isUp },
          { label: "30-Day Forecast", value: `$${(totalThisMonth * 1.12).toLocaleString()}`, sub: "Based on current usage rate" },
          { label: "Budgets at Risk", value: budgets.filter(b => (b.current / b.limit) * 100 >= b.threshold).length.toString(), sub: "of " + budgets.length + " budgets configured", warn: true },
          { label: "Potential Savings", value: `$${SAVINGS_TIPS.reduce((s, t) => s + parseFloat(t.saving.replace(/[$,/mo]/g, "")), 0).toLocaleString()}/mo`, sub: `${SAVINGS_TIPS.length} recommendations` },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.warn ? "text-yellow-400" : "text-white"}`}>{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Live fetch buttons */}
      {awsAccounts.length > 0 && (
        <div className="flex items-center gap-3 flex-wrap">
          <p className="text-xs text-slate-600">Fetch live billing data:</p>
          {awsAccounts.map(acc => (
            <button key={acc.id} onClick={() => fetchBilling(acc.id)} disabled={loadingId === acc.id}
              className="btn-outline text-xs py-1.5 px-3 gap-1.5">
              {loadingId === acc.id ? <Loader size={11} className="animate-spin" /> : <RefreshCw size={11} />}
              {acc.name}
            </button>
          ))}
        </div>
      )}

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Monthly trend */}
        <div className="card rounded-lg p-4 lg:col-span-2">
          <p className="text-xs font-semibold text-white mb-4">Monthly Spend Trend</p>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={allMonthly}>
              <defs>
                <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C8962E" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#C8962E" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#475569" }} tickFormatter={v => v.slice(5)} />
              <YAxis tick={{ fontSize: 10, fill: "#475569" }} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
              <Tooltip formatter={(v: number) => [`$${v.toLocaleString()}`, "Cost"]} contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, fontSize: 11 }} />
              <Area type="monotone" dataKey="cost" stroke="#C8962E" strokeWidth={2} fill="url(#costGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Cost by provider pie */}
        <div className="card rounded-lg p-4">
          <p className="text-xs font-semibold text-white mb-4">By Provider</p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={[
                { name: "AWS", value: accounts.filter(a => a.provider === "aws").reduce((s, a) => s + parseFloat(a.resources.cost.replace(/[$,/mo]/g, "") || "0"), 0) },
                { name: "Azure", value: accounts.filter(a => a.provider === "azure").reduce((s, a) => s + parseFloat(a.resources.cost.replace(/[$,/mo]/g, "") || "0"), 0) },
                { name: "GCP", value: accounts.filter(a => a.provider === "gcp").reduce((s, a) => s + parseFloat(a.resources.cost.replace(/[$,/mo]/g, "") || "0"), 0) },
              ]} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={65} innerRadius={35}>
                {["#FF9900", "#0078D4", "#4285F4"].map((c, i) => <Cell key={i} fill={c} />)}
              </Pie>
              <Legend iconSize={8} iconType="circle" wrapperStyle={{ fontSize: 10, color: "#64748b" }} />
              <Tooltip formatter={(v: number) => `$${v.toLocaleString()}/mo`} contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top services bar chart */}
      <div className="card rounded-lg p-4">
        <p className="text-xs font-semibold text-white mb-4">Top Services by Cost (MTD)</p>
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={allServices.slice(0, 8)} layout="vertical">
            <XAxis type="number" tick={{ fontSize: 10, fill: "#475569" }} tickFormatter={v => `$${v}`} />
            <YAxis type="category" dataKey="service" tick={{ fontSize: 10, fill: "#475569" }} width={150} />
            <Tooltip formatter={(v: number) => [`$${v.toLocaleString()}`, "Cost"]} contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, fontSize: 11 }} />
            <Bar dataKey="cost" radius={[0, 4, 4, 0]}>
              {allServices.slice(0, 8).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Budgets + Savings row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Budget alerts */}
        <div className="card rounded-lg p-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs font-semibold text-white">Budget Alerts</p>
            <button onClick={() => setAddBudgetOpen(true)} className="btn-outline text-xs py-1 px-2.5"><Plus size={11} /> Add Budget</button>
          </div>
          <div className="flex flex-col gap-3">
            {budgets.map(b => {
              const pct = Math.round((b.current / b.limit) * 100);
              const over = pct >= b.threshold;
              return (
                <div key={b.id} className="p-3 rounded-lg bg-navy-950 border border-white/5">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {over ? <AlertTriangle size={12} className="text-yellow-400 shrink-0" /> : <CheckCircle size={12} className="text-green-400 shrink-0" />}
                      <p className="text-xs font-semibold text-white">{b.name}</p>
                      <span className="text-xs text-slate-600">{b.provider}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold ${over ? "text-yellow-400" : "text-green-400"}`}>{pct}%</span>
                      <button onClick={() => setDeleteBudget(b)} className="p-1 text-slate-700 hover:text-red-400 transition-colors"><Trash2 size={10} /></button>
                    </div>
                  </div>
                  <div className="h-1.5 bg-navy-900 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${over ? "bg-yellow-500" : "bg-green-500"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                  </div>
                  <div className="flex justify-between mt-1.5">
                    <span className="text-xs text-slate-700">${b.current.toLocaleString()} spent</span>
                    <span className="text-xs text-slate-700">limit: ${b.limit.toLocaleString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Savings recommendations */}
        <div className="card rounded-lg p-4">
          <p className="text-xs font-semibold text-white mb-4">Cost Optimisation Recommendations</p>
          <div className="flex flex-col gap-2">
            {SAVINGS_TIPS.map((tip, i) => (
              <div key={i} className="p-3 rounded-lg bg-navy-950 border border-white/5 flex items-start gap-3">
                <div className="mt-0.5">
                  {isUp ? <TrendingDown size={13} className="text-green-400" /> : <TrendingUp size={13} className="text-red-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-white">{tip.title}</p>
                    <span className="text-xs text-slate-600">{tip.provider}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{tip.detail}</p>
                </div>
                <span className="text-xs font-black text-green-400 shrink-0">+{tip.saving}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add budget modal */}
      <Modal open={addBudgetOpen} onClose={() => setAddBudgetOpen(false)} title="Add Budget Alert">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Budget Name</label>
            <input value={budgetForm.name} onChange={e => setBudgetForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. AWS Production Cap"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">Provider</label>
              <select value={budgetForm.provider} onChange={e => setBudgetForm(f => ({ ...f, provider: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option>AWS</option><option>Azure</option><option>GCP</option><option>All</option>
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Monthly Limit ($)</label>
              <input type="number" value={budgetForm.limit} onChange={e => setBudgetForm(f => ({ ...f, limit: +e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
          </div>
          <div>
            <label className="section-label block mb-1.5">Alert Threshold: {budgetForm.threshold}%</label>
            <input type="range" min={50} max={100} value={budgetForm.threshold} onChange={e => setBudgetForm(f => ({ ...f, threshold: +e.target.value }))}
              className="w-full accent-gold-500" />
            <div className="flex justify-between text-xs text-slate-700 mt-1"><span>50%</span><span>100%</span></div>
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setAddBudgetOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={() => {
              if (!budgetForm.name) return;
              setBudgets(prev => [...prev, { id: `b${Date.now()}`, ...budgetForm, current: 0 }]);
              setAddBudgetOpen(false);
            }} className="btn-primary">Create Budget</button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteBudget} onClose={() => setDeleteBudget(null)}
        onConfirm={() => { setBudgets(p => p.filter(b => b.id !== deleteBudget?.id)); setDeleteBudget(null); }}
        title="Delete Budget Alert" message={`Remove budget "${deleteBudget?.name}"?`} confirmLabel="Delete" danger />
    </div>
  );
}
