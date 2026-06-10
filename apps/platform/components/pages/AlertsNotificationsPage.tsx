"use client";
import { useState } from "react";
import { useCloud } from "@/context/CloudContext";
import {
  Bell, Slack, Plus, Trash2, CheckCircle, XCircle, Loader,
  AlertTriangle, Send, Settings, History, ChevronDown, ChevronRight,
  Eye, EyeOff, RefreshCw, Zap
} from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";
import { safeJson } from "@/lib/safeFetch";

type Severity = "critical" | "high" | "medium" | "low" | "info";
type Channel = "slack" | "teams" | "both";

interface WebhookConfig {
  id: string;
  name: string;
  type: "slack" | "teams";
  url: string;
  enabled: boolean;
  lastTested?: string;
  lastTestOk?: boolean;
}

interface AlertRule {
  id: string;
  name: string;
  condition: string;
  severity: Severity;
  channels: string[];   // webhook config IDs
  enabled: boolean;
  cooldownMins: number;
  lastFired?: string;
}

interface NotificationHistoryEntry {
  id: string;
  title: string;
  severity: Severity;
  channel: string;
  channelType: "slack" | "teams";
  sentAt: string;
  ok: boolean;
  error?: string;
}

const SEV_COLORS: Record<Severity, string> = {
  critical: "badge-red",
  high: "text-orange-400 text-xs font-semibold px-2 py-0.5 rounded bg-orange-400/10",
  medium: "badge-yellow",
  low: "badge-blue",
  info: "text-slate-400 text-xs font-semibold px-2 py-0.5 rounded bg-slate-400/10",
};

const CONDITION_OPTIONS = [
  "CPU utilisation > threshold",
  "Instance stopped unexpectedly",
  "Status check failed",
  "Monthly cost > budget",
  "Security group rule changed",
  "IAM policy modified",
  "Bucket made public",
  "RDS connection pool exhausted",
  "EKS node not ready",
  "Custom CloudWatch alarm triggered",
];

const INIT_HISTORY: NotificationHistoryEntry[] = [
  { id: "h1", title: "EC2 prod-api-01 CPU spike (92%)", severity: "high", channel: "Expleo DevOps Slack", channelType: "slack", sentAt: "2m ago", ok: true },
  { id: "h2", title: "Monthly AWS cost exceeded $12,000", severity: "medium", channel: "Expleo DevOps Slack", channelType: "slack", sentAt: "1h ago", ok: true },
  { id: "h3", title: "CDN Edge status check failed", severity: "critical", channel: "MS Teams — Cloud Ops", channelType: "teams", sentAt: "2h ago", ok: true },
  { id: "h4", title: "IAM policy modified on prod-role", severity: "high", channel: "MS Teams — Cloud Ops", channelType: "teams", sentAt: "5h ago", ok: false, error: "Teams webhook timed out" },
  { id: "h5", title: "RDS connection pool > 90%", severity: "high", channel: "Expleo DevOps Slack", channelType: "slack", sentAt: "1d ago", ok: true },
];

const INIT_RULES: AlertRule[] = [
  { id: "r1", name: "High CPU Alert", condition: "CPU utilisation > threshold", severity: "high", channels: [], enabled: true, cooldownMins: 15, lastFired: "2m ago" },
  { id: "r2", name: "Instance Stopped", condition: "Instance stopped unexpectedly", severity: "critical", channels: [], enabled: true, cooldownMins: 0, lastFired: "3h ago" },
  { id: "r3", name: "Budget Exceeded", condition: "Monthly cost > budget", severity: "medium", channels: [], enabled: true, cooldownMins: 1440 },
  { id: "r4", name: "Security Group Changed", condition: "Security group rule changed", severity: "high", channels: [], enabled: false, cooldownMins: 5 },
  { id: "r5", name: "IAM Policy Modified", condition: "IAM policy modified", severity: "critical", channels: [], enabled: true, cooldownMins: 0 },
];

function MaskedUrl({ url }: { url: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs text-slate-500 truncate max-w-[280px]">
        {show ? url : url.slice(0, 30) + "••••••••••••••••••••••••"}
      </span>
      <button onClick={() => setShow(s => !s)} className="text-slate-700 hover:text-slate-400 transition-colors">
        {show ? <EyeOff size={11} /> : <Eye size={11} />}
      </button>
    </div>
  );
}

export default function AlertsNotificationsPage() {
  const { accounts } = useCloud();
  const [webhooks, setWebhooks] = useState<WebhookConfig[]>([]);
  const [rules, setRules] = useState<AlertRule[]>(INIT_RULES);
  const [history, setHistory] = useState<NotificationHistoryEntry[]>(INIT_HISTORY);

  const [addWebhookOpen, setAddWebhookOpen] = useState(false);
  const [addRuleOpen, setAddRuleOpen] = useState(false);
  const [sendTestOpen, setSendTestOpen] = useState(false);
  const [deleteWebhook, setDeleteWebhook] = useState<WebhookConfig | null>(null);
  const [deleteRule, setDeleteRule] = useState<AlertRule | null>(null);

  const [webhookForm, setWebhookForm] = useState({ name: "", type: "slack" as "slack" | "teams", url: "" });
  const [ruleForm, setRuleForm] = useState({ name: "", condition: CONDITION_OPTIONS[0], severity: "high" as Severity, channels: [] as string[], cooldownMins: 15 });
  const [testForm, setTestForm] = useState({ webhookId: "", title: "Test Alert from Expleo Platform", message: "Your integration is working correctly.", severity: "info" as Severity });

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; error?: string }>>({});
  const [sendLoading, setSendLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"webhooks" | "rules" | "history">("webhooks");

  const addWebhook = () => {
    if (!webhookForm.name || !webhookForm.url) return;
    setWebhooks(prev => [...prev, { id: `wh-${Date.now()}`, ...webhookForm, enabled: true }]);
    setWebhookForm({ name: "", type: "slack", url: "" });
    setAddWebhookOpen(false);
  };

  const addRule = () => {
    if (!ruleForm.name) return;
    setRules(prev => [...prev, { id: `r-${Date.now()}`, ...ruleForm, enabled: true }]);
    setRuleForm({ name: "", condition: CONDITION_OPTIONS[0], severity: "high", channels: [], cooldownMins: 15 });
    setAddRuleOpen(false);
  };

  const testWebhook = async (wh: WebhookConfig) => {
    setTestingId(wh.id);
    try {
      const res = await fetch("/api/alerts/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slackWebhookUrl: wh.type === "slack" ? wh.url : undefined,
          teamsWebhookUrl: wh.type === "teams" ? wh.url : undefined,
          alert: {
            title: "✅ Expleo Platform — Test Alert",
            message: "Your webhook integration is working correctly. This is a test from Expleo Cloud Platform.",
            severity: "info",
            provider: "Expleo Platform",
            timestamp: new Date().toISOString(),
          },
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      const ok = data.ok;
      setTestResult(prev => ({ ...prev, [wh.id]: { ok, error: ok ? undefined : JSON.stringify(data.results) } }));
      setWebhooks(prev => prev.map(w => w.id === wh.id ? { ...w, lastTested: "Just now", lastTestOk: ok } : w));
    } finally {
      setTestingId(null);
    }
  };

  const sendCustomAlert = async () => {
    const wh = webhooks.find(w => w.id === testForm.webhookId);
    if (!wh) return;
    setSendLoading(true);
    try {
      const res = await fetch("/api/alerts/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slackWebhookUrl: wh.type === "slack" ? wh.url : undefined,
          teamsWebhookUrl: wh.type === "teams" ? wh.url : undefined,
          alert: {
            title: testForm.title,
            message: testForm.message,
            severity: testForm.severity,
            provider: "Expleo Platform",
            timestamp: new Date().toISOString(),
          },
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      setHistory(prev => [{
        id: `h-${Date.now()}`,
        title: testForm.title,
        severity: testForm.severity,
        channel: wh.name,
        channelType: wh.type,
        sentAt: "Just now",
        ok: data.ok,
        error: data.ok ? undefined : JSON.stringify(data.results),
      }, ...prev]);
      setSendTestOpen(false);
    } finally {
      setSendLoading(false);
    }
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Webhooks Configured", value: webhooks.length.toString(), sub: `${webhooks.filter(w => w.enabled).length} active` },
          { label: "Alert Rules", value: rules.length.toString(), sub: `${rules.filter(r => r.enabled).length} enabled` },
          { label: "Sent (24h)", value: history.filter(h => h.ok).length.toString(), sub: `${history.filter(h => !h.ok).length} failed` },
          { label: "Channels", value: Array.from(new Set(webhooks.map(w => w.type))).length || "0", sub: "Slack · Teams" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/8">
        {(["webhooks", "rules", "history"] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-xs font-semibold capitalize transition-colors border-b-2 -mb-px
              ${activeTab === tab ? "border-gold-500 text-white" : "border-transparent text-slate-600 hover:text-slate-400"}`}>
            {tab === "webhooks" ? "Webhook Channels" : tab === "rules" ? "Alert Rules" : "Notification History"}
          </button>
        ))}
        <div className="ml-auto flex gap-2 pb-2">
          {activeTab === "webhooks" && (
            <>
              <button onClick={() => setSendTestOpen(true)} disabled={webhooks.length === 0}
                className="btn-outline text-xs py-1.5 px-3 gap-1.5 disabled:opacity-40">
                <Send size={11} /> Send Alert
              </button>
              <button onClick={() => setAddWebhookOpen(true)} className="btn-primary text-xs py-1.5 px-3 gap-1.5">
                <Plus size={11} /> Add Webhook
              </button>
            </>
          )}
          {activeTab === "rules" && (
            <button onClick={() => setAddRuleOpen(true)} className="btn-primary text-xs py-1.5 px-3 gap-1.5">
              <Plus size={11} /> Add Rule
            </button>
          )}
        </div>
      </div>

      {/* ── Webhooks tab ── */}
      {activeTab === "webhooks" && (
        <div className="flex flex-col gap-3">
          {webhooks.length === 0 && (
            <div className="card rounded-lg p-8 flex flex-col items-center gap-3 text-center">
              <Bell size={28} className="text-slate-700" />
              <p className="text-sm font-semibold text-white">No webhooks configured</p>
              <p className="text-xs text-slate-600 max-w-sm">Add a Slack Incoming Webhook or Microsoft Teams Incoming Webhook URL to start receiving alerts.</p>
              <button onClick={() => setAddWebhookOpen(true)} className="btn-primary text-xs py-2 px-4 mt-2">
                <Plus size={11} /> Add First Webhook
              </button>
            </div>
          )}

          {webhooks.map(wh => (
            <div key={wh.id} className="card rounded-lg p-4 flex items-center gap-4">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${wh.type === "slack" ? "bg-[#4A154B]/30" : "bg-[#0078D4]/20"}`}>
                {wh.type === "slack"
                  ? <span className="text-sm">💬</span>
                  : <span className="text-sm">🟦</span>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-bold text-white">{wh.name}</p>
                  <span className={`text-xs px-1.5 py-0.5 rounded font-semibold ${wh.type === "slack" ? "text-[#E01E5A] bg-[#E01E5A]/10" : "text-[#0078D4] bg-[#0078D4]/10"}`}>
                    {wh.type === "slack" ? "Slack" : "MS Teams"}
                  </span>
                  {wh.enabled ? <span className="badge-green">Active</span> : <span className="badge-red">Disabled</span>}
                </div>
                <MaskedUrl url={wh.url} />
                {wh.lastTested && (
                  <p className={`text-xs mt-0.5 ${wh.lastTestOk ? "text-green-400/70" : "text-red-400/70"}`}>
                    {wh.lastTestOk ? "✓" : "✗"} Last tested: {wh.lastTested}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {testResult[wh.id] && (
                  <span className={`text-xs ${testResult[wh.id].ok ? "text-green-400" : "text-red-400"}`}>
                    {testResult[wh.id].ok ? "✓ Test sent" : "✗ Failed"}
                  </span>
                )}
                <button onClick={() => testWebhook(wh)} disabled={testingId === wh.id}
                  className="btn-outline text-xs py-1.5 px-3 gap-1.5">
                  {testingId === wh.id ? <Loader size={10} className="animate-spin" /> : <Zap size={10} />}
                  Test
                </button>
                <button onClick={() => setWebhooks(prev => prev.map(w => w.id === wh.id ? { ...w, enabled: !w.enabled } : w))}
                  className="btn-ghost text-xs py-1.5 px-3">
                  {wh.enabled ? "Disable" : "Enable"}
                </button>
                <button onClick={() => setDeleteWebhook(wh)} className="p-1.5 text-slate-700 hover:text-red-400 transition-colors">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}

          {/* Setup guide */}
          <div className="card rounded-lg p-5 border border-white/5">
            <p className="text-xs font-semibold text-white mb-4 flex items-center gap-2">
              <Settings size={13} className="text-gold-400" /> Setup Guide
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-bold text-[#E01E5A] mb-2">Slack Incoming Webhook</p>
                <ol className="text-xs text-slate-500 space-y-1.5 list-decimal list-inside">
                  <li>Go to <span className="font-mono text-blue-400">api.slack.com/apps</span> → Create New App</li>
                  <li>Choose "From scratch", name it "Expleo Platform"</li>
                  <li>Enable <strong className="text-slate-300">Incoming Webhooks</strong> feature</li>
                  <li>Click <strong className="text-slate-300">Add New Webhook to Workspace</strong></li>
                  <li>Select the channel to post to and click Allow</li>
                  <li>Copy the Webhook URL and paste it above</li>
                </ol>
              </div>
              <div>
                <p className="text-xs font-bold text-[#0078D4] mb-2">Microsoft Teams Webhook</p>
                <ol className="text-xs text-slate-500 space-y-1.5 list-decimal list-inside">
                  <li>Open Microsoft Teams → go to the target channel</li>
                  <li>Click <strong className="text-slate-300">···</strong> next to the channel → Connectors</li>
                  <li>Find <strong className="text-slate-300">Incoming Webhook</strong> → Configure</li>
                  <li>Name it "Expleo Cloud Platform", upload an icon</li>
                  <li>Click Create, copy the webhook URL</li>
                  <li>Paste the URL above and click Test</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Rules tab ── */}
      {activeTab === "rules" && (
        <div className="card rounded-lg overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Rule", "Condition", "Severity", "Cooldown", "Last Fired", "Channels", "Status", ""].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rules.map(rule => (
                <tr key={rule.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 text-xs font-bold text-white">{rule.name}</td>
                  <td className="px-5 py-3 text-xs text-slate-500 max-w-[180px] truncate">{rule.condition}</td>
                  <td className="px-5 py-3"><span className={SEV_COLORS[rule.severity]}>{rule.severity}</span></td>
                  <td className="px-5 py-3 text-xs text-slate-500">{rule.cooldownMins > 0 ? `${rule.cooldownMins}m` : "None"}</td>
                  <td className="px-5 py-3 text-xs text-slate-600">{rule.lastFired ?? "Never"}</td>
                  <td className="px-5 py-3">
                    {rule.channels.length > 0
                      ? <span className="text-xs text-slate-400">{rule.channels.length} channel{rule.channels.length > 1 ? "s" : ""}</span>
                      : <span className="text-xs text-slate-700">None assigned</span>}
                  </td>
                  <td className="px-5 py-3">
                    <span className={rule.enabled ? "badge-green" : "badge-red"}>{rule.enabled ? "Active" : "Disabled"}</span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => setRules(prev => prev.map(r => r.id === rule.id ? { ...r, enabled: !r.enabled } : r))}
                        className="text-xs text-slate-600 hover:text-slate-300 transition-colors">
                        {rule.enabled ? "Disable" : "Enable"}
                      </button>
                      <button onClick={() => setDeleteRule(rule)} className="p-1 text-slate-700 hover:text-red-400 transition-colors">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── History tab ── */}
      {activeTab === "history" && (
        <div className="card rounded-lg overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Alert", "Severity", "Channel", "Type", "Sent", "Status"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.map(h => (
                <tr key={h.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 text-xs font-semibold text-white max-w-[220px] truncate">{h.title}</td>
                  <td className="px-5 py-3"><span className={SEV_COLORS[h.severity]}>{h.severity}</span></td>
                  <td className="px-5 py-3 text-xs text-slate-400">{h.channel}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold ${h.channelType === "slack" ? "text-[#E01E5A]" : "text-[#0078D4]"}`}>
                      {h.channelType === "slack" ? "Slack" : "Teams"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">{h.sentAt}</td>
                  <td className="px-5 py-3">
                    {h.ok
                      ? <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle size={11} /> Delivered</span>
                      : <span className="flex items-center gap-1 text-xs text-red-400"><XCircle size={11} /> Failed</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Modals ── */}
      <Modal open={addWebhookOpen} onClose={() => setAddWebhookOpen(false)} title="Add Webhook Channel">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            {(["slack", "teams"] as const).map(t => (
              <button key={t} onClick={() => setWebhookForm(f => ({ ...f, type: t }))}
                className={`p-4 rounded-lg border text-center transition-all ${webhookForm.type === t ? "border-gold-500/40 bg-gold-500/5" : "border-white/8"}`}>
                <div className="text-xl mb-1">{t === "slack" ? "💬" : "🟦"}</div>
                <p className="text-xs font-bold text-white">{t === "slack" ? "Slack" : "Microsoft Teams"}</p>
              </button>
            ))}
          </div>
          <div>
            <label className="section-label block mb-1.5">Channel Name</label>
            <input value={webhookForm.name} onChange={e => setWebhookForm(f => ({ ...f, name: e.target.value }))}
              placeholder={webhookForm.type === "slack" ? "e.g. #cloud-alerts" : "e.g. Cloud Ops Team"}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Webhook URL</label>
            <input value={webhookForm.url} onChange={e => setWebhookForm(f => ({ ...f, url: e.target.value }))}
              placeholder={webhookForm.type === "slack" ? "https://hooks.slack.com/services/T.../B.../..." : "https://your-org.webhook.office.com/..."}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors font-mono text-xs" />
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setAddWebhookOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={addWebhook} disabled={!webhookForm.name || !webhookForm.url} className="btn-primary">Add Webhook</button>
          </div>
        </div>
      </Modal>

      <Modal open={addRuleOpen} onClose={() => setAddRuleOpen(false)} title="Create Alert Rule">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Rule Name</label>
            <input value={ruleForm.name} onChange={e => setRuleForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Production CPU Alert"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Condition</label>
            <select value={ruleForm.condition} onChange={e => setRuleForm(f => ({ ...f, condition: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              {CONDITION_OPTIONS.map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">Severity</label>
              <select value={ruleForm.severity} onChange={e => setRuleForm(f => ({ ...f, severity: e.target.value as Severity }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {(["critical", "high", "medium", "low", "info"] as Severity[]).map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Cooldown (mins)</label>
              <input type="number" value={ruleForm.cooldownMins} onChange={e => setRuleForm(f => ({ ...f, cooldownMins: +e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
          </div>
          {webhooks.length > 0 && (
            <div>
              <label className="section-label block mb-1.5">Notify Channels</label>
              <div className="flex flex-col gap-1.5">
                {webhooks.map(wh => (
                  <label key={wh.id} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox"
                      checked={ruleForm.channels.includes(wh.id)}
                      onChange={e => setRuleForm(f => ({
                        ...f,
                        channels: e.target.checked ? [...f.channels, wh.id] : f.channels.filter(c => c !== wh.id),
                      }))}
                      className="accent-gold-500" />
                    <span className="text-xs text-slate-400">{wh.name} ({wh.type})</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setAddRuleOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={addRule} disabled={!ruleForm.name} className="btn-primary">Create Rule</button>
          </div>
        </div>
      </Modal>

      <Modal open={sendTestOpen} onClose={() => setSendTestOpen(false)} title="Send Alert">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Destination</label>
            <select value={testForm.webhookId} onChange={e => setTestForm(f => ({ ...f, webhookId: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              <option value="">Select webhook…</option>
              {webhooks.map(w => <option key={w.id} value={w.id}>{w.name} ({w.type})</option>)}
            </select>
          </div>
          <div>
            <label className="section-label block mb-1.5">Title</label>
            <input value={testForm.title} onChange={e => setTestForm(f => ({ ...f, title: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Message</label>
            <textarea value={testForm.message} onChange={e => setTestForm(f => ({ ...f, message: e.target.value }))} rows={3}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors resize-none" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Severity</label>
            <select value={testForm.severity} onChange={e => setTestForm(f => ({ ...f, severity: e.target.value as Severity }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              {(["critical", "high", "medium", "low", "info"] as Severity[]).map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setSendTestOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={sendCustomAlert} disabled={!testForm.webhookId || sendLoading} className="btn-primary gap-2">
              {sendLoading ? <Loader size={12} className="animate-spin" /> : <Send size={12} />}
              Send Alert
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deleteWebhook} onClose={() => setDeleteWebhook(null)}
        onConfirm={() => { setWebhooks(p => p.filter(w => w.id !== deleteWebhook?.id)); setDeleteWebhook(null); }}
        title="Remove Webhook" message={`Remove "${deleteWebhook?.name}"?`} confirmLabel="Remove" danger />
      <ConfirmDialog open={!!deleteRule} onClose={() => setDeleteRule(null)}
        onConfirm={() => { setRules(p => p.filter(r => r.id !== deleteRule?.id)); setDeleteRule(null); }}
        title="Delete Rule" message={`Delete rule "${deleteRule?.name}"?`} confirmLabel="Delete" danger />
    </div>
  );
}
