"use client";
import { useState, useEffect, useCallback } from "react";
import { useCloud } from "@/context/CloudContext";
import { safeFetch } from "@/lib/safeFetch";
import {
  GitCompare, RefreshCw, Loader, CheckCircle, AlertTriangle,
  XCircle, ChevronDown, ChevronRight, Clock
} from "lucide-react";

interface DriftRecord {
  id: string;
  accountId: string;
  resourceId: string;
  resourceType: string;
  resourceName: string;
  expected: Record<string, unknown>;
  actual: Record<string, unknown>;
  driftFields: string[];
  status: "drifted" | "resolved";
  detectedAt: string;
  resolvedAt?: string;
}

const TYPE_LABELS: Record<string, string> = {
  "ec2:instance":     "EC2 Instance",
  "s3:bucket":        "S3 Bucket",
  "aws:credentials":  "AWS Credentials",
  "azure:vm":         "Azure VM",
  "gcp:instance":     "GCP Compute",
};

function DiffRow({ field, expected, actual }: { field: string; expected: unknown; actual: unknown }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-xs py-1.5 border-b border-white/4 last:border-0">
      <span className="text-slate-500 font-mono">{field}</span>
      <span className="text-green-400 font-mono bg-green-400/5 px-2 py-0.5 rounded">{String(expected ?? "—")}</span>
      <span className="text-red-400 font-mono bg-red-400/5 px-2 py-0.5 rounded">{String(actual ?? "—")}</span>
    </div>
  );
}

function DriftCard({ record, onResolve }: { record: DriftRecord; onResolve: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [resolving, setResolving] = useState(false);

  async function handleResolve() {
    setResolving(true);
    await fetch("/api/drift", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: record.id }) });
    onResolve(record.id);
    setResolving(false);
  }

  return (
    <div className={`card rounded-lg overflow-hidden border-l-2 ${record.status === "drifted" ? "border-l-yellow-400" : "border-l-green-400"}`}>
      <button className="w-full flex items-center gap-3 p-4 hover:bg-white/2 transition-colors text-left" onClick={() => setExpanded(e => !e)}>
        <div className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${record.status === "drifted" ? "bg-yellow-400/10" : "bg-green-400/10"}`}>
          {record.status === "drifted"
            ? <AlertTriangle size={14} className="text-yellow-400" />
            : <CheckCircle size={14} className="text-green-400" />
          }
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white truncate">{record.resourceName}</p>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="text-xs text-slate-500">{TYPE_LABELS[record.resourceType] ?? record.resourceType}</span>
            <span className="text-slate-700">·</span>
            <span className="text-xs font-mono text-slate-600">{record.resourceId}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-xs px-2 py-0.5 rounded font-semibold ${record.status === "drifted" ? "bg-yellow-400/10 text-yellow-400" : "bg-green-400/10 text-green-400"}`}>
            {record.status === "drifted" ? `${record.driftFields.length} field${record.driftFields.length !== 1 ? "s" : ""} drifted` : "Resolved"}
          </span>
          {expanded ? <ChevronDown size={13} className="text-slate-600" /> : <ChevronRight size={13} className="text-slate-600" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-white/5 p-4 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-xs pb-1.5 border-b border-white/4">
            <span className="text-slate-600 font-semibold">Field</span>
            <span className="text-green-400 font-semibold">Expected</span>
            <span className="text-red-400 font-semibold">Actual</span>
          </div>
          {record.driftFields.map(f => (
            <DiffRow key={f} field={f} expected={record.expected[f]} actual={record.actual[f]} />
          ))}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Clock size={11} />
              <span>Detected {new Date(record.detectedAt).toLocaleString()}</span>
            </div>
            {record.status === "drifted" && (
              <button
                onClick={handleResolve}
                disabled={resolving}
                className="btn-outline text-xs py-1 px-3 flex items-center gap-1.5"
              >
                {resolving ? <Loader size={11} className="animate-spin" /> : <CheckCircle size={11} />}
                Mark Resolved
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DriftDetectionPage() {
  const { accounts } = useCloud();
  const [records, setRecords] = useState<DriftRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "drifted" | "resolved">("drifted");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await safeFetch<{ ok: boolean; records: DriftRecord[] }>("/api/drift");
      if (data.ok) setRecords(data.records);
    } catch (_e) { /* silently ignore */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function scan(accountId: string) {
    setScanning(accountId);
    await fetch("/api/drift", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId }) });
    await load();
    setScanning(null);
  }

  function handleResolve(id: string) {
    setRecords(r => r.map(rec => rec.id === id ? { ...rec, status: "resolved" as const, resolvedAt: new Date().toISOString() } : rec));
  }

  const filtered = records.filter(r => filter === "all" ? true : r.status === filter);
  const driftedCount = records.filter(r => r.status === "drifted").length;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <GitCompare size={18} className="text-gold-500" /> Drift Detection
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Detect configuration drift between expected and live cloud state</p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Drifted Resources", value: driftedCount,                          color: driftedCount > 0 ? "text-yellow-400" : "text-green-400" },
          { label: "Resolved",          value: records.filter(r => r.status === "resolved").length, color: "text-green-400" },
          { label: "Accounts Scanned",  value: accounts.filter(a => a.status === "connected").length, color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Scan per account */}
      {accounts.length > 0 && (
        <div className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5">
            <p className="text-sm font-semibold text-white">Scan Accounts</p>
          </div>
          <div className="p-4 flex flex-wrap gap-2">
            {accounts.map(acc => (
              <button
                key={acc.id}
                onClick={() => scan(acc.id)}
                disabled={scanning === acc.id}
                className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5"
              >
                {scanning === acc.id
                  ? <Loader size={11} className="animate-spin" />
                  : <RefreshCw size={11} />}
                Scan {acc.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {accounts.length === 0 && (
        <div className="card rounded-lg p-8 text-center">
          <GitCompare size={32} className="text-slate-700 mx-auto mb-3" />
          <p className="text-sm text-slate-500">Connect a cloud account to start drift detection</p>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-1">
        {(["drifted", "all", "resolved"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`text-xs px-3 py-1.5 rounded capitalize transition-colors ${filter === f ? "bg-gold-500/10 text-gold-400 font-semibold" : "text-slate-600 hover:text-slate-400"}`}
          >
            {f === "drifted" ? `Drifted (${driftedCount})` : f === "all" ? `All (${records.length})` : `Resolved (${records.filter(r => r.status === "resolved").length})`}
          </button>
        ))}
      </div>

      {/* Records */}
      {loading ? (
        <div className="flex items-center gap-2 text-slate-600 text-sm">
          <Loader size={14} className="animate-spin" /> Loading drift records…
        </div>
      ) : filtered.length === 0 ? (
        <div className="card rounded-lg p-8 text-center">
          <CheckCircle size={32} className="text-green-400/50 mx-auto mb-3" />
          <p className="text-sm text-slate-500">{filter === "drifted" ? "No drift detected — infrastructure matches expected state." : "No records found."}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map(r => <DriftCard key={r.id} record={r} onResolve={handleResolve} />)}
        </div>
      )}
    </div>
  );
}
