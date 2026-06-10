"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  MessageSquare, X, Send, Trash2, Sparkles, User,
  AlertTriangle, GitCompare, DollarSign, Cloud,
  Users, ScrollText, Zap, TrendingUp, Shield,
  Activity, ChevronRight, Bot, ArrowRight,
  CheckCircle2, Circle, RefreshCw, Key,
  BarChart3, Server, Bell, Lock, Settings,
  Plus, Cpu, Database, Volume2, VolumeX, Mic,
} from "lucide-react";
import { useVoice } from "./useVoice";

// ─── Types ───────────────────────────────────────────────────────────────────
interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  data?: unknown;
  action?: string | null;
  createdAt: string;
}
interface ChatPanelProps { onNavigate?: (page: string) => void; }

// ─── Markdown renderer ───────────────────────────────────────────────────────
function Md({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <span className="leading-relaxed">
      {lines.map((line, li) => {
        const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g);
        return (
          <span key={li}>
            {parts.map((p, pi) => {
              if (p.startsWith("**") && p.endsWith("**"))
                return <strong key={pi} className="font-semibold text-white">{p.slice(2,-2)}</strong>;
              if (p.startsWith("`") && p.endsWith("`"))
                return <code key={pi} className="px-1.5 py-0.5 rounded bg-white/10 text-[#C8962E] text-xs font-mono">{p.slice(1,-1)}</code>;
              if (p.startsWith("_") && p.endsWith("_"))
                return <em key={pi} className="italic text-white/70">{p.slice(1,-1)}</em>;
              return <span key={pi}>{p}</span>;
            })}
            {li < lines.length - 1 && <br />}
          </span>
        );
      })}
    </span>
  );
}

// ─── Badge helpers ───────────────────────────────────────────────────────────
function SeverityBadge({ s }: { s: string }) {
  const m: Record<string,string> = {
    critical: "bg-red-500/15 text-red-300 border-red-500/25",
    high:     "bg-orange-500/15 text-orange-300 border-orange-500/25",
    medium:   "bg-amber-500/15 text-amber-300 border-amber-500/25",
    low:      "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    info:     "bg-sky-500/15 text-sky-300 border-sky-500/25",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${m[s] ?? m.info}`}>
      {s}
    </span>
  );
}
function StatusBadge({ s }: { s: string }) {
  const m: Record<string,string> = {
    open:         "bg-red-500/15 text-red-300 border-red-500/25",
    investigating:"bg-amber-500/15 text-amber-300 border-amber-500/25",
    mitigated:    "bg-blue-500/15 text-blue-300 border-blue-500/25",
    resolved:     "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    drifted:      "bg-orange-500/15 text-orange-300 border-orange-500/25",
    ok:           "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    triggered:    "bg-red-500/15 text-red-300 border-red-500/25",
    connected:    "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    error:        "bg-red-500/15 text-red-300 border-red-500/25",
    active:       "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    paused:       "bg-slate-500/15 text-slate-300 border-slate-500/25",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${m[s] ?? "bg-slate-500/15 text-slate-300 border-slate-500/25"}`}>
      {s}
    </span>
  );
}

// ─── Data-card renderers ─────────────────────────────────────────────────────
function IncidentsTable({ rows }: { rows: {id:string;title:string;severity:string;status:string;createdAt:string}[] }) {
  if (!rows.length) return <p className="text-white/40 text-xs italic py-2">No incidents found.</p>;
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            <th className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">Title</th>
            <th className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">Severity</th>
            <th className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={r.id} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i % 2 === 0 ? "" : "bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80 truncate max-w-[140px]" title={r.title}>{r.title}</td>
              <td className="px-3 py-2.5"><SeverityBadge s={r.severity} /></td>
              <td className="px-3 py-2.5"><StatusBadge s={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DriftTable({ rows }: { rows: {id:string;resource:string;type:string;status:string}[] }) {
  if (!rows.length) return <p className="text-white/40 text-xs italic py-2">No active drift records.</p>;
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            <th className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">Resource</th>
            <th className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">Type</th>
            <th className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={r.id} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80 truncate max-w-[130px]">{r.resource}</td>
              <td className="px-3 py-2.5 text-white/60">{r.type}</td>
              <td className="px-3 py-2.5"><StatusBadge s={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BudgetTable({ rows }: { rows: {id:string;name:string;provider:string;limit:string;current:string;status:string}[] }) {
  if (!rows.length) return <p className="text-white/40 text-xs italic py-2">No budget alerts configured.</p>;
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            {["Alert","Provider","Limit","Current","Status"].map(h => (
              <th key={h} className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={r.id} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80">{r.name}</td>
              <td className="px-3 py-2.5 text-white/60 uppercase text-[10px] font-semibold">{r.provider}</td>
              <td className="px-3 py-2.5 text-[#C8962E] font-semibold">{r.limit}</td>
              <td className="px-3 py-2.5 text-white/70">{r.current}</td>
              <td className="px-3 py-2.5"><StatusBadge s={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RulesTable({ rows }: { rows: {name:string;condition:string;action:string;status:string;triggered:number}[] }) {
  if (!rows.length) return <p className="text-white/40 text-xs italic py-2">No healing rules configured.</p>;
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            {["Rule","Condition","Action","Status","Triggered"].map(h => (
              <th key={h} className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={i} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80">{r.name}</td>
              <td className="px-3 py-2.5 text-white/60 font-mono text-[10px]">{r.condition}</td>
              <td className="px-3 py-2.5 text-white/70">{r.action}</td>
              <td className="px-3 py-2.5"><StatusBadge s={r.status} /></td>
              <td className="px-3 py-2.5 text-white/50 text-center">{r.triggered}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UsersTable({ rows }: { rows: {name:string;email:string;role:string;joined:string}[] }) {
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            {["Name","Email","Role","Joined"].map(h => (
              <th key={h} className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={i} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80">{r.name}</td>
              <td className="px-3 py-2.5 text-white/50 truncate max-w-[120px]">{r.email}</td>
              <td className="px-3 py-2.5"><StatusBadge s={r.role} /></td>
              <td className="px-3 py-2.5 text-white/40">{r.joined}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AccountsTable({ rows }: { rows: {name:string;provider:string;status:string;region:string}[] }) {
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            {["Account","Provider","Status","Region"].map(h => (
              <th key={h} className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={i} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80">{r.name}</td>
              <td className="px-3 py-2.5 text-[#C8962E] font-semibold text-[10px] uppercase tracking-wider">{r.provider}</td>
              <td className="px-3 py-2.5"><StatusBadge s={r.status} /></td>
              <td className="px-3 py-2.5 text-white/50">{r.region}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AuditTable({ rows }: { rows: {action:string;resource:string;outcome:string;ip:string;time:string}[] }) {
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            {["Action","Resource","Outcome","IP"].map(h => (
              <th key={h} className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={i} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80 font-mono text-[10px]">{r.action}</td>
              <td className="px-3 py-2.5 text-white/60">{r.resource}</td>
              <td className="px-3 py-2.5"><StatusBadge s={r.outcome} /></td>
              <td className="px-3 py-2.5 text-white/40 font-mono text-[10px]">{r.ip}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TokensTable({ rows }: { rows: {name:string;created:string;lastUsed:string;expires:string}[] }) {
  return (
    <div className="mt-2 rounded-xl overflow-hidden border border-white/8">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-white/5 border-b border-white/8">
            {["Token","Created","Last Used","Expires"].map(h => (
              <th key={h} className="text-left px-3 py-2 text-white/40 font-semibold uppercase tracking-wider text-[10px]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i) => (
            <tr key={i} className={`border-b border-white/5 hover:bg-white/3 transition-colors ${i%2===0?"":"bg-white/2"}`}>
              <td className="px-3 py-2.5 text-white/80">{r.name}</td>
              <td className="px-3 py-2.5 text-white/50">{r.created}</td>
              <td className="px-3 py-2.5 text-white/50">{r.lastUsed}</td>
              <td className="px-3 py-2.5 text-white/40">{r.expires}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatsCard({ d }: { d: Record<string,number> }) {
  const items = [
    { label: "Connected Accounts", value: d.connectedAccounts ?? 0, icon: Cloud,   color: "text-sky-400",     bg: "bg-sky-400/8" },
    { label: "Open Incidents",     value: d.openIncidents ?? 0,      icon: AlertTriangle, color: "text-red-400",  bg: "bg-red-400/8" },
    { label: "Critical",          value: d.criticalIncidents ?? 0,  icon: Shield,  color: "text-rose-400",    bg: "bg-rose-400/8" },
    { label: "Active Drifts",     value: d.activeDrifts ?? 0,        icon: GitCompare, color: "text-orange-400", bg: "bg-orange-400/8" },
    { label: "Budget Alerts",     value: d.triggeredBudgets ?? 0,    icon: DollarSign, color: "text-amber-400",  bg: "bg-amber-400/8" },
    { label: "Healing Rules",     value: d.activeHealingRules ?? 0,  icon: Zap,     color: "text-emerald-400", bg: "bg-emerald-400/8" },
  ];
  return (
    <div className="mt-2 grid grid-cols-2 gap-2">
      {items.map(({ label, value, icon: Icon, color, bg }) => (
        <div key={label} className={`flex items-center gap-2.5 p-3 rounded-xl border border-white/8 ${bg}`}>
          <div className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center bg-white/5`}>
            <Icon size={13} className={color} />
          </div>
          <div className="min-w-0">
            <p className="text-white font-bold text-base leading-none">{value}</p>
            <p className="text-white/45 text-[10px] mt-0.5 leading-tight truncate">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Ask-user card (multi-turn prompt) ──────────────────────────────────────
function AskUserCard({ inputRef }: { inputRef: React.RefObject<HTMLTextAreaElement> }) {
  return (
    <div className="mt-2 flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-[#C8962E]/8 border border-[#C8962E]/25">
      <div className="shrink-0 mt-0.5 w-5 h-5 rounded-full bg-[#C8962E]/20 flex items-center justify-center">
        <span className="text-[#C8962E] text-[10px] font-bold">?</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[#C8962E] text-[11px] font-semibold mb-0.5 uppercase tracking-wider">Awaiting your response</p>
        <p className="text-white/50 text-xs leading-relaxed">Type your answer in the box below and press Enter.</p>
      </div>
      <button
        onClick={() => inputRef.current?.focus()}
        className="shrink-0 text-[#C8962E]/60 hover:text-[#C8962E] transition-colors"
      >
        <ArrowRight size={14} />
      </button>
    </div>
  );
}

function NavigatePromptCard({ data, onNavigate }: { data: {page:string;suggestion?:string}; onNavigate?: (p:string)=>void }) {
  return (
    <button
      onClick={() => onNavigate?.(data.page)}
      className="mt-2 w-full flex items-center justify-between px-4 py-3 rounded-xl bg-[#C8962E]/10 border border-[#C8962E]/25 hover:bg-[#C8962E]/18 transition-all group"
    >
      <span className="text-[#C8962E] text-xs font-semibold">Take me there →</span>
      <ArrowRight size={14} className="text-[#C8962E] group-hover:translate-x-0.5 transition-transform" />
    </button>
  );
}

// ─── DataCard dispatcher ─────────────────────────────────────────────────────
function DataCard({ action, data, onNavigate, inputRef }: { action:string|null|undefined; data:unknown; onNavigate?:(p:string)=>void; inputRef?: React.RefObject<HTMLTextAreaElement> }) {
  if (!action || data === null || data === undefined) return null;
  if (action === "navigate") {
    const d = data as {page:string};
    return (
      <button
        onClick={() => onNavigate?.(d.page)}
        className="mt-2 w-full flex items-center justify-between px-4 py-3 rounded-xl bg-[#C8962E]/10 border border-[#C8962E]/25 hover:bg-[#C8962E]/18 transition-all group"
      >
        <span className="text-[#C8962E] text-xs font-semibold">Open {d.page} page →</span>
        <ArrowRight size={14} className="text-[#C8962E] group-hover:translate-x-0.5 transition-transform" />
      </button>
    );
  }
  if (action === "ask_user") return <AskUserCard inputRef={inputRef as React.RefObject<HTMLTextAreaElement>} />;
  if (action === "navigate_prompt") return <NavigatePromptCard data={data as {page:string}} onNavigate={onNavigate} />;
  if (action === "incidents_table") return <IncidentsTable rows={data as []} />;
  if (action === "drift_table")     return <DriftTable rows={data as []} />;
  if (action === "budget_table")    return <BudgetTable rows={data as []} />;
  if (action === "rules_table")     return <RulesTable rows={data as []} />;
  if (action === "users_table")     return <UsersTable rows={data as []} />;
  if (action === "accounts_table")  return <AccountsTable rows={data as []} />;
  if (action === "audit_table")     return <AuditTable rows={data as []} />;
  if (action === "tokens_table")    return <TokensTable rows={data as []} />;
  if (action === "stats_card")      return <StatsCard d={data as Record<string,number>} />;
  if (action === "incident_created" || action === "incident_resolved") {
    const d = data as Record<string, string>;
    return (
      <div className="mt-2 flex items-center gap-3 px-3 py-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/15">
        <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
        <div className="text-xs text-emerald-300">
          {d.title && <span className="font-semibold">{d.title}</span>}
          {d.severity && <> · <SeverityBadge s={d.severity} /></>}
          {d.status && <> · <StatusBadge s={d.status} /></>}
        </div>
      </div>
    );
  }
  if (action === "budget_created") {
    const d = data as Record<string,string>;
    return (
      <div className="mt-2 flex items-center gap-3 px-3 py-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/15">
        <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
        <span className="text-xs text-emerald-300 font-semibold">{d.name}</span>
        <span className="text-xs text-white/50">{d.limit} · {d.provider}</span>
      </div>
    );
  }
  return null;
}

// ─── Categorised prompt library ──────────────────────────────────────────────
type PromptCategory = {
  id: string;
  label: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  prompts: { label: string; msg: string }[];
};

const PROMPT_CATEGORIES: PromptCategory[] = [
  {
    id: "overview", label: "Overview", icon: BarChart3, color: "text-sky-400", bg: "bg-sky-400/8",
    prompts: [
      { label: "Platform health summary",     msg: "dashboard stats" },
      { label: "Open incidents count",        msg: "show open incidents" },
      { label: "Active drift records",        msg: "list drift records" },
      { label: "Triggered budget alerts",     msg: "show budget alerts" },
      { label: "Active healing rules",        msg: "list healing rules" },
      { label: "Connected cloud accounts",    msg: "list cloud accounts" },
    ],
  },
  {
    id: "incidents", label: "Incidents", icon: AlertTriangle, color: "text-red-400", bg: "bg-red-400/8",
    prompts: [
      { label: "List all open incidents",                msg: "show open incidents" },
      { label: "Create critical incident",               msg: "create a critical incident" },
      { label: "Create high severity incident",          msg: "create a high severity incident" },
      { label: "Resolve latest open incident",           msg: "resolve incident" },
      { label: "Escalate incident to critical",          msg: "update incident to critical" },
      { label: "Mark incident as investigating",         msg: "update incident status to investigating" },
      { label: "Mark incident as mitigated",             msg: "update incident status to mitigated" },
      { label: "Delete latest incident",                 msg: "delete incident" },
      { label: "Navigate to Incident Management",        msg: "go to incidents" },
    ],
  },
  {
    id: "drift", label: "Drift", icon: GitCompare, color: "text-orange-400", bg: "bg-orange-400/8",
    prompts: [
      { label: "List active drift records",      msg: "list drift records" },
      { label: "Trigger a drift scan",           msg: "scan drift" },
      { label: "Resolve latest drift",           msg: "resolve drift" },
      { label: "Resolve ALL active drifts",      msg: "resolve all drift" },
      { label: "Log manual drift record",        msg: "log drift for resource" },
      { label: "Navigate to Drift Detection",    msg: "go to drift" },
    ],
  },
  {
    id: "budget", label: "Budget", icon: DollarSign, color: "text-amber-400", bg: "bg-amber-400/8",
    prompts: [
      { label: "Show all budget alerts",              msg: "show budget alerts" },
      { label: "Create AWS budget alert $5000",        msg: "create budget alert for AWS $5000 monthly" },
      { label: "Create Azure budget alert $3000",      msg: "create budget alert for Azure $3000 monthly" },
      { label: "Create GCP budget alert $2000",        msg: "create budget alert for GCP $2000 monthly" },
      { label: "Create budget with custom alert %",    msg: "create budget alert named Production AWS limit $8000 alert at 75%" },
      { label: "Delete latest budget alert",           msg: "delete budget alert" },
      { label: "Navigate to Billing",                  msg: "go to billing" },
    ],
  },
  {
    id: "healing", label: "Self-Healing", icon: Zap, color: "text-emerald-400", bg: "bg-emerald-400/8",
    prompts: [
      { label: "List all healing rules",                     msg: "list healing rules" },
      { label: "Create rule: auto-restart on cpu_high",      msg: "create healing rule for cpu_high action reboot" },
      { label: "Create rule: start stopped instances",       msg: "create healing rule for instance_stopped action start" },
      { label: "Create rule: notify on status check fail",   msg: "create healing rule for status_check_failed action notify" },
      { label: "Create rule: scale on memory_high",          msg: "create healing rule for memory_high action scale" },
      { label: "Toggle latest healing rule on/off",          msg: "toggle healing rule" },
      { label: "Delete latest healing rule",                 msg: "delete healing rule" },
      { label: "Run healing scan now",                       msg: "run healing scan" },
      { label: "Navigate to Self-Healing",                   msg: "go to self-healing" },
    ],
  },
  {
    id: "cloud", label: "Cloud", icon: Cloud, color: "text-indigo-400", bg: "bg-indigo-400/8",
    prompts: [
      { label: "List all cloud accounts",             msg: "list cloud accounts" },
      { label: "Connect a new AWS account",           msg: "connect new AWS account" },
      { label: "Connect a new Azure account",         msg: "connect new Azure account" },
      { label: "Connect a new GCP account",           msg: "connect new GCP account" },
      { label: "Sync latest cloud account",           msg: "sync account" },
      { label: "Navigate to Cloud Integrations",      msg: "go to cloud" },
    ],
  },
  {
    id: "users", label: "Users & IAM", icon: Users, color: "text-violet-400", bg: "bg-violet-400/8",
    prompts: [
      { label: "List all platform users",            msg: "list users" },
      { label: "Promote user to admin",              msg: "change user to admin" },
      { label: "Set user role to operator",          msg: "change user to operator" },
      { label: "Set user role to viewer",            msg: "change user to viewer" },
      { label: "Delete a user from platform",        msg: "delete user" },
      { label: "Navigate to User Management",        msg: "go to users" },
      { label: "Navigate to IAM",                    msg: "go to iam" },
    ],
  },
  {
    id: "tokens", label: "API Tokens", icon: Key, color: "text-rose-400", bg: "bg-rose-400/8",
    prompts: [
      { label: "List all API tokens",                    msg: "list tokens" },
      { label: "Create token for CI/CD (30 days)",        msg: "create token for CI/CD expires in 30 days" },
      { label: "Create token for monitoring (90 days)",   msg: "create token named Monitoring expires in 90 days" },
      { label: "Create token that never expires",         msg: "create token named Admin Key never expires" },
      { label: "Revoke latest API token",                 msg: "revoke token" },
      { label: "Navigate to Settings",                    msg: "go to settings" },
    ],
  },
  {
    id: "audit", label: "Audit & Logs", icon: ScrollText, color: "text-slate-400", bg: "bg-slate-400/8",
    prompts: [
      { label: "View recent audit logs",         msg: "audit logs" },
      { label: "View recent activity",           msg: "recent activity" },
      { label: "Navigate to Audit Logs",         msg: "go to audit" },
      { label: "Navigate to Logs",               msg: "go to logs" },
    ],
  },
  {
    id: "navigate", label: "Navigate", icon: ArrowRight, color: "text-[#C8962E]", bg: "bg-[#C8962E]/8",
    prompts: [
      { label: "Dashboard",      msg: "go to dashboard" },
      { label: "Security",       msg: "go to security" },
      { label: "Compliance",     msg: "go to compliance" },
      { label: "Monitoring",     msg: "go to monitoring" },
      { label: "Infrastructure", msg: "go to infra" },
      { label: "CI/CD",          msg: "go to cicd" },
      { label: "Billing",        msg: "go to billing" },
      { label: "Alerts",         msg: "go to alerts" },
      { label: "Resources",      msg: "go to resources" },
      { label: "Settings",       msg: "go to settings" },
    ],
  },
];

const QUICK_CHIPS = [
  { label: "📊 Stats",        msg: "dashboard stats" },
  { label: "🚨 Incidents",    msg: "show open incidents" },
  { label: "🔍 Drift",        msg: "list drift records" },
  { label: "💰 Budget",       msg: "show budget alerts" },
  { label: "⚡ Healing",      msg: "list healing rules" },
  { label: "☁️ Cloud",        msg: "list cloud accounts" },
  { label: "� Users",        msg: "list users" },
  { label: "🔑 Tokens",       msg: "list tokens" },
  { label: "📋 Audit",        msg: "audit logs" },
  { label: "❓ Help",         msg: "help" },
];

// ─── Typing indicator ────────────────────────────────────────────────────────
function TypingDots() {
  return (
    <div className="flex items-center gap-1.5 px-1 py-0.5">
      {[0,1,2].map(i => (
        <span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-gradient-to-br from-[#C8962E] to-amber-400 animate-bounce"
          style={{ animationDelay: `${i * 0.16}s`, animationDuration: "0.9s" }}
        />
      ))}
    </div>
  );
}

// ─── Timestamp ───────────────────────────────────────────────────────────────
function Timestamp({ iso }: { iso: string }) {
  const d = new Date(iso);
  const h = d.getHours().toString().padStart(2,"0");
  const m = d.getMinutes().toString().padStart(2,"0");
  return <span className="text-[10px] text-white/25 select-none">{h}:{m}</span>;
}

// ─── Main component ──────────────────────────────────────────────────────────
export default function ChatPanel({ onNavigate }: ChatPanelProps) {
  const [open, setOpen]               = useState(false);
  const [messages, setMessages]       = useState<ChatMsg[]>([]);
  const [input, setInput]             = useState("");
  const [loading, setLoading]         = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [unread, setUnread]           = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>("overview");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLTextAreaElement>(null);
  const lastSeenRef = useRef<string | null>(null);

  const voice = useVoice((t) => { sendMessage(t); });
  const { autoSpeak, speak, stopSpeaking, stopListening } = voice;

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, loading, scrollToBottom]);

  useEffect(() => {
    if (!open || historyLoaded) return;
    (async () => {
      try {
        const res  = await fetch("/api/chat");
        const text = await res.text();
        if (!text) return;
        const d = JSON.parse(text);
        if (d.ok && d.messages.length) {
          const mapped = d.messages.map((m: {id:string;role:string;content:string;data:{data:unknown;action:string|null};createdAt:string}) => ({
            ...m, data: m.data?.data ?? null, action: m.data?.action ?? null,
          }));
          setMessages(mapped);
          const lastA = [...mapped].reverse().find((m: ChatMsg) => m.role === "assistant");
          if (lastA) lastSeenRef.current = lastA.id;
        }
      } catch { /* silent */ }
      setHistoryLoaded(true);
    })();
  }, [open, historyLoaded]);

  useEffect(() => {
    if (open) { setUnread(0); setTimeout(() => inputRef.current?.focus(), 150); }
    else { stopSpeaking(); stopListening(); }
  }, [open, stopSpeaking, stopListening]);

  // Auto-speak the latest assistant reply when voice output is on
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    if (last.id === lastSeenRef.current) return;
    lastSeenRef.current = last.id;
    if (autoSpeak) speak(last.content);
  }, [messages, autoSpeak, speak]);

  const sendMessage = useCallback(async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    setInput("");
    const userMsg: ChatMsg = { id: Date.now().toString(), role: "user", content: msg, createdAt: new Date().toISOString() };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);
    try {
      const res  = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg }),
      });
      const raw = await res.text();
      if (!raw) throw new Error("Empty response from server");
      const d = JSON.parse(raw);
      if (d.ok) {
        const reply: ChatMsg = { ...d.reply, data: d.reply.data ?? null, action: d.reply.action ?? null };
        setMessages(prev => [...prev, reply]);
        if (!open) setUnread(n => n + 1);
        if (d.reply.action === "navigate" && d.reply.data?.page) onNavigate?.(d.reply.data.page);
      } else if (d.code === "USER_NOT_FOUND" || res.status === 401) {
        // Stale JWT — user no longer exists in DB (e.g. after db reset). Force re-login.
        window.location.href = "/api/auth/signout?callbackUrl=/login";
      } else {
        setMessages(prev => [...prev, {
          id: Date.now()+"-err", role: "assistant",
          content: `⚠️ ${d.error ?? "Something went wrong."}`, createdAt: new Date().toISOString(),
        }]);
      }
    } catch (err: unknown) {
      setMessages(prev => [...prev, {
        id: Date.now()+"-err", role: "assistant",
        content: `⚠️ ${err instanceof Error ? err.message : "Connection error"}. Please try again.`,
        createdAt: new Date().toISOString(),
      }]);
    } finally { setLoading(false); }
  }, [input, loading, open, onNavigate]);

  const clearHistory = async () => {
    stopSpeaking();
    await fetch("/api/chat", { method: "DELETE" });
    setMessages([]); setHistoryLoaded(false); lastSeenRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const hasMessages = messages.length > 0;

  return (
    <>
      {/* ── Launcher ── */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2">
        {!open && (
          <div className="flex items-center gap-2 animate-in slide-in-from-bottom-2 duration-300">
            <span className="text-xs text-white/50 bg-black/60 backdrop-blur-sm px-3 py-1.5 rounded-full border border-white/10 shadow-lg">
              AI Operations Assistant
            </span>
          </div>
        )}
        <button
          onClick={() => setOpen(o => !o)}
          className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-[#C8962E] via-[#D4A84B] to-amber-600 shadow-[0_8px_32px_rgba(200,150,46,0.45)] hover:shadow-[0_12px_40px_rgba(200,150,46,0.6)] hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center"
          aria-label="Toggle AI Chat"
        >
          <div className="transition-all duration-200">
            {open
              ? <X size={22} className="text-white" />
              : <Bot size={22} className="text-white" />
            }
          </div>
          {!open && unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shadow-md animate-pulse">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </div>

      {/* ── Panel ── */}
      {open && (
        <div className="fixed bottom-24 right-6 z-50 w-[400px] max-w-[calc(100vw-24px)] flex flex-col rounded-2xl overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.7)] border border-white/10 animate-in slide-in-from-bottom-4 duration-300"
          style={{ height: "620px", background: "rgba(8,13,22,0.97)", backdropFilter: "blur(24px)" }}>

          {/* Header */}
          <div className="relative flex items-center gap-3 px-5 py-4 border-b border-white/8 shrink-0"
            style={{ background: "linear-gradient(135deg, rgba(200,150,46,0.12) 0%, rgba(200,150,46,0.04) 60%, transparent 100%)" }}>
            {/* Gold accent line */}
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#C8962E]/60 to-transparent" />

            <div className="relative shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-[#C8962E] to-amber-600 flex items-center justify-center shadow-[0_4px_16px_rgba(200,150,46,0.4)]">
              <Sparkles size={18} className="text-white" />
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#080D16]" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-white tracking-tight">Expleo AI Assistant</p>
                <span className="text-[10px] text-emerald-400 font-semibold uppercase tracking-widest bg-emerald-400/10 px-2 py-0.5 rounded-full border border-emerald-400/20">Live</span>
              </div>
              <p className="text-[11px] text-white/40 mt-0.5">Full platform control · Natural language</p>
            </div>

            <div className="flex items-center gap-1">
              {voice.ttsSupported && (
                <button onClick={voice.toggleAutoSpeak}
                  title={autoSpeak ? "Voice replies: ON — click to mute" : "Voice replies: OFF — click to enable"}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${autoSpeak ? "text-[#C8962E] bg-[#C8962E]/10" : "text-white/30 hover:text-white/60 hover:bg-white/8"} ${voice.speaking ? "animate-pulse" : ""}`}>
                  {autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
              )}
              {hasMessages && (
                <button onClick={clearHistory} title="Clear history"
                  className="w-8 h-8 rounded-lg hover:bg-white/8 flex items-center justify-center text-white/30 hover:text-white/60 transition-all">
                  <Trash2 size={14} />
                </button>
              )}
              <button onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-white/8 flex items-center justify-center text-white/30 hover:text-white/60 transition-all">
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1 scroll-smooth"
            style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(200,150,46,0.2) transparent" }}>

            {/* Welcome / empty state — categorised prompt browser */}
            {!hasMessages && (() => {
              const cat = PROMPT_CATEGORIES.find(c => c.id === activeCategory) ?? PROMPT_CATEGORIES[0];
              const CatIcon = cat.icon;
              return (
                <div className="flex flex-col pt-3 pb-2">
                  {/* Header */}
                  <div className="flex flex-col items-center mb-4">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#C8962E]/20 to-amber-600/10 border border-[#C8962E]/20 flex items-center justify-center mb-3 shadow-[0_0_24px_rgba(200,150,46,0.15)]">
                      <Sparkles size={20} className="text-[#C8962E]" />
                    </div>
                    <p className="text-white font-semibold text-sm mb-0.5">How can I help you today?</p>
                    <p className="text-white/35 text-[11px] text-center max-w-[260px] leading-relaxed">
                      Full platform control — pick a category or just type naturally.
                    </p>
                  </div>

                  {/* Category tab row */}
                  <div className="flex gap-1.5 overflow-x-auto pb-2 mb-3 -mx-1 px-1" style={{ scrollbarWidth: "none" }}>
                    {PROMPT_CATEGORIES.map(c => {
                      const TabIcon = c.icon;
                      const active = c.id === activeCategory;
                      return (
                        <button key={c.id} onClick={() => setActiveCategory(c.id)}
                          className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all border ${
                            active
                              ? `${c.bg} ${c.color} border-current/30`
                              : "bg-white/4 border-white/8 text-white/40 hover:text-white/70 hover:bg-white/7"
                          }`}>
                          <TabIcon size={11} />
                          {c.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active category prompts */}
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-xl mb-2.5 ${cat.bg} border border-white/6`}>
                    <CatIcon size={13} className={cat.color} />
                    <span className={`text-[11px] font-semibold ${cat.color}`}>{cat.label}</span>
                    <span className="text-white/30 text-[11px] ml-auto">{cat.prompts.length} actions</span>
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {cat.prompts.map(({ label, msg }) => (
                      <button key={msg} onClick={() => sendMessage(msg)}
                        className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-white/6 hover:border-[#C8962E]/30 hover:bg-[#C8962E]/5 bg-white/2 text-left transition-all group">
                        <span className="text-white/60 text-xs group-hover:text-white/90 transition-colors flex-1 leading-snug">{label}</span>
                        <ChevronRight size={11} className="shrink-0 text-white/15 group-hover:text-[#C8962E]/60 group-hover:translate-x-0.5 transition-all" />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Messages */}
            {messages.map((msg) => (
              <div key={msg.id} className={`flex gap-2.5 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"} mb-3`}>
                {/* Avatar */}
                <div className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center self-end mb-1 ${
                  msg.role === "user"
                    ? "bg-gradient-to-br from-[#C8962E] to-amber-600"
                    : "bg-white/8 border border-white/10"
                }`}>
                  {msg.role === "user"
                    ? <User size={13} className="text-white" />
                    : <Sparkles size={12} className="text-[#C8962E]" />
                  }
                </div>

                {/* Bubble + data */}
                <div className={`flex flex-col max-w-[84%] ${msg.role === "user" ? "items-end" : "items-start"}`}>
                  <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-gradient-to-br from-[#C8962E] to-amber-600 text-white rounded-br-sm shadow-[0_4px_16px_rgba(200,150,46,0.25)]"
                      : "bg-white/6 border border-white/8 text-white/85 rounded-bl-sm"
                  }`}>
                    <Md text={msg.content} />
                  </div>

                  {/* Rich data card */}
                  {msg.role === "assistant" && msg.action && (msg.data !== null || msg.action === "ask_user") && (
                    <div className="w-full">
                      <DataCard action={msg.action} data={msg.data ?? {}} onNavigate={(p) => { onNavigate?.(p); setOpen(false); }} inputRef={inputRef} />
                    </div>
                  )}

                  {/* Timestamp */}
                  <div className={`flex items-center gap-1.5 mt-1 px-1 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                    <Timestamp iso={msg.createdAt} />
                    {msg.role === "assistant" && (
                      <>
                        <span className="text-[10px] text-white/20">Expleo AI</span>
                        {voice.ttsSupported && (
                          <button onClick={() => speak(msg.content)} title="Play aloud"
                            className="text-white/20 hover:text-[#C8962E] transition-colors">
                            <Volume2 size={11} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {/* Typing indicator */}
            {loading && (
              <div className="flex gap-2.5 flex-row mb-3">
                <div className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center bg-white/8 border border-white/10 self-end mb-1">
                  <Sparkles size={12} className="text-[#C8962E]" />
                </div>
                <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-white/6 border border-white/8">
                  <TypingDots />
                </div>
              </div>
            )}

            {/* Quick chips — after first message, hide when waiting for user input */}
            {hasMessages && !loading && messages[messages.length - 1]?.action !== "ask_user" && (
              <div className="flex flex-wrap gap-1.5 pt-2 pb-1 border-t border-white/5 mt-2">
                {QUICK_CHIPS.map(({ label, msg }) => (
                  <button key={msg} onClick={() => sendMessage(msg)}
                    className="text-[11px] px-3 py-1.5 rounded-full bg-white/5 border border-white/8 text-white/50 hover:text-white/80 hover:bg-[#C8962E]/10 hover:border-[#C8962E]/25 transition-all">
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="shrink-0 border-t border-white/8 px-4 py-3.5"
            style={{ background: "rgba(8,13,22,0.6)" }}>
            <div className={`flex items-end gap-2.5 rounded-xl border px-3.5 py-2.5 transition-all duration-200 ${
              inputFocused
                ? "border-[#C8962E]/50 bg-white/6 shadow-[0_0_0_3px_rgba(200,150,46,0.12)]"
                : "border-white/10 bg-white/4 hover:border-white/16"
            }`}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder={voice.listening ? "Listening… speak now" : "Ask me anything about your platform…"}
                rows={1}
                disabled={loading}
                className="flex-1 bg-transparent text-sm text-white placeholder-white/25 resize-none outline-none leading-relaxed max-h-32 disabled:opacity-40"
                style={{ scrollbarWidth: "none" }}
              />
              {voice.sttSupported && (
                <button
                  onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())}
                  disabled={loading}
                  title={voice.listening ? "Stop listening" : "Speak your question"}
                  className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-all disabled:opacity-30 ${voice.listening ? "bg-red-500/20 text-red-400 animate-pulse" : "text-white/40 hover:text-[#C8962E] hover:bg-white/8"}`}
                >
                  <Mic size={15} />
                </button>
              )}
              <button
                onClick={() => sendMessage()}
                disabled={!input.trim() || loading}
                className="shrink-0 w-8 h-8 rounded-lg bg-gradient-to-br from-[#C8962E] to-amber-600 flex items-center justify-center shadow-[0_2px_8px_rgba(200,150,46,0.35)] hover:shadow-[0_4px_16px_rgba(200,150,46,0.5)] hover:scale-105 active:scale-95 transition-all disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:hover:shadow-none"
              >
                {loading ? <RefreshCw size={13} className="text-white animate-spin" /> : <Send size={13} className="text-white" />}
              </button>
            </div>
            <p className="text-[10px] text-white/18 text-center mt-2 tracking-wide">
              EXPLEO AI · VOICE-ENABLED · POWERED BY NLP
            </p>
          </div>
        </div>
      )}
    </>
  );
}
