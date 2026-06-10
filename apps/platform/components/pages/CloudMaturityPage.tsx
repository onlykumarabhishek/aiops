"use client";
import { useState, useEffect, useCallback } from "react";
import {
  ClipboardList, Play, ChevronRight, CheckCircle2, XCircle, AlertTriangle,
  Minus, RefreshCw, Trash2, Eye, Building2, Clock, Shield, DollarSign,
  Activity, Settings2, Zap, Globe, BarChart3, FileText, ChevronDown, ChevronUp,
  TrendingUp, Award, AlertCircle
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Template {
  id: string; name: string; provider: string; category: string;
  duration: string; description: string; scope: string[];
  totalChecks: number;
  domains: { id: string; name: string; weight: number; checkCount: number }[];
}

interface Assessment {
  id: string; clientName: string; projectCode: string; provider: string;
  templateName: string; status: string; overallScore: number; overallLevel: string;
  domainScores: Record<string, number>; createdAt: string; completedAt: string | null;
}

interface Finding {
  id: string; domain: string; checkId: string; checkName: string;
  severity: string; status: string; currentState: string; expectedState: string;
  recommendation: string; effort: string; priority: number; resourceIds: string[];
}

interface AssessmentDetail extends Assessment {
  executiveSummary: string;
  recommendations: string[];
  findings: Finding[];
  templateId: string;
}

interface CloudAccount { id: string; name: string; provider: string; region: string; }

// ─── Constants ────────────────────────────────────────────────────────────────

const PROVIDER_LABELS: Record<string, string> = { aws: "AWS", azure: "Azure", gcp: "GCP", multi: "Multi-Cloud" };
const PROVIDER_COLORS: Record<string, string> = { aws: "text-orange-400", azure: "text-blue-400", gcp: "text-green-400", multi: "text-purple-400" };
const CATEGORY_LABELS: Record<string, string> = { "quick-scan": "Quick Scan", "full-assessment": "Full Assessment", "targeted": "Targeted" };
const CATEGORY_COLORS: Record<string, string> = { "quick-scan": "badge-green", "full-assessment": "badge-blue", "targeted": "badge-yellow" };
const LEVEL_COLORS: Record<string, string> = {
  "Optimised": "text-cyan-400", "Managed": "text-green-400",
  "Defined": "text-yellow-400", "Developing": "text-orange-400", "Initial": "text-red-400",
};
const SEVERITY_COLORS: Record<string, string> = {
  critical: "text-red-400 bg-red-400/10 border-red-400/20",
  high:     "text-orange-400 bg-orange-400/10 border-orange-400/20",
  medium:   "text-yellow-400 bg-yellow-400/10 border-yellow-400/20",
  low:      "text-blue-400 bg-blue-400/10 border-blue-400/20",
  info:     "text-slate-400 bg-slate-400/10 border-slate-400/20",
};
const DOMAIN_ICONS: Record<string, typeof Shield> = {
  // Maturity / WAR domains
  security: Shield, reliability: Activity, "cost-optimisation": DollarSign,
  "operational-excellence": Settings2, "performance-efficiency": Zap,
  sustainability: Globe, governance: ClipboardList, network: Globe,
  "data-protection": Shield, defender: Shield, cost: DollarSign,
  iam: Shield, logging: FileText, data: Shield, audit: FileText,
  identity: Shield, encryption: Shield,
  // WAR-specific
  performance: Zap, "network-security": Globe, detection: Eye,
  // FinOps domains
  visibility: BarChart3, "waste-elimination": Trash2, rightsizing: TrendingUp,
  commitments: Award, waste: Trash2,
  // Cloud Viability domains
  "business-case": DollarSign, "workload-suitability": ClipboardList,
  regulatory: FileText, "org-capability": Building2, risk: AlertTriangle,
  // Migration Readiness domains
  portfolio: ClipboardList, "landing-zone": Globe, "security-compliance": Shield,
  "people-process": Building2, tooling: Settings2,
};

// ─── Score ring component ─────────────────────────────────────────────────────

function ScoreRing({ score, level, size = 120 }: { score: number; level: string; size?: number }) {
  const r = (size / 2) - 10;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  const color = score >= 90 ? "#06b6d4" : score >= 75 ? "#22c55e" : score >= 55 ? "#eab308" : score >= 35 ? "#f97316" : "#ef4444";
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 1s ease" }} />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-2xl font-black text-white">{score}</span>
        <span className="text-[10px] font-semibold" style={{ color }}>{level}</span>
      </div>
    </div>
  );
}

// ─── Domain bar ───────────────────────────────────────────────────────────────

function DomainBar({ name, score }: { name: string; score: number }) {
  const color = score >= 75 ? "bg-green-500" : score >= 55 ? "bg-yellow-500" : score >= 35 ? "bg-orange-500" : "bg-red-500";
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-slate-400 capitalize">{name.replace(/-/g, " ")}</span>
        <span className="text-white font-semibold">{score}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

// ─── Template card ────────────────────────────────────────────────────────────

function TemplateCard({ template, selected, onSelect }: { template: Template; selected: boolean; onSelect: () => void }) {
  const DomainIcon = DOMAIN_ICONS[template.domains[0]?.id] ?? ClipboardList;
  return (
    <button
      onClick={onSelect}
      className={`text-left p-4 rounded-xl border transition-all duration-150 ${
        selected
          ? "border-gold-500/60 bg-gold-500/5 ring-1 ring-gold-500/20"
          : "border-white/6 bg-white/2 hover:border-white/12 hover:bg-white/4"
      }`}
    >
      <div className="flex items-start gap-3 mb-3">
        <div className={`p-2 rounded-lg bg-white/5 ${PROVIDER_COLORS[template.provider]}`}>
          <DomainIcon size={16} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white leading-tight">{template.name}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className={`text-[10px] font-bold uppercase tracking-wide ${PROVIDER_COLORS[template.provider]}`}>
              {PROVIDER_LABELS[template.provider]}
            </span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded border ${CATEGORY_COLORS[template.category]}`}>
              {CATEGORY_LABELS[template.category]}
            </span>
            <span className="text-[10px] text-slate-600 flex items-center gap-1">
              <Clock size={9} /> {template.duration}
            </span>
          </div>
        </div>
        {selected && <CheckCircle2 size={16} className="text-gold-500 shrink-0" />}
      </div>
      <p className="text-xs text-slate-500 line-clamp-2 mb-3">{template.description}</p>
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-600">{template.totalChecks} checks · {template.domains.length} domains</span>
        <div className="flex gap-1 flex-wrap">
          {template.scope.slice(0, 3).map(s => (
            <span key={s} className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-slate-500">{s}</span>
          ))}
          {template.scope.length > 3 && <span className="text-[9px] text-slate-600">+{template.scope.length - 3}</span>}
        </div>
      </div>
    </button>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function CloudMaturityPage() {
  const [view, setView] = useState<"list" | "new" | "detail">("list");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [accounts, setAccounts] = useState<CloudAccount[]>([]);
  const [detail, setDetail] = useState<AssessmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "findings" | "recommendations">("overview");
  const [filterSeverity, setFilterSeverity] = useState("all");
  const [filterDomain, setFilterDomain] = useState("all");
  const [expandedFinding, setExpandedFinding] = useState<string | null>(null);
  const [providerFilter, setProviderFilter] = useState("all");

  // Form state
  const [form, setForm] = useState({
    clientName: "", projectCode: "", templateId: "",
    accountId: "", region: "us-east-1",
  });
  // Provider-specific credential state
  const [creds, setCreds] = useState({
    // AWS
    accessKeyId: "", secretAccessKey: "", awsAccountId: "",
    // Azure
    tenantId: "", clientId: "", clientSecret: "", subscriptionId: "",
    // GCP
    gcpJson: "",
  });
  const [credError, setCredError] = useState("");

  const loadTemplates = useCallback(async () => {
    try {
      const r = await fetch("/api/assessments", { method: "OPTIONS" });
      const text = await r.text();
      if (!text) return;
      const d = JSON.parse(text);
      if (d.ok) setTemplates(d.templates);
    } catch { /* ignore transient errors */ }
  }, []);

  const loadAssessments = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/assessments");
      const text = await r.text();
      if (text) {
        const d = JSON.parse(text);
        if (d.ok) setAssessments(d.assessments);
      }
    } catch { /* ignore transient errors */ } finally {
      setLoading(false);
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    try {
      const r = await fetch("/api/accounts");
      const text = await r.text();
      if (!text) return;
      const d = JSON.parse(text);
      if (d.ok) setAccounts(d.accounts);
    } catch { /* ignore transient fetch/parse errors */ }
  }, []);

  useEffect(() => {
    loadTemplates();
    loadAssessments();
    loadAccounts();
  }, [loadTemplates, loadAssessments, loadAccounts]);

  // Poll running assessments (avoid shadowing the `running` state var)
  useEffect(() => {
    const inProgress = assessments.filter(a => a.status === "running");
    if (!inProgress.length) return;
    const interval = setInterval(loadAssessments, 5000);
    return () => clearInterval(interval);
  }, [assessments, loadAssessments]);

  const handleSelectTemplate = (t: Template) => {
    setSelectedTemplate(t);
    setForm(f => ({ ...f, templateId: t.id }));
  };

  const buildCredentials = (provider: string): Record<string, string> | null => {
    if (form.accountId) return null; // use existing account
    if (provider === "aws") {
      if (!creds.accessKeyId || !creds.secretAccessKey)
        return null;
      return { accessKeyId: creds.accessKeyId, secretAccessKey: creds.secretAccessKey };
    }
    if (provider === "azure") {
      if (!creds.tenantId || !creds.clientId || !creds.clientSecret || !creds.subscriptionId)
        return null;
      return { tenantId: creds.tenantId, clientId: creds.clientId, clientSecret: creds.clientSecret, subscriptionId: creds.subscriptionId };
    }
    if (provider === "gcp") {
      if (!creds.gcpJson) return null;
      try { JSON.parse(creds.gcpJson); } catch { return null; }
      return JSON.parse(creds.gcpJson);
    }
    return {}; // multi — simulation
  };

  const handleRunAssessment = async () => {
    if (!form.clientName || !form.templateId || !selectedTemplate) return;
    setCredError("");
    const provider = selectedTemplate.provider;
    const resolvedCreds = buildCredentials(provider);
    if (!form.accountId && provider !== "multi" && resolvedCreds === null) {
      setCredError("Please fill in all required client credentials below.");
      return;
    }
    setRunning(true);
    const payload: Record<string, unknown> = {
      clientName:  form.clientName,
      projectCode: form.projectCode,
      templateId:  form.templateId,
      region:      form.region,
    };
    if (form.accountId) payload.accountId = form.accountId;
    else if (resolvedCreds) payload.credentials = resolvedCreds;
    const r = await fetch("/api/assessments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const d = await r.json();
    setRunning(false);
    if (d.ok) {
      setView("list");
      setForm({ clientName: "", projectCode: "", templateId: "", accountId: "", region: "us-east-1" });
      setCreds({ accessKeyId: "", secretAccessKey: "", awsAccountId: "", tenantId: "", clientId: "", clientSecret: "", subscriptionId: "", gcpJson: "" });
      setSelectedTemplate(null);
      loadAssessments();
    } else {
      setCredError(d.error || "Failed to start assessment.");
    }
  };

  const openDetail = async (id: string) => {
    const r = await fetch(`/api/assessments/${id}`);
    const d = await r.json();
    if (d.ok) {
      setDetail(d.assessment);
      setView("detail");
      setActiveTab("overview");
    }
  };

  const deleteAssessment = async (id: string, clientName: string) => {
    if (!confirm(`Delete assessment for "${clientName}"? This cannot be undone.`)) return;
    await fetch(`/api/assessments/${id}`, { method: "DELETE" });
    loadAssessments();
    if (detail?.id === id) setView("list");
  };

  const filteredTemplates = providerFilter === "all" ? templates : templates.filter(t => t.provider === providerFilter || t.provider === "multi");

  // Clear selected template when provider filter changes and it no longer appears
  useEffect(() => {
    if (selectedTemplate && providerFilter !== "all" &&
        selectedTemplate.provider !== providerFilter && selectedTemplate.provider !== "multi") {
      setSelectedTemplate(null);
      setForm(f => ({ ...f, templateId: "" }));
    }
  }, [providerFilter, selectedTemplate]);

  // ── List view ──────────────────────────────────────────────────────────────
  if (view === "list") return (
    <div className="p-6 flex flex-col gap-5 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-white">Cloud Maturity Assessments</h1>
          <p className="text-xs text-slate-500 mt-0.5">Expleo expert-led assessments across AWS, Azure, and GCP</p>
        </div>
        <button onClick={() => setView("new")} className="btn-primary flex items-center gap-2 text-sm">
          <Play size={14} /> New Assessment
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Total Assessments", value: assessments.length, icon: ClipboardList, color: "text-blue-400" },
          { label: "Completed", value: assessments.filter(a => a.status === "completed").length, icon: CheckCircle2, color: "text-green-400" },
          { label: "Avg Score", value: assessments.filter(a => a.status === "completed").length ? Math.round(assessments.filter(a => a.status === "completed").reduce((s, a) => s + a.overallScore, 0) / assessments.filter(a => a.status === "completed").length) + "%" : "—", icon: BarChart3, color: "text-gold-500" },
          { label: "Critical Clients", value: assessments.filter(a => a.overallLevel === "Initial").length, icon: AlertCircle, color: "text-red-400" },
        ].map(s => (
          <div key={s.label} className="stat-card flex items-center gap-3">
            <s.icon size={18} className={s.color} />
            <div>
              <p className="text-xs text-slate-600">{s.label}</p>
              <p className="text-xl font-black text-white">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Assessments list */}
      <div className="card rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">Assessment History</p>
          <button onClick={loadAssessments} className="text-slate-500 hover:text-slate-300 transition-colors"><RefreshCw size={13} /></button>
        </div>
        {loading ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">Loading assessments…</div>
        ) : assessments.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <ClipboardList size={32} className="text-slate-700 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-400 mb-1">No assessments yet</p>
            <p className="text-xs text-slate-600 mb-4">Run your first cloud maturity assessment to get started</p>
            <button onClick={() => setView("new")} className="btn-primary text-xs">Start Assessment</button>
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Client / Project", "Template", "Provider", "Score", "Level", "Status", "Date", ""].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {assessments.map(a => (
                <tr key={a.id} className="border-b border-white/4 hover:bg-white/2 transition-colors">
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-white">{a.clientName}</p>
                    {a.projectCode && <p className="text-[10px] text-slate-500 font-mono">{a.projectCode}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400 max-w-[180px] truncate">{a.templateName}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-bold ${PROVIDER_COLORS[a.provider]}`}>{PROVIDER_LABELS[a.provider] ?? a.provider}</span>
                  </td>
                  <td className="px-4 py-3">
                    {a.status === "completed" ? (
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 rounded-full bg-white/5">
                          <div className="h-full rounded-full bg-gold-500" style={{ width: `${a.overallScore}%` }} />
                        </div>
                        <span className="text-xs font-bold text-white">{a.overallScore}%</span>
                      </div>
                    ) : <span className="text-xs text-slate-600">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold ${LEVEL_COLORS[a.overallLevel] ?? "text-slate-500"}`}>{a.overallLevel || "—"}</span>
                  </td>
                  <td className="px-4 py-3">
                    {a.status === "running" ? (
                      <span className="flex items-center gap-1 text-xs text-blue-400"><RefreshCw size={10} className="animate-spin" /> Running</span>
                    ) : a.status === "completed" ? (
                      <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle2 size={10} /> Complete</span>
                    ) : a.status === "failed" ? (
                      <span className="flex items-center gap-1 text-xs text-red-400"><XCircle size={10} /> Failed</span>
                    ) : (
                      <span className="text-xs text-slate-500">{a.status}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{new Date(a.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {a.status === "completed" && (
                        <button onClick={() => openDetail(a.id)} className="text-slate-500 hover:text-white transition-colors"><Eye size={13} /></button>
                      )}
                      <button onClick={() => deleteAssessment(a.id, a.clientName)} className="text-slate-600 hover:text-red-400 transition-colors"><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );

  // ── New assessment wizard ──────────────────────────────────────────────────
  if (view === "new") return (
    <div className="p-6 flex flex-col gap-5 overflow-y-auto h-full">
      <div className="flex items-center gap-3">
        <button onClick={() => setView("list")} className="text-slate-500 hover:text-white transition-colors text-xs flex items-center gap-1">
          ← Back
        </button>
        <ChevronRight size={12} className="text-slate-700" />
        <h1 className="text-base font-bold text-white">New Assessment</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: client info + credentials */}
        <div className="flex flex-col gap-4">
          <div className="card rounded-xl p-5">
            <p className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Building2 size={14} className="text-gold-500" /> Client Details</p>
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Client Name *</label>
                <input
                  className="input-field w-full text-sm"
                  placeholder="e.g. Acme Corporation"
                  value={form.clientName}
                  onChange={e => setForm(f => ({ ...f, clientName: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Project Code</label>
                <input
                  className="input-field w-full text-sm"
                  placeholder="e.g. ACME-CMA-2026-Q1"
                  value={form.projectCode}
                  onChange={e => setForm(f => ({ ...f, projectCode: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Region</label>
                <input
                  className="input-field w-full text-sm"
                  placeholder="us-east-1"
                  value={form.region}
                  onChange={e => setForm(f => ({ ...f, region: e.target.value }))}
                />
              </div>
            </div>
          </div>

          {/* Client Credentials — shown once a template is selected */}
          {selectedTemplate && (
            <div className="card rounded-xl p-5">
              <p className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <Shield size={14} className="text-blue-400" /> Client Cloud Credentials
              </p>
              <p className="text-[10px] text-slate-500 mb-4">
                Provide <strong>read-only</strong> credentials for the client environment.
                Credentials are used only for this assessment and are never stored.
              </p>

              {/* Option A: use a connected account */}
              {accounts.filter(a => a.provider === selectedTemplate.provider || selectedTemplate.provider === "multi").length > 0 && (
                <div className="mb-4">
                  <label className="text-xs text-slate-500 mb-1 block">Use connected account</label>
                  <select
                    className="input-field w-full text-sm"
                    value={form.accountId}
                    onChange={e => { setForm(f => ({ ...f, accountId: e.target.value })); setCredError(""); }}
                  >
                    <option value="">— Enter credentials manually below —</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>{a.name} ({a.provider.toUpperCase()} · {a.region})</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Option B: manual credentials — hidden if existing account selected */}
              {!form.accountId && selectedTemplate.provider === "aws" && (
                <div className="flex flex-col gap-3">
                  <div className="text-[10px] text-orange-400 bg-orange-400/8 border border-orange-400/20 rounded-lg px-3 py-2">
                    Required IAM permissions: <strong>SecurityAudit</strong> + <strong>ReadOnlyAccess</strong> (AWS managed policies)
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Access Key ID *</label>
                    <input className="input-field w-full text-sm font-mono" placeholder="AKIA…" value={creds.accessKeyId}
                      onChange={e => { setCreds(c => ({ ...c, accessKeyId: e.target.value })); setCredError(""); }} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Secret Access Key *</label>
                    <input type="password" className="input-field w-full text-sm font-mono" placeholder="••••••••••••••••••••••••••••••••••••••••" value={creds.secretAccessKey}
                      onChange={e => { setCreds(c => ({ ...c, secretAccessKey: e.target.value })); setCredError(""); }} />
                  </div>
                </div>
              )}

              {!form.accountId && selectedTemplate.provider === "azure" && (
                <div className="flex flex-col gap-3">
                  <div className="text-[10px] text-blue-400 bg-blue-400/8 border border-blue-400/20 rounded-lg px-3 py-2">
                    Required Azure RBAC: <strong>Reader</strong> + <strong>Security Reader</strong> + <strong>Cost Management Reader</strong>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Tenant ID *</label>
                    <input className="input-field w-full text-sm font-mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={creds.tenantId}
                      onChange={e => { setCreds(c => ({ ...c, tenantId: e.target.value })); setCredError(""); }} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Client ID (App Registration) *</label>
                    <input className="input-field w-full text-sm font-mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={creds.clientId}
                      onChange={e => { setCreds(c => ({ ...c, clientId: e.target.value })); setCredError(""); }} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Client Secret *</label>
                    <input type="password" className="input-field w-full text-sm font-mono" placeholder="••••••••••••••••••••••••" value={creds.clientSecret}
                      onChange={e => { setCreds(c => ({ ...c, clientSecret: e.target.value })); setCredError(""); }} />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Subscription ID *</label>
                    <input className="input-field w-full text-sm font-mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={creds.subscriptionId}
                      onChange={e => { setCreds(c => ({ ...c, subscriptionId: e.target.value })); setCredError(""); }} />
                  </div>
                </div>
              )}

              {!form.accountId && selectedTemplate.provider === "gcp" && (
                <div className="flex flex-col gap-3">
                  <div className="text-[10px] text-green-400 bg-green-400/8 border border-green-400/20 rounded-lg px-3 py-2">
                    Required GCP IAM roles: <strong>roles/viewer</strong> + <strong>roles/iam.securityReviewer</strong>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Service Account JSON *</label>
                    <textarea
                      className="input-field w-full text-xs font-mono resize-none"
                      rows={6}
                      placeholder={'{\n  "type": "service_account",\n  "project_id": "my-project",\n  "private_key_id": "…",\n  "client_email": "…"\n}'}
                      value={creds.gcpJson}
                      onChange={e => { setCreds(c => ({ ...c, gcpJson: e.target.value })); setCredError(""); }}
                    />
                    <p className="text-[10px] text-slate-600 mt-1">Paste the full service account JSON key file contents</p>
                  </div>
                </div>
              )}

              {!form.accountId && selectedTemplate.provider === "multi" && (
                <div className="text-xs text-slate-500 bg-purple-400/5 border border-purple-400/10 rounded-lg px-3 py-3">
                  Multi-cloud assessments run in simulation mode based on template heuristics.
                  No credentials required for governance gap analysis.
                </div>
              )}

              {credError && (
                <div className="mt-3 text-xs text-red-400 bg-red-400/8 border border-red-400/20 rounded-lg px-3 py-2 flex items-start gap-2">
                  <AlertCircle size={12} className="shrink-0 mt-0.5" /> {credError}
                </div>
              )}
            </div>
          )}

          {/* Summary */}
          {selectedTemplate && (
            <div className="card rounded-xl p-5 border border-gold-500/20 bg-gold-500/3">
              <p className="text-xs font-semibold text-gold-400 mb-3">Selected Template</p>
              <p className="text-sm font-bold text-white mb-1">{selectedTemplate.name}</p>
              <p className="text-xs text-slate-500 mb-3">{selectedTemplate.description}</p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div><span className="text-slate-600">Checks:</span> <span className="text-white font-semibold">{selectedTemplate.totalChecks}</span></div>
                <div><span className="text-slate-600">Duration:</span> <span className="text-white font-semibold">{selectedTemplate.duration}</span></div>
                <div><span className="text-slate-600">Provider:</span> <span className={`font-semibold ${PROVIDER_COLORS[selectedTemplate.provider]}`}>{PROVIDER_LABELS[selectedTemplate.provider]}</span></div>
                <div><span className="text-slate-600">Domains:</span> <span className="text-white font-semibold">{selectedTemplate.domains.length}</span></div>
              </div>
              <button
                onClick={handleRunAssessment}
                disabled={!form.clientName || !form.templateId || running}
                className="btn-primary w-full mt-4 flex items-center justify-center gap-2 text-sm disabled:opacity-40"
              >
                {running ? <><RefreshCw size={14} className="animate-spin" /> Running…</> : <><Play size={14} /> Run Assessment</>}
              </button>
            </div>
          )}
        </div>

        {/* Right: template grid */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <p className="text-sm font-semibold text-white">Select Template</p>
            <div className="flex gap-1 ml-auto">
              {["all", "aws", "azure", "gcp", "multi"].map(p => (
                <button
                  key={p}
                  onClick={() => setProviderFilter(p)}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                    providerFilter === p ? "border-gold-500/50 bg-gold-500/10 text-gold-400" : "border-white/6 text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {p === "all" ? "All" : PROVIDER_LABELS[p]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {filteredTemplates.map(t => (
              <TemplateCard
                key={t.id}
                template={t}
                selected={selectedTemplate?.id === t.id}
                onSelect={() => handleSelectTemplate(t)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  // ── Detail / Dashboard view ────────────────────────────────────────────────
  if (view === "detail" && detail) {
    const domains = Object.entries(detail.domainScores);
    const criticals = detail.findings.filter(f => f.severity === "critical" && f.status === "fail");
    const highs = detail.findings.filter(f => f.severity === "high" && f.status === "fail");
    const passes = detail.findings.filter(f => f.status === "pass");
    const uniqueDomains = Array.from(new Set(detail.findings.map(f => f.domain)));

    const filteredFindings = detail.findings.filter(f => {
      if (filterSeverity !== "all" && f.severity !== filterSeverity) return false;
      if (filterDomain !== "all" && f.domain !== filterDomain) return false;
      return true;
    });

    return (
      <div className="p-6 flex flex-col gap-5 overflow-y-auto h-full">
        {/* Header */}
        <div className="flex items-center gap-3 flex-wrap">
          <button onClick={() => setView("list")} className="text-slate-500 hover:text-white transition-colors text-xs flex items-center gap-1">← Back</button>
          <ChevronRight size={12} className="text-slate-700" />
          <span className="text-xs text-slate-500">{detail.clientName}</span>
          <ChevronRight size={12} className="text-slate-700" />
          <span className="text-xs text-white font-semibold">{detail.templateName}</span>
          <div className="ml-auto flex items-center gap-2">
            {detail.projectCode && <span className="text-xs font-mono text-slate-600 bg-white/5 px-2 py-1 rounded">{detail.projectCode}</span>}
            <button onClick={() => deleteAssessment(detail.id, detail.clientName)} className="text-slate-600 hover:text-red-400 transition-colors"><Trash2 size={13} /></button>
          </div>
        </div>

        {/* Score hero */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="card rounded-xl p-5 flex flex-col items-center justify-center gap-3">
            <ScoreRing score={Math.round(detail.overallScore)} level={detail.overallLevel} size={130} />
            <div className="text-center">
              <p className="text-xs text-slate-500">Overall Maturity</p>
              <p className={`text-sm font-bold ${LEVEL_COLORS[detail.overallLevel]}`}>{detail.overallLevel}</p>
            </div>
          </div>
          <div className="lg:col-span-3 card rounded-xl p-5 flex flex-col gap-3">
            <p className="text-sm font-semibold text-white flex items-center gap-2"><BarChart3 size={14} className="text-gold-500" /> Domain Breakdown</p>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2.5 flex-1">
              {domains.map(([id, score]) => <DomainBar key={id} name={id} score={Math.round(score)} />)}
            </div>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Critical Findings", value: criticals.length, color: "text-red-400", icon: XCircle },
            { label: "High Findings", value: highs.length, color: "text-orange-400", icon: AlertTriangle },
            { label: "Checks Passed", value: passes.length, color: "text-green-400", icon: CheckCircle2 },
            { label: "Total Checks", value: detail.findings.length, color: "text-blue-400", icon: ClipboardList },
          ].map(k => (
            <div key={k.label} className="stat-card flex items-center gap-3">
              <k.icon size={18} className={k.color} />
              <div>
                <p className="text-xs text-slate-600">{k.label}</p>
                <p className="text-xl font-black text-white">{k.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-white/5 pb-0">
          {(["overview", "findings", "recommendations"] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`text-xs px-4 py-2.5 font-semibold capitalize transition-colors border-b-2 -mb-px ${
                activeTab === tab ? "border-gold-500 text-white" : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Overview tab */}
        {activeTab === "overview" && (
          <div className="flex flex-col gap-4">
            {/* Executive summary */}
            {detail.executiveSummary && (
              <div className="card rounded-xl p-5">
                <p className="text-sm font-semibold text-white mb-3 flex items-center gap-2"><FileText size={14} className="text-gold-500" /> Executive Summary</p>
                <p className="text-sm text-slate-400 leading-relaxed">{detail.executiveSummary}</p>
              </div>
            )}
            {/* Top 5 critical/high findings quick view */}
            <div className="card rounded-xl p-5">
              <p className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><AlertCircle size={14} className="text-red-400" /> Priority Findings</p>
              <div className="flex flex-col gap-2">
                {detail.findings.filter(f => f.status === "fail").slice(0, 6).map(f => (
                  <div key={f.id} className={`flex items-start gap-3 p-3 rounded-lg border text-xs ${SEVERITY_COLORS[f.severity]}`}>
                    <span className="font-bold uppercase shrink-0">{f.severity}</span>
                    <div className="flex-1">
                      <p className="font-semibold text-white">{f.checkName}</p>
                      <p className="text-slate-400 mt-0.5 line-clamp-1">{f.currentState}</p>
                    </div>
                    <span className="shrink-0 text-slate-500 capitalize">{f.effort} effort</span>
                  </div>
                ))}
                {detail.findings.filter(f => f.status === "fail").length > 6 && (
                  <button onClick={() => setActiveTab("findings")} className="text-xs text-gold-400 hover:text-gold-300 text-center py-1">
                    View all {detail.findings.filter(f => f.status === "fail").length} findings →
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Findings tab */}
        {activeTab === "findings" && (
          <div className="flex flex-col gap-4">
            {/* Filters */}
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex gap-1">
                {["all", "critical", "high", "medium", "low"].map(s => (
                  <button key={s} onClick={() => setFilterSeverity(s)}
                    className={`text-xs px-2.5 py-1 rounded-lg border capitalize transition-colors ${
                      filterSeverity === s ? "border-gold-500/50 bg-gold-500/10 text-gold-400" : "border-white/6 text-slate-500 hover:text-slate-300"
                    }`}>{s}</button>
                ))}
              </div>
              <select
                className="input-field text-xs py-1"
                value={filterDomain}
                onChange={e => setFilterDomain(e.target.value)}
              >
                <option value="all">All domains</option>
                {uniqueDomains.map(d => <option key={d} value={d}>{d.replace(/-/g, " ")}</option>)}
              </select>
              <span className="text-xs text-slate-600 ml-auto">{filteredFindings.length} findings</span>
            </div>

            {/* Findings list */}
            <div className="flex flex-col gap-2">
              {filteredFindings.map(f => (
                <div key={f.id} className="card rounded-xl border border-white/5 overflow-hidden">
                  <button
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-white/2 transition-colors"
                    onClick={() => setExpandedFinding(expandedFinding === f.id ? null : f.id)}
                  >
                    {f.status === "pass"  && <CheckCircle2 size={14} className="text-green-400 shrink-0" />}
                    {f.status === "fail"  && <XCircle      size={14} className="text-red-400 shrink-0" />}
                    {f.status === "warn"  && <AlertTriangle size={14} className="text-yellow-400 shrink-0" />}
                    {f.status === "skip"  && <Minus         size={14} className="text-slate-600 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-white">{f.checkName}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border capitalize ${SEVERITY_COLORS[f.severity]}`}>{f.severity}</span>
                        <span className="text-[10px] text-slate-600 capitalize">{f.domain.replace(/-/g, " ")}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">{f.currentState}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] text-slate-600 capitalize">{f.effort} effort</span>
                      {expandedFinding === f.id ? <ChevronUp size={12} className="text-slate-500" /> : <ChevronDown size={12} className="text-slate-500" />}
                    </div>
                  </button>
                  {expandedFinding === f.id && (
                    <div className="px-4 pb-4 pt-1 border-t border-white/5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Current State</p>
                        <p className="text-xs text-slate-300">{f.currentState || "—"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Expected State</p>
                        <p className="text-xs text-slate-300">{f.expectedState || "—"}</p>
                      </div>
                      <div className="lg:col-span-2">
                        <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Recommendation</p>
                        <p className="text-xs text-slate-400">{f.recommendation || "—"}</p>
                      </div>
                      {f.resourceIds?.length > 0 && (
                        <div className="lg:col-span-2">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Affected Resources ({f.resourceIds.length})</p>
                          <div className="flex flex-wrap gap-1">
                            {f.resourceIds.slice(0, 8).map(r => <span key={r} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-slate-400">{r}</span>)}
                            {f.resourceIds.length > 8 && <span className="text-[10px] text-slate-600">+{f.resourceIds.length - 8} more</span>}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recommendations tab */}
        {activeTab === "recommendations" && (
          <div className="flex flex-col gap-3">
            <div className="card rounded-xl p-5">
              <p className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><TrendingUp size={14} className="text-gold-500" /> Prioritised Remediation Roadmap</p>
              <div className="flex flex-col gap-3">
                {detail.recommendations.map((rec, i) => {
                  const [tagPart, ...rest] = rec.split("] ");
                  const tag = tagPart.replace("[", "");
                  const text = rest.join("] ");
                  const severity = tag.toLowerCase() as string;
                  return (
                    <div key={i} className={`flex items-start gap-3 p-4 rounded-xl border ${SEVERITY_COLORS[severity] ?? "border-white/6 text-slate-400"}`}>
                      <span className="shrink-0 w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-black text-white">{i + 1}</span>
                      <div className="flex-1">
                        <span className={`text-[10px] font-bold uppercase mr-2 ${SEVERITY_COLORS[severity]?.split(" ")[0]}`}>{tag}</span>
                        <span className="text-xs text-slate-300">{text}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Effort matrix */}
            <div className="card rounded-xl p-5">
              <p className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Award size={14} className="text-blue-400" /> Quick Wins (Low Effort, High Severity)</p>
              <div className="flex flex-col gap-2">
                {detail.findings
                  .filter(f => f.status === "fail" && f.effort === "low" && ["critical", "high"].includes(f.severity))
                  .map(f => (
                    <div key={f.id} className="flex items-center gap-3 p-3 rounded-lg bg-green-400/5 border border-green-400/15">
                      <Zap size={12} className="text-green-400 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <span className="text-xs font-semibold text-white">{f.checkName}</span>
                        <p className="text-[11px] text-slate-500 mt-0.5">{f.recommendation}</p>
                      </div>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${SEVERITY_COLORS[f.severity]}`}>{f.severity}</span>
                    </div>
                  ))}
                {detail.findings.filter(f => f.status === "fail" && f.effort === "low" && ["critical", "high"].includes(f.severity)).length === 0 && (
                  <p className="text-xs text-slate-600">No low-effort critical/high findings — great posture!</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
}
