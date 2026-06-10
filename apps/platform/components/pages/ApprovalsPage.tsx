"use client";
import { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck, Clock, CheckCircle2, XCircle, Trash2,
  RefreshCw, ChevronDown, ChevronUp, AlertTriangle, Lock,
  User, Filter,
} from "lucide-react";
import { useSession } from "next-auth/react";

interface Approval {
  id: string;
  userId: string;
  requestedBy: string;
  intent: string;
  params: string;
  description: string;
  status: "pending" | "approved" | "rejected";
  reviewedBy?: string;
  reviewNote: string;
  createdAt: string;
  updatedAt: string;
  user?: { name: string; email: string };
}

const STATUS_STYLES: Record<string, string> = {
  pending:  "bg-amber-500/10 text-amber-400 border-amber-500/25",
  approved: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25",
  rejected: "bg-red-500/10 text-red-400 border-red-500/25",
};

const INTENT_LABELS: Record<string, string> = {
  run_healing_scan:    "Run Healing Scan",
  create_healing_rule: "Create Healing Rule",
  delete_healing_rule: "Delete Healing Rule",
  delete_budget_alert: "Delete Budget Alert",
  change_user_role:    "Change User Role",
  delete_user:         "Delete User",
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function ApprovalCard({
  approval,
  isAdmin,
  onAction,
  onDelete,
}: {
  approval: Approval;
  isAdmin: boolean;
  onAction: (id: string, action: "approved" | "rejected", note: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(false);

  const params = (() => { try { return JSON.parse(approval.params); } catch { return {}; } })();

  const handleAction = async (action: "approved" | "rejected") => {
    setActing(true);
    await onAction(approval.id, action, note);
    setActing(false);
  };

  return (
    <div className={`card rounded-xl border transition-all ${
      approval.status === "pending" ? "border-amber-500/20" : "border-white/5"
    }`}>
      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              approval.status === "pending"  ? "bg-amber-500/10"   :
              approval.status === "approved" ? "bg-emerald-500/10" : "bg-red-500/10"
            }`}>
              {approval.status === "pending"  && <Clock     size={14} className="text-amber-400" />}
              {approval.status === "approved" && <CheckCircle2 size={14} className="text-emerald-400" />}
              {approval.status === "rejected" && <XCircle   size={14} className="text-red-400" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">
                  {INTENT_LABELS[approval.intent] ?? approval.intent}
                </span>
                <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border ${STATUS_STYLES[approval.status]}`}>
                  {approval.status}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-snug">{approval.description}</p>
              <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                <span className="flex items-center gap-1 text-xs text-slate-600">
                  <User size={10} /> {approval.requestedBy || approval.user?.email || "Unknown"}
                </span>
                <span className="text-xs text-slate-700">{timeAgo(approval.createdAt)}</span>
                {approval.reviewedBy && (
                  <span className="text-xs text-slate-600">
                    Reviewed by <span className="text-slate-400">{approval.reviewedBy}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => setExpanded(e => !e)}
              className="p-1.5 text-slate-600 hover:text-slate-400 transition-colors">
              {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {(approval.status !== "pending" || !isAdmin) && (
              <button onClick={() => onDelete(approval.id)}
                className="p-1.5 text-slate-700 hover:text-red-400 transition-colors">
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Expanded params + review note */}
        {expanded && (
          <div className="mt-3 pt-3 border-t border-white/5 space-y-2">
            {Object.keys(params).length > 0 && (
              <div>
                <p className="text-xs text-slate-600 font-semibold uppercase tracking-wider mb-1">Parameters</p>
                <div className="grid grid-cols-2 gap-1">
                  {Object.entries(params).map(([k, v]) => (
                    <div key={k} className="flex gap-1.5 text-xs">
                      <span className="text-slate-600 font-mono">{k}:</span>
                      <span className="text-slate-400 font-mono truncate">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {approval.reviewNote && (
              <div>
                <p className="text-xs text-slate-600 font-semibold uppercase tracking-wider mb-1">Review note</p>
                <p className="text-xs text-slate-400">{approval.reviewNote}</p>
              </div>
            )}
          </div>
        )}

        {/* Admin action area */}
        {isAdmin && approval.status === "pending" && (
          <div className="mt-3 pt-3 border-t border-white/5 space-y-2">
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Optional review note…"
              rows={2}
              className="w-full bg-navy-950 border border-white/8 text-xs text-slate-300 rounded-lg px-3 py-2 outline-none focus:border-white/20 placeholder:text-slate-700 resize-none" />
            <div className="flex gap-2">
              <button
                onClick={() => handleAction("approved")}
                disabled={acting}
                className="flex-1 py-2 rounded-lg text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                style={{ background: "#7C3AED" }}>
                <CheckCircle2 size={12} />
                {acting ? "Processing…" : "Approve & Execute"}
              </button>
              <button
                onClick={() => handleAction("rejected")}
                disabled={acting}
                className="flex-1 py-2 rounded-lg text-xs font-bold bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
                <XCircle size={12} />
                Reject
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ApprovalsPage() {
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string })?.role === "admin";

  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [loading, setLoading]     = useState(true);
  const [filter, setFilter]       = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [toast, setToast]         = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`/api/approvals${filter !== "all" ? `?status=${filter}` : ""}`);
      const data = await res.json();
      if (data.ok) setApprovals(data.approvals);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const handleAction = async (id: string, action: "approved" | "rejected", note: string) => {
    const res  = await fetch("/api/approvals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action, note }),
    });
    const data = await res.json();
    if (data.ok) {
      showToast(action === "approved" ? "✅ Approved and executed" : "❌ Request rejected");
      load();
    } else {
      showToast(`Error: ${data.error}`);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/approvals?id=${id}`, { method: "DELETE" });
    setApprovals(prev => prev.filter(a => a.id !== id));
  };

  const pending  = approvals.filter(a => a.status === "pending").length;
  const approved = approvals.filter(a => a.status === "approved").length;
  const rejected = approvals.filter(a => a.status === "rejected").length;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black text-white flex items-center gap-2">
            <Lock size={16} style={{ color: "#7C3AED" }} /> Infra Approval Queue
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            High-risk AI agent requests requiring administrator approval before execution.
          </p>
        </div>
        <button onClick={load} className="btn-ghost text-xs flex items-center gap-1.5">
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Pending Review",    value: pending,  icon: AlertTriangle, color: "text-amber-400",   bg: "bg-amber-500/8"   },
          { label: "Approved & Executed", value: approved, icon: CheckCircle2,  color: "text-emerald-400", bg: "bg-emerald-500/8" },
          { label: "Rejected",          value: rejected, icon: XCircle,       color: "text-red-400",     bg: "bg-red-500/8"     },
        ].map(s => (
          <div key={s.label} className="stat-card rounded-xl flex items-center gap-3">
            <div className={`w-9 h-9 rounded-lg ${s.bg} flex items-center justify-center shrink-0`}>
              <s.icon size={16} className={s.color} />
            </div>
            <div>
              <p className="text-lg font-black text-white leading-none">{s.value}</p>
              <p className="text-xs text-slate-600 mt-0.5">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2">
        <Filter size={12} className="text-slate-600" />
        {(["all", "pending", "approved", "rejected"] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all capitalize ${
              filter === f
                ? "text-white border border-white/15"
                : "text-slate-600 hover:text-slate-400 border border-transparent"
            }`}
            style={filter === f ? { background: "rgba(124,58,237,0.12)" } : {}}>
            {f}
          </button>
        ))}
      </div>

      {/* Guardrails info banner */}
      <div className="rounded-xl p-4 border border-white/6 flex items-start gap-3"
        style={{ background: "rgba(124,58,237,0.06)" }}>
        <ShieldCheck size={16} className="mt-0.5 shrink-0" style={{ color: "#7C3AED" }} />
        <div>
          <p className="text-xs font-semibold text-white">AI Guardrails active</p>
          <p className="text-xs text-slate-500 mt-0.5">
            The following AI intents are gated: <span className="text-slate-400">
              run_healing_scan · create_healing_rule · delete_healing_rule ·
              delete_budget_alert · change_user_role · delete_user
            </span>. Non-admin users cannot execute these directly — all requests are queued here for review.
          </p>
        </div>
      </div>

      {/* Cards */}
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-600 py-8 justify-center">
          <RefreshCw size={13} className="animate-spin" /> Loading…
        </div>
      ) : approvals.length === 0 ? (
        <div className="py-16 text-center">
          <ShieldCheck size={32} className="mx-auto mb-3 text-slate-700" />
          <p className="text-sm text-slate-600">No approval requests{filter !== "all" ? ` with status "${filter}"` : ""}.</p>
          {filter === "pending" && (
            <p className="text-xs text-slate-700 mt-1">All guarded AI actions have been reviewed or none have been requested yet.</p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {approvals.map(a => (
            <ApprovalCard
              key={a.id}
              approval={a}
              isAdmin={isAdmin}
              onAction={handleAction}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-navy-900 border border-white/10 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-2xl z-50 animate-in slide-in-from-bottom-2">
          {toast}
        </div>
      )}
    </div>
  );
}
