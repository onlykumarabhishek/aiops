"use client";
import { useState } from "react";
import {
  ShieldCheck, ShieldAlert, CheckCircle, XCircle, AlertTriangle,
  Download, RefreshCw, ChevronDown, ChevronRight, FileText
} from "lucide-react";

type ControlStatus = "pass" | "fail" | "partial" | "na";

interface Control {
  id: string;
  title: string;
  description: string;
  status: ControlStatus;
  evidence?: string;
}

interface Framework {
  id: string;
  name: string;
  shortName: string;
  score: number;
  controls: Control[];
}

const FRAMEWORKS: Framework[] = [
  {
    id: "soc2",
    name: "SOC 2 Type II",
    shortName: "SOC 2",
    score: 91,
    controls: [
      { id: "CC6.1", title: "Logical and Physical Access Controls", description: "Access to systems restricted to authorised personnel.", status: "pass", evidence: "IAM policies enforced; MFA enabled on all admin accounts." },
      { id: "CC6.2", title: "Registered and Authorized Users", description: "User registration and de-provisioning processes exist.", status: "pass", evidence: "User lifecycle managed via RBAC module." },
      { id: "CC6.7", title: "Transmission and Disposal", description: "Data in transit encrypted using TLS 1.2+.", status: "pass", evidence: "All API endpoints enforce HTTPS; HSTS header present." },
      { id: "CC7.1", title: "System Monitoring", description: "Continuous monitoring of system components for anomalies.", status: "partial", evidence: "CloudWatch alerts active; SIEM integration pending." },
      { id: "CC7.2", title: "Incident Response", description: "Formal incident response plan documented and tested.", status: "partial", evidence: "Incident module operational; tabletop exercise not yet completed." },
      { id: "CC8.1", title: "Change Management", description: "Authorised changes deployed via documented process.", status: "pass", evidence: "CI/CD pipeline requires PR approval; audit log captures all deployments." },
      { id: "CC9.1", title: "Risk Mitigation — Vendors", description: "Third-party risk assessments performed annually.", status: "fail", evidence: "Annual vendor review not documented." },
    ],
  },
  {
    id: "iso27001",
    name: "ISO/IEC 27001:2022",
    shortName: "ISO 27001",
    score: 87,
    controls: [
      { id: "A.5.1", title: "Information Security Policies", description: "Policies for information security defined and approved.", status: "pass", evidence: "Security policies published in documentation portal." },
      { id: "A.6.1", title: "Internal Organization", description: "Security roles and responsibilities assigned.", status: "pass", evidence: "RBAC enforces separation of duties." },
      { id: "A.8.1", title: "Inventory of Assets", description: "Assets identified and inventory maintained.", status: "partial", evidence: "Cloud resources tracked via Cloud Integrations; on-prem inventory pending." },
      { id: "A.9.1", title: "Access Control Policy", description: "Least privilege access enforced.", status: "pass", evidence: "IAM policies apply minimum required permissions." },
      { id: "A.10.1", title: "Cryptographic Controls", description: "Encryption used to protect sensitive information.", status: "pass", evidence: "AES-256-CBC for credentials; TLS 1.2+ in transit." },
      { id: "A.12.1", title: "Operational Procedures", description: "Documented operating procedures for IT systems.", status: "pass", evidence: "Runbooks maintained in Documentation page." },
      { id: "A.16.1", title: "Incident Management", description: "Responsibilities and procedures for incident response.", status: "partial", evidence: "Incident tracking implemented; post-mortems process pending." },
      { id: "A.18.1", title: "Compliance with Legal Requirements", description: "Legal/regulatory requirements identified and addressed.", status: "fail", evidence: "GDPR data residency mapping not completed." },
    ],
  },
  {
    id: "cis",
    name: "CIS Controls v8",
    shortName: "CIS v8",
    score: 78,
    controls: [
      { id: "CIS-1", title: "Inventory and Control of Enterprise Assets", description: "Active management of all enterprise assets.", status: "partial", evidence: "Cloud assets tracked; endpoint inventory incomplete." },
      { id: "CIS-2", title: "Inventory and Control of Software Assets", description: "Only authorised software installed and operating.", status: "pass", evidence: "Container images scanned; only approved base images used." },
      { id: "CIS-3", title: "Data Protection", description: "Data identified, classified, secured, and retained.", status: "partial", evidence: "Data classification policy draft in review." },
      { id: "CIS-4", title: "Secure Configuration", description: "Secure configurations maintained for enterprise assets.", status: "pass", evidence: "IaC templates enforce hardened AMI/VMs; security groups reviewed." },
      { id: "CIS-5", title: "Account Management", description: "Manage user account lifecycle.", status: "pass", evidence: "RBAC module tracks all user accounts; inactive accounts reviewed." },
      { id: "CIS-6", title: "Access Control Management", description: "MFA and least privilege access enforced.", status: "pass", evidence: "MFA enforced on all admin accounts; IAM policies scoped." },
      { id: "CIS-8", title: "Audit Log Management", description: "Logs collected, managed, reviewed.", status: "pass", evidence: "AuditLog model captures all destructive API actions." },
      { id: "CIS-13", title: "Network Monitoring and Defense", description: "Operate processes and tooling for network defence.", status: "fail", evidence: "Network flow logs not yet centralised." },
    ],
  },
];

const STATUS_CONFIG: Record<ControlStatus, { label: string; icon: typeof CheckCircle; color: string; bg: string }> = {
  pass:    { label: "Pass",    icon: CheckCircle,   color: "text-green-400",  bg: "bg-green-400/10" },
  fail:    { label: "Fail",    icon: XCircle,       color: "text-red-400",    bg: "bg-red-400/10" },
  partial: { label: "Partial", icon: AlertTriangle, color: "text-yellow-400", bg: "bg-yellow-400/10" },
  na:      { label: "N/A",     icon: ShieldAlert,   color: "text-slate-500",  bg: "bg-slate-500/10" },
};

function ScoreRing({ score }: { score: number }) {
  const color = score >= 90 ? "#4ade80" : score >= 75 ? "#facc15" : "#f87171";
  const r = 28, circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  return (
    <svg width="72" height="72" viewBox="0 0 72 72">
      <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="6" />
      <circle cx="36" cy="36" r={r} fill="none" stroke={color} strokeWidth="6"
        strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
        transform="rotate(-90 36 36)" />
      <text x="36" y="40" textAnchor="middle" fill="white" fontSize="13" fontWeight="bold">{score}%</text>
    </svg>
  );
}

function FrameworkCard({ fw }: { fw: Framework }) {
  const [open, setOpen] = useState(false);
  const passing  = fw.controls.filter(c => c.status === "pass").length;
  const failing  = fw.controls.filter(c => c.status === "fail").length;
  const partial  = fw.controls.filter(c => c.status === "partial").length;

  return (
    <div className="card rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center gap-4 p-5 hover:bg-white/2 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        <ScoreRing score={fw.score} />
        <div className="flex-1">
          <p className="text-sm font-bold text-white">{fw.name}</p>
          <div className="flex gap-4 mt-1.5">
            <span className="text-xs text-green-400">{passing} passing</span>
            <span className="text-xs text-yellow-400">{partial} partial</span>
            <span className="text-xs text-red-400">{failing} failing</span>
          </div>
        </div>
        {open ? <ChevronDown size={14} className="text-slate-500" /> : <ChevronRight size={14} className="text-slate-500" />}
      </button>

      {open && (
        <div className="border-t border-white/5">
          {fw.controls.map(ctrl => {
            const cfg = STATUS_CONFIG[ctrl.status];
            const Icon = cfg.icon;
            return (
              <div key={ctrl.id} className="flex gap-4 px-5 py-4 border-b border-white/4 last:border-0">
                <div className={`mt-0.5 shrink-0 w-7 h-7 rounded flex items-center justify-center ${cfg.bg}`}>
                  <Icon size={13} className={cfg.color} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-slate-500">{ctrl.id}</span>
                    <span className="text-xs font-semibold text-white">{ctrl.title}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded ${cfg.bg} ${cfg.color} ml-auto`}>{cfg.label}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{ctrl.description}</p>
                  {ctrl.evidence && (
                    <p className="text-xs text-slate-500 mt-1 italic">Evidence: {ctrl.evidence}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function CompliancePage() {
  const overallScore = Math.round(FRAMEWORKS.reduce((s, f) => s + f.score, 0) / FRAMEWORKS.length);
  const totalControls = FRAMEWORKS.reduce((s, f) => s + f.controls.length, 0);
  const passingControls = FRAMEWORKS.reduce((s, f) => s + f.controls.filter(c => c.status === "pass").length, 0);
  const failingControls = FRAMEWORKS.reduce((s, f) => s + f.controls.filter(c => c.status === "fail").length, 0);

  function exportReport() {
    const lines: string[] = ["Expleo Cloud Platform — Compliance Report", `Generated: ${new Date().toISOString()}`, ""];
    FRAMEWORKS.forEach(fw => {
      lines.push(`## ${fw.name} — Score: ${fw.score}%`);
      fw.controls.forEach(c => {
        lines.push(`  [${c.status.toUpperCase().padEnd(7)}] ${c.id} — ${c.title}`);
        if (c.evidence) lines.push(`            Evidence: ${c.evidence}`);
      });
      lines.push("");
    });
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `expleo-compliance-${new Date().toISOString().slice(0, 10)}.txt`; a.click();
  }

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Compliance & Governance</h2>
          <p className="text-xs text-slate-600 mt-0.5">SOC 2 · ISO 27001 · CIS Controls — live posture assessment</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5" onClick={exportReport}>
            <Download size={12} /> Export Report
          </button>
          <button className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
            <RefreshCw size={12} /> Re-assess
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Overall Score",     value: `${overallScore}%`,        color: overallScore >= 85 ? "text-green-400" : "text-yellow-400" },
          { label: "Controls Passing",  value: `${passingControls}/${totalControls}`, color: "text-green-400" },
          { label: "Failing Controls",  value: `${failingControls}`,      color: failingControls > 0 ? "text-red-400" : "text-green-400" },
          { label: "Frameworks Tracked",value: `${FRAMEWORKS.length}`,    color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Framework breakdown */}
      <div className="flex flex-col gap-3">
        {FRAMEWORKS.map(fw => <FrameworkCard key={fw.id} fw={fw} />)}
      </div>

      {/* Remediation priorities */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2">
          <FileText size={13} className="text-gold-500" />
          <p className="text-sm font-semibold text-white">Top Remediation Priorities</p>
        </div>
        <div className="p-5 flex flex-col gap-3">
          {FRAMEWORKS.flatMap(fw => fw.controls.filter(c => c.status === "fail").map(c => ({ fw: fw.shortName, c }))).map(({ fw, c }) => (
            <div key={`${fw}-${c.id}`} className="flex items-start gap-3 p-3 rounded bg-red-400/5 border border-red-400/10">
              <XCircle size={13} className="text-red-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-white">{fw} · {c.id} — {c.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{c.evidence ?? c.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
