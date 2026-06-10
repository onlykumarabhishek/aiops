"use client";
import { useState, useEffect, useRef } from "react";
import { useCloud } from "@/context/CloudContext";
import {
  Heart, RefreshCw, Loader, Play, Pause, CheckCircle, XCircle,
  AlertTriangle, Plus, Trash2, Settings, Activity, Zap,
  ChevronDown, ChevronRight, RotateCcw, Server, Clock
} from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";
import { safeJson } from "@/lib/safeFetch";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from "recharts";

type HealCondition = "instance_stopped" | "cpu_high" | "status_check_failed" | "instance_terminated";
type HealAction    = "start" | "reboot" | "notify" | "scale_out";
type RuleStatus    = "active" | "paused";
type OutcomeStatus = "remediated" | "failed" | "notified" | "skipped";

interface HealRule {
  id: string;
  name: string;
  condition: HealCondition;
  threshold?: number;
  action: HealAction;
  status: RuleStatus;
  cooldownMins: number;
  triggeredCount: number;
  lastTriggered?: string;
}

interface RemediationEvent {
  id: string;
  ruleId: string;
  ruleName: string;
  instanceId: string;
  instanceName: string;
  issue: string;
  action: string;
  outcome: OutcomeStatus;
  detail: string;
  timestamp: string;
}

interface HealthMetric { t: string; healthy: number; degraded: number; unhealthy: number; }

const CONDITION_LABELS: Record<HealCondition, string> = {
  instance_stopped:     "Instance stopped unexpectedly",
  cpu_high:             "CPU utilisation exceeds threshold",
  status_check_failed:  "Status check failed",
  instance_terminated:  "Instance terminated",
};

const ACTION_LABELS: Record<HealAction, string> = {
  start:      "Auto-start instance",
  reboot:     "Auto-reboot instance",
  notify:     "Send alert notification",
  scale_out:  "Trigger scale-out",
};

const OUTCOME_STYLES: Record<OutcomeStatus, string> = {
  remediated: "badge-green",
  failed:     "badge-red",
  notified:   "badge-yellow",
  skipped:    "text-xs text-slate-600",
};

const INIT_RULES: HealRule[] = [
  { id: "hr1", name: "Auto-restart stopped instances", condition: "instance_stopped", action: "start",   status: "active", cooldownMins: 5,    triggeredCount: 12, lastTriggered: "3h ago" },
  { id: "hr2", name: "Reboot on status check failure", condition: "status_check_failed", action: "reboot", status: "active", cooldownMins: 10, triggeredCount: 3,  lastTriggered: "1d ago" },
  { id: "hr3", name: "Alert on high CPU (>85%)",       condition: "cpu_high", threshold: 85, action: "notify",  status: "active", cooldownMins: 15, triggeredCount: 27, lastTriggered: "14m ago" },
  { id: "hr4", name: "Scale out at CPU 90%",           condition: "cpu_high", threshold: 90, action: "scale_out", status: "paused", cooldownMins: 30, triggeredCount: 2, lastTriggered: "5d ago" },
];

const INIT_EVENTS: RemediationEvent[] = [
  { id: "e1", ruleId: "hr3", ruleName: "Alert on high CPU (>85%)", instanceId: "i-0abc1234", instanceName: "prod-api-01", issue: "CPU at 92.1% (threshold: 85%)", action: "notify", outcome: "notified", detail: "Alert dispatched to Slack #cloud-alerts", timestamp: "14m ago" },
  { id: "e2", ruleId: "hr1", ruleName: "Auto-restart stopped instances", instanceId: "i-0def5678", instanceName: "staging-worker-02", issue: "Instance stopped", action: "start", outcome: "remediated", detail: "Started instance i-0def5678. New state: pending", timestamp: "3h ago" },
  { id: "e3", ruleId: "hr2", ruleName: "Reboot on status check failure", instanceId: "i-0ghi9012", instanceName: "prod-worker-01", issue: "Status check failed (instance: impaired)", action: "reboot", outcome: "remediated", detail: "Rebooted instance i-0ghi9012", timestamp: "1d ago" },
  { id: "e4", ruleId: "hr1", ruleName: "Auto-restart stopped instances", instanceId: "i-0jkl3456", instanceName: "prod-db-replica", issue: "Instance stopped", action: "start", outcome: "failed", detail: "InsufficientInstanceCapacity — retry in 5m", timestamp: "2d ago" },
  { id: "e5", ruleId: "hr3", ruleName: "Alert on high CPU (>85%)", instanceId: "i-0mno7890", instanceName: "ml-inference-01", issue: "CPU at 88.4% (threshold: 85%)", action: "notify", outcome: "notified", detail: "Alert dispatched to Teams #cloud-ops", timestamp: "3d ago" },
];

function generateHealthSeries(points = 30): HealthMetric[] {
  return Array.from({ length: points }, (_, i) => ({
    t: `${points - i}m`,
    healthy:   Math.round(12 + (Math.random() - 0.5) * 2),
    degraded:  Math.round(2  + (Math.random() - 0.5) * 2),
    unhealthy: Math.round(1  + (Math.random() - 0.1) * 1.5),
  }));
}

export default function SelfHealingPage() {
  const { accounts } = useCloud();
  const [rules, setRules] = useState<HealRule[]>(INIT_RULES);
  const [events, setEvents] = useState<RemediationEvent[]>(INIT_EVENTS);
  const [healthSeries, setHealthSeries] = useState<HealthMetric[]>(() => generateHealthSeries());

  const [runningId, setRunningId] = useState<string | null>(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanLogs, setScanLogs] = useState<string[]>([]);
  const [scanStatus, setScanStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [dryRun, setDryRun] = useState(true);
  const [addRuleOpen, setAddRuleOpen] = useState(false);
  const [deleteRule, setDeleteRule] = useState<HealRule | null>(null);
  const [expandedEvents, setExpandedEvents] = useState(true);
  const logRef = useRef<HTMLDivElement>(null);

  const [ruleForm, setRuleForm] = useState<{
    name: string; condition: HealCondition; threshold: number; action: HealAction; cooldownMins: number;
  }>({ name: "", condition: "instance_stopped", threshold: 85, action: "start", cooldownMins: 10 });

  // Simulate live health series rolling
  useEffect(() => {
    const id = setInterval(() => {
      setHealthSeries(prev => {
        const last = prev[prev.length - 1];
        return [...prev.slice(1), {
          t: "now",
          healthy:   Math.max(0, (last?.healthy   ?? 12) + Math.round((Math.random() - 0.5) * 2)),
          degraded:  Math.max(0, (last?.degraded  ??  2) + Math.round((Math.random() - 0.5) * 2)),
          unhealthy: Math.max(0, (last?.unhealthy ??  1) + Math.round((Math.random() - 0.3) * 1)),
        }];
      });
    }, 3000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [scanLogs]);

  const awsAccount = accounts.find(a => a.provider === "aws" && a.credentials.accessKeyId && a.credentials.secretAccessKey);

  const runHealthScan = async () => {
    setScanLoading(true);
    setScanStatus("running");
    setScanLogs(["Starting infrastructure health scan…", `Dry-run mode: ${dryRun ? "ON (no changes will be made)" : "OFF (live remediation)"}`]);

    const enabledRules = rules.filter(r => r.status === "active").map(r => ({
      id: r.id, name: r.name, condition: r.condition,
      threshold: r.threshold, action: r.action, enabled: true,
    }));

    if (!awsAccount) {
      setScanLogs(prev => [
        ...prev,
        "",
        "⚠ No AWS account with credentials found.",
        "  Connect an account on Cloud Accounts page to run live healing.",
        "",
        "Running simulation instead…",
        "  Checking instance states…",
        "  → prod-api-01 (i-0abc): running ✓",
        "  → prod-worker-01 (i-0def): running ✓",
        "  → staging-worker-02 (i-0ghi): stopped ← rule match: Auto-restart",
        `  ${dryRun ? "[DRY RUN] Would start" : "Starting"} instance i-0ghi9012…`,
        "  → ml-inference-01 (i-0jkl): running, CPU 91.2% ← rule match: Alert on high CPU",
        `  ${dryRun ? "[DRY RUN] Would send" : "Sending"} alert: CPU 91.2% > 85% threshold…`,
        "",
        "Scan complete. 2 issues found, 2 actions taken.",
      ]);
      setScanStatus("done");
      setScanLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/infra/heal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessKeyId: awsAccount.credentials.accessKeyId,
          secretAccessKey: awsAccount.credentials.secretAccessKey,
          region: awsAccount.credentials.region ?? "us-east-1",
          rules: enabledRules,
          dryRun,
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);

      if (data.ok) {
        setScanLogs(prev => [
          ...prev, "",
          `Scanned ${data.summary.total} instances with ${enabledRules.length} rules.`,
          `Remediated: ${data.summary.remediated} | Failed: ${data.summary.failed} | Notified: ${data.summary.notified}`,
          "",
        ]);

        (data.results as RemediationEvent[]).forEach((r: RemediationEvent) => {
          setScanLogs(prev => [...prev, `  [${r.outcome.toUpperCase()}] ${r.instanceName}: ${r.detail}`]);
          // Add to event log
          setEvents(prev => [{
            id: `e-${Date.now()}-${r.instanceId}`,
            ruleId: r.outcome, ruleName: enabledRules.find(ru => ru.condition === rules.find(rl => rl.id === r.ruleId)?.condition)?.name ?? "Auto-heal",
            instanceId: r.instanceId, instanceName: r.instanceName,
            issue: r.issue, action: r.action, outcome: r.outcome,
            detail: r.detail, timestamp: "Just now",
          }, ...prev.slice(0, 49)]);
        });

        setScanLogs(prev => [...prev, "", data.summary.remediated > 0 ? "✓ Remediation complete." : "✓ All instances healthy. No action required."]);
        setScanStatus("done");

        // Update rule triggered counts
        if (data.results.length > 0) {
          const ruleIds = (data.results as {ruleId?: string}[]).map(r => r.ruleId).filter(Boolean);
          setRules(prev => prev.map(r => ruleIds.includes(r.id) ? { ...r, triggeredCount: r.triggeredCount + 1, lastTriggered: "Just now" } : r));
        }
      } else {
        setScanLogs(prev => [...prev, `✗ Scan failed: ${data.error}`]);
        setScanStatus("error");
      }
    } catch (e) {
      setScanLogs(prev => [...prev, `✗ Error: ${(e as Error).message}`]);
      setScanStatus("error");
    } finally {
      setScanLoading(false);
    }
  };

  const lastHealth = healthSeries[healthSeries.length - 1];

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Healing Rules", value: rules.filter(r => r.status === "active").length.toString(), sub: `${rules.length} total`, color: "text-green-400" },
          { label: "Healthy Instances", value: String(lastHealth?.healthy ?? "—"), sub: "last check", color: "text-green-400" },
          { label: "Degraded", value: String(lastHealth?.degraded ?? "—"), sub: "need attention", color: "text-yellow-400" },
          { label: "Auto-Healed (30d)", value: events.filter(e => e.outcome === "remediated").length.toString(), sub: "incidents resolved", color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-xl font-black ${s.color}`}>{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Live health trend */}
      <div className="card rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold text-white flex items-center gap-2">
            <Activity size={13} className="text-green-400" /> Fleet Health (live)
          </p>
          <span className="flex items-center gap-1.5 text-xs text-green-400">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" /> Live
          </span>
        </div>
        <ResponsiveContainer width="100%" height={120}>
          <LineChart data={healthSeries}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="t" tick={{ fontSize: 9, fill: "#475569" }} interval={4} />
            <YAxis tick={{ fontSize: 9, fill: "#475569" }} />
            <Tooltip contentStyle={{ background: "#0D1B2E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, fontSize: 11 }} />
            <Line type="monotone" dataKey="healthy"   stroke="#34A853" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="degraded"  stroke="#FBBC04" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="unhealthy" stroke="#EA4335" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
        <div className="flex gap-4 mt-2">
          {[["healthy", "#34A853"], ["degraded", "#FBBC04"], ["unhealthy", "#EA4335"]].map(([k, c]) => (
            <div key={k} className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: c }} />
              <span className="text-xs text-slate-600 capitalize">{k}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Self-Healing Rules + Run Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Rules list */}
        <div className="lg:col-span-2 card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-white/5">
            <p className="text-xs font-semibold text-white">Healing Rules</p>
            <button onClick={() => setAddRuleOpen(true)} className="btn-primary text-xs py-1.5 px-3 gap-1.5">
              <Plus size={11} /> Add Rule
            </button>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Rule", "Condition", "Action", "Cooldown", "Triggered", "Status", ""].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-2.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rules.map(r => (
                <tr key={r.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3">
                    <p className="text-xs font-bold text-white">{r.name}</p>
                    {r.threshold !== undefined && <p className="text-xs text-slate-600">Threshold: {r.threshold}%</p>}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500 max-w-[160px] truncate">{CONDITION_LABELS[r.condition]}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold ${
                      r.action === "start" ? "text-green-400" :
                      r.action === "reboot" ? "text-yellow-400" :
                      r.action === "notify" ? "text-blue-400" : "text-purple-400"
                    }`}>{ACTION_LABELS[r.action]}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500">{r.cooldownMins}m</td>
                  <td className="px-5 py-3">
                    <p className="text-xs text-white font-bold">{r.triggeredCount}×</p>
                    <p className="text-xs text-slate-600">{r.lastTriggered ?? "Never"}</p>
                  </td>
                  <td className="px-5 py-3">
                    <span className={r.status === "active" ? "badge-green" : "badge-red"}>{r.status}</span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => setRules(prev => prev.map(rl => rl.id === r.id ? { ...rl, status: rl.status === "active" ? "paused" : "active" } : rl))}
                        className="p-1 text-slate-600 hover:text-slate-300 transition-colors" title={r.status === "active" ? "Pause" : "Activate"}>
                        {r.status === "active" ? <Pause size={11} /> : <Play size={11} />}
                      </button>
                      <button onClick={() => setDeleteRule(r)} className="p-1 text-slate-700 hover:text-red-400 transition-colors">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Scan control panel */}
        <div className="card rounded-lg p-4 flex flex-col gap-4">
          <p className="text-xs font-semibold text-white flex items-center gap-2">
            <Zap size={13} className="text-gold-400" /> Run Health Scan
          </p>

          <div className="p-3 rounded-lg bg-navy-950 border border-white/5 text-xs text-slate-500 space-y-1">
            <p className="text-white font-semibold mb-2">What this does:</p>
            <p>• Scans all EC2 instances for health issues</p>
            <p>• Checks CPU via CloudWatch (last 5 min)</p>
            <p>• Matches against your active rules</p>
            <p>• Auto-remediates or sends alerts</p>
          </div>

          {/* Dry run toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-navy-950 border border-white/5">
            <div>
              <p className="text-xs font-semibold text-white">Dry Run Mode</p>
              <p className="text-xs text-slate-600 mt-0.5">Preview actions without executing</p>
            </div>
            <button onClick={() => setDryRun(d => !d)}
              className={`relative w-10 h-5 rounded-full transition-all ${dryRun ? "bg-gold-500" : "bg-slate-700"}`}>
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${dryRun ? "left-0.5" : "left-5"}`} />
            </button>
          </div>

          {!awsAccount && (
            <div className="p-3 rounded-lg border border-yellow-500/20 bg-yellow-500/5 text-xs text-yellow-400 flex items-start gap-2">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              No AWS account connected. Will simulate a scan.
            </div>
          )}

          <button onClick={runHealthScan} disabled={scanLoading}
            className="btn-primary w-full gap-2">
            {scanLoading ? <Loader size={13} className="animate-spin" /> : <Heart size={13} />}
            {scanLoading ? "Scanning…" : "Run Self-Healing Scan"}
          </button>

          {/* Scan log */}
          {scanLogs.length > 0 && (
            <div ref={logRef} className="bg-navy-950 rounded-lg border border-white/5 max-h-56 overflow-y-auto p-3 font-mono text-xs space-y-0.5">
              {scanLogs.map((line, i) => (
                <div key={i} className={
                  line.includes("✗") || line.includes("Error") ? "text-red-400" :
                  line.includes("✓") || line.includes("REMEDIATED") ? "text-green-400" :
                  line.includes("⚠") || line.includes("DRY RUN") ? "text-yellow-400" :
                  line.includes("NOTIFIED") ? "text-blue-400" :
                  line === "" ? "h-2" : "text-slate-400"
                }>{line || "\u00A0"}</div>
              ))}
              {scanStatus === "running" && (
                <div className="flex items-center gap-2 text-blue-400"><Loader size={10} className="animate-spin" /> Scanning…</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Remediation Event Log */}
      <div className="card rounded-lg overflow-hidden">
        <button onClick={() => setExpandedEvents(e => !e)}
          className="flex items-center justify-between w-full px-5 py-3 hover:bg-white/[0.01] transition-colors border-b border-white/5">
          <p className="text-xs font-semibold text-white flex items-center gap-2">
            <RotateCcw size={13} className="text-blue-400" /> Remediation Event Log
            <span className="badge-blue">{events.length} events</span>
          </p>
          {expandedEvents ? <ChevronDown size={13} className="text-slate-600" /> : <ChevronRight size={13} className="text-slate-600" />}
        </button>
        {expandedEvents && (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Instance", "Issue Detected", "Rule", "Action Taken", "Outcome", "Time"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-2.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map(ev => (
                <tr key={ev.id} className="border-b border-white/4 last:border-0 table-row">
                  <td className="px-5 py-3">
                    <p className="text-xs font-bold text-white">{ev.instanceName}</p>
                    <p className="text-xs font-mono text-slate-600">{ev.instanceId}</p>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400 max-w-[200px] truncate">{ev.issue}</td>
                  <td className="px-5 py-3 text-xs text-slate-500 max-w-[160px] truncate">{ev.ruleName}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{ev.action}</td>
                  <td className="px-5 py-3"><span className={OUTCOME_STYLES[ev.outcome]}>{ev.outcome}</span></td>
                  <td className="px-5 py-3 text-xs text-slate-600">{ev.timestamp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Rule Modal */}
      <Modal open={addRuleOpen} onClose={() => setAddRuleOpen(false)} title="Add Healing Rule">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Rule Name</label>
            <input value={ruleForm.name} onChange={e => setRuleForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Auto-restart prod workers"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Condition</label>
            <select value={ruleForm.condition} onChange={e => setRuleForm(f => ({ ...f, condition: e.target.value as HealCondition }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              {(Object.entries(CONDITION_LABELS) as [HealCondition, string][]).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          {(ruleForm.condition === "cpu_high") && (
            <div>
              <label className="section-label block mb-1.5">CPU Threshold (%): {ruleForm.threshold}</label>
              <input type="range" min={50} max={100} value={ruleForm.threshold}
                onChange={e => setRuleForm(f => ({ ...f, threshold: +e.target.value }))}
                className="w-full accent-gold-500" />
              <div className="flex justify-between text-xs text-slate-700 mt-1"><span>50%</span><span>100%</span></div>
            </div>
          )}
          <div>
            <label className="section-label block mb-1.5">Remediation Action</label>
            <select value={ruleForm.action} onChange={e => setRuleForm(f => ({ ...f, action: e.target.value as HealAction }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              {(Object.entries(ACTION_LABELS) as [HealAction, string][]).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="section-label block mb-1.5">Cooldown (minutes)</label>
            <input type="number" min={0} value={ruleForm.cooldownMins}
              onChange={e => setRuleForm(f => ({ ...f, cooldownMins: +e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setAddRuleOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={() => {
              if (!ruleForm.name) return;
              setRules(prev => [...prev, {
                id: `hr-${Date.now()}`, ...ruleForm,
                status: "active", triggeredCount: 0,
              }]);
              setAddRuleOpen(false);
            }} className="btn-primary">Add Rule</button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteRule} onClose={() => setDeleteRule(null)}
        onConfirm={() => { setRules(p => p.filter(r => r.id !== deleteRule?.id)); setDeleteRule(null); }}
        title="Delete Healing Rule" message={`Delete rule "${deleteRule?.name}"?`} confirmLabel="Delete" danger />
    </div>
  );
}
