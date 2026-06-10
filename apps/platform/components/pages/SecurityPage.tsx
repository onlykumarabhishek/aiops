"use client";
import { useState } from "react";
import {
  Shield, Users, Smartphone, Lock, Network,
  ScrollText, Globe, Key, Bell, CheckCircle, XCircle, ToggleLeft, ToggleRight
} from "lucide-react";

const features = [
  {
    icon: Users, label: "Role Based Access Control", status: "enabled",
    description: "Assign precise permissions based on user roles. 14 roles active.",
    detail: "3 admins · 8 developers · 3 read-only",
  },
  {
    icon: Smartphone, label: "Multi-Factor Authentication", status: "enabled",
    description: "Extra layer of protection for all user accounts.",
    detail: "100% of admin accounts enrolled",
  },
  {
    icon: Lock, label: "Secure Boot", status: "enabled",
    description: "Only trusted, signed software loads at boot time.",
    detail: "Verified on all 24 compute nodes",
  },
  {
    icon: Network, label: "Virtual Private Cloud", status: "enabled",
    description: "Fully isolated private network for your resources.",
    detail: "VPC: 10.0.0.0/16 · 4 subnets",
  },
  {
    icon: ScrollText, label: "Access Logs", status: "enabled",
    description: "Full audit trail of all access events.",
    detail: "Retained 90 days · 24,812 events today",
  },
  {
    icon: Globe, label: "Web Application Firewall", status: "enabled",
    description: "Protects against OWASP Top 10 and DDoS.",
    detail: "142 requests blocked today",
  },
  {
    icon: Shield, label: "Security Groups", status: "enabled",
    description: "Fine-grained inbound/outbound network rules.",
    detail: "8 groups · 64 rules active",
  },
  {
    icon: Key, label: "Key Management", status: "enabled",
    description: "Centralised encryption key lifecycle management.",
    detail: "12 keys · next rotation in 14d",
  },
  {
    icon: Bell, label: "Real Time Alerts", status: "enabled",
    description: "Instant notification on anomalous security events.",
    detail: "7 alerts in last 24h · 0 critical",
  },
];

const securityGroups = [
  { name: "sg-prod-web", desc: "Production web tier", rules: 6, instances: 3 },
  { name: "sg-prod-api", desc: "API gateway layer", rules: 4, instances: 5 },
  { name: "sg-prod-db", desc: "Database cluster", rules: 3, instances: 2 },
  { name: "sg-staging", desc: "Staging environment", rules: 8, instances: 4 },
];

export default function SecurityPage() {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const isEnabled = (label: string) =>
    toggled[label] !== undefined ? toggled[label] : true;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Score card */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Security Score", value: "94/100", color: "text-green-400" },
          { label: "Active Threats", value: "0", color: "text-green-400" },
          { label: "WAF Blocks (24h)", value: "142", color: "text-yellow-400" },
          { label: "Compliance", value: "SOC 2 · ISO 27001", color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-lg font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Feature toggles */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5">
          <p className="text-sm font-semibold text-white">Zero Trust Security Controls</p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-px bg-white/4">
          {features.map((f) => {
            const Icon = f.icon;
            const on = isEnabled(f.label);
            return (
              <div key={f.label} className="bg-navy-950 p-5 flex gap-4">
                <div className={`w-9 h-9 rounded border flex items-center justify-center shrink-0 ${on ? "border-gold-500/30 bg-gold-500/5" : "border-white/6 bg-navy-900"}`}>
                  <Icon size={15} className={on ? "text-gold-500" : "text-slate-600"} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-semibold text-white truncate">{f.label}</p>
                    <button
                      onClick={() => setToggled(t => ({ ...t, [f.label]: !on }))}
                      className="ml-2 shrink-0"
                    >
                      {on
                        ? <ToggleRight size={20} className="text-gold-500" />
                        : <ToggleLeft size={20} className="text-slate-600" />
                      }
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{f.description}</p>
                  <p className="text-xs text-slate-700 mt-1">{f.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Security groups table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">Security Groups</p>
          <button className="btn-outline text-xs py-1.5 px-3">+ New Group</button>
        </div>
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {["Group Name", "Description", "Rules", "Instances", "Status"].map(h => (
                <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {securityGroups.map(g => (
              <tr key={g.name} className="border-b border-white/4 table-row">
                <td className="px-5 py-3 text-xs font-mono text-blue-400">{g.name}</td>
                <td className="px-5 py-3 text-xs text-slate-400">{g.desc}</td>
                <td className="px-5 py-3 text-xs text-slate-400">{g.rules}</td>
                <td className="px-5 py-3 text-xs text-slate-400">{g.instances}</td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle size={12} className="text-green-400" />
                    <span className="text-xs text-green-400">Active</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
