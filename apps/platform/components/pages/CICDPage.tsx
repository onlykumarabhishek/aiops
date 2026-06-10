"use client";
import { useState, useEffect, useRef } from "react";
import {
  GitBranch, GitCommit, Play, RotateCcw, CheckCircle, XCircle,
  Clock, Loader, Plus, ChevronDown, ChevronRight, ArrowRight,
  Code2, Zap, Package, Upload, Globe, AlertTriangle, Trash2
} from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";

type PipelineStatus = "idle" | "running" | "success" | "failed";
type StageStatus = "pending" | "running" | "success" | "failed" | "skipped";

interface Stage {
  id: string;
  name: string;
  icon: React.ReactNode;
  status: StageStatus;
  duration: string;
  logs: string[];
}

interface Pipeline {
  id: string;
  name: string;
  repo: string;
  branch: string;
  lastCommit: string;
  environment: "production" | "staging" | "development";
  status: PipelineStatus;
  triggeredBy: string;
  triggeredAt: string;
  stages: Stage[];
}

const ENV_COLORS = { production: "badge-red", staging: "badge-yellow", development: "badge-blue" } as const;

const BUILD_LOG_LINES = [
  "[00:00] 🔄 Cloning repository expleo/platform-api@main...",
  "[00:02] ✓  Repository cloned (depth=1, 142 files)",
  "[00:03] 📦 Installing dependencies (npm ci)...",
  "[00:08] ✓  828 packages installed in 5.2s",
  "[00:08] 🔍 Running ESLint...",
  "[00:10] ✓  No lint errors found",
  "[00:10] 🧪 Running test suite (jest)...",
  "[00:14] ✓  42 tests passed, 0 failed, 0 skipped",
  "[00:14] 🔐 Running security scan (snyk)...",
  "[00:18] ✓  No critical vulnerabilities found (2 low, auto-patched)",
  "[00:18] 🐳 Building Docker image...",
  "[00:28] ✓  Image built: expleo/platform-api:sha-a3f9b21 (182MB)",
  "[00:28] 📤 Pushing to ECR registry...",
  "[00:34] ✓  Pushed to 123456789012.dkr.ecr.ap-south-1.amazonaws.com/platform-api:latest",
  "[00:34] 🚀 Rolling deploy to ECS cluster prod-cluster...",
  "[00:42] ✓  Deployed 3/3 tasks healthy (zero-downtime rolling update)",
  "[00:42] 🌐 Preview URL: https://prod.expleo.cloud  (active)",
  "[00:43] ✓  Pipeline completed successfully in 43s",
];

const FAIL_LOG_LINES = [
  "[00:00] 🔄 Cloning repository expleo/platform-api@feature/auth-v2...",
  "[00:02] ✓  Repository cloned",
  "[00:02] 📦 Installing dependencies...",
  "[00:07] ✓  828 packages installed",
  "[00:07] 🧪 Running test suite...",
  "[00:11] ✗  FAIL src/auth/__tests__/token.test.ts",
  "[00:11]     ● TokenService › should refresh expired tokens",
  "[00:11]       Expected: 200, Received: 401",
  "[00:11] ✗  3 tests failed, 39 passed",
  "[00:11] ❌ Pipeline failed at 'Test' stage. Deploy aborted.",
];

const INIT_PIPELINES: Pipeline[] = [
  {
    id: "p1", name: "platform-api", repo: "expleo/platform-api", branch: "main",
    lastCommit: "fix: improve auth token refresh logic (a3f9b21)",
    environment: "production", status: "success", triggeredBy: "John", triggeredAt: "14m ago",
    stages: [
      { id: "s1", name: "Clone", icon: <GitCommit size={12} />, status: "success", duration: "2s", logs: [] },
      { id: "s2", name: "Install", icon: <Package size={12} />, status: "success", duration: "5s", logs: [] },
      { id: "s3", name: "Test", icon: <CheckCircle size={12} />, status: "success", duration: "4s", logs: [] },
      { id: "s4", name: "Scan", icon: <AlertTriangle size={12} />, status: "success", duration: "4s", logs: [] },
      { id: "s5", name: "Build", icon: <Code2 size={12} />, status: "success", duration: "10s", logs: [] },
      { id: "s6", name: "Push", icon: <Upload size={12} />, status: "success", duration: "6s", logs: [] },
      { id: "s7", name: "Deploy", icon: <Zap size={12} />, status: "success", duration: "8s", logs: [] },
    ],
  },
  {
    id: "p2", name: "frontend-app", repo: "expleo/frontend-app", branch: "feature/auth-v2",
    lastCommit: "feat: redesign auth flow UI (c72d4f0)",
    environment: "staging", status: "failed", triggeredBy: "Priya Nair", triggeredAt: "32m ago",
    stages: [
      { id: "s1", name: "Clone", icon: <GitCommit size={12} />, status: "success", duration: "1s", logs: [] },
      { id: "s2", name: "Install", icon: <Package size={12} />, status: "success", duration: "4s", logs: [] },
      { id: "s3", name: "Test", icon: <CheckCircle size={12} />, status: "failed", duration: "4s", logs: FAIL_LOG_LINES.slice(4) },
      { id: "s4", name: "Scan", icon: <AlertTriangle size={12} />, status: "skipped", duration: "—", logs: [] },
      { id: "s5", name: "Build", icon: <Code2 size={12} />, status: "skipped", duration: "—", logs: [] },
      { id: "s6", name: "Push", icon: <Upload size={12} />, status: "skipped", duration: "—", logs: [] },
      { id: "s7", name: "Deploy", icon: <Zap size={12} />, status: "skipped", duration: "—", logs: [] },
    ],
  },
  {
    id: "p3", name: "ml-inference-svc", repo: "expleo/ml-inference", branch: "main",
    lastCommit: "perf: batch inference optimization (8b1c3e9)",
    environment: "production", status: "idle", triggeredBy: "Rohan Mehta", triggeredAt: "2h ago",
    stages: [
      { id: "s1", name: "Clone", icon: <GitCommit size={12} />, status: "success", duration: "2s", logs: [] },
      { id: "s2", name: "Install", icon: <Package size={12} />, status: "success", duration: "8s", logs: [] },
      { id: "s3", name: "Test", icon: <CheckCircle size={12} />, status: "success", duration: "12s", logs: [] },
      { id: "s4", name: "Scan", icon: <AlertTriangle size={12} />, status: "success", duration: "5s", logs: [] },
      { id: "s5", name: "Build", icon: <Code2 size={12} />, status: "success", duration: "22s", logs: [] },
      { id: "s6", name: "Push", icon: <Upload size={12} />, status: "success", duration: "9s", logs: [] },
      { id: "s7", name: "Deploy", icon: <Zap size={12} />, status: "success", duration: "14s", logs: [] },
    ],
  },
];

const STAGE_COLORS: Record<StageStatus, string> = {
  pending: "text-slate-600 border-white/10 bg-transparent",
  running: "text-blue-400 border-blue-500/30 bg-blue-500/10 animate-pulse",
  success: "text-green-400 border-green-500/30 bg-green-500/10",
  failed: "text-red-400 border-red-500/30 bg-red-500/10",
  skipped: "text-slate-700 border-white/5 bg-transparent",
};

export default function CICDPage() {
  const [pipelines, setPipelines] = useState<Pipeline[]>(INIT_PIPELINES);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [expandedLogs, setExpandedLogs] = useState<string | null>(null);
  const [liveLog, setLiveLog] = useState<string[]>([]);
  const [logLineIndex, setLogLineIndex] = useState(0);
  const [addPipelineOpen, setAddPipelineOpen] = useState(false);
  const [deletePipeline, setDeletePipeline] = useState<Pipeline | null>(null);
  const [form, setForm] = useState({ name: "", repo: "", branch: "main", environment: "staging" as Pipeline["environment"] });
  const logRef = useRef<HTMLDivElement>(null);

  // Stream log lines during a run
  useEffect(() => {
    if (runningId === null) return;
    if (logLineIndex >= BUILD_LOG_LINES.length) return;
    const timeout = setTimeout(() => {
      setLiveLog(prev => [...prev, BUILD_LOG_LINES[logLineIndex]]);
      setLogLineIndex(i => i + 1);
      logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
    }, 500);
    return () => clearTimeout(timeout);
  }, [runningId, logLineIndex]);

  const runPipeline = (id: string) => {
    if (runningId) return;
    setRunningId(id);
    setLiveLog([]);
    setLogLineIndex(0);
    setExpandedLogs(id);

    // Update stages progressively
    const stageDelays = [0, 2500, 8000, 12500, 17000, 28000, 35000];
    setPipelines(prev => prev.map(p => p.id === id ? {
      ...p, status: "running",
      stages: p.stages.map((s, i) => ({ ...s, status: i === 0 ? "running" : "pending" }))
    } : p));

    stageDelays.forEach((delay, i) => {
      setTimeout(() => {
        setPipelines(prev => prev.map(p => {
          if (p.id !== id) return p;
          const stages = p.stages.map((s, j) => ({
            ...s,
            status: j < i ? "success" : j === i ? "running" : "pending"
          } as Stage));
          return { ...p, stages };
        }));
      }, delay);
    });

    // Finish
    setTimeout(() => {
      setPipelines(prev => prev.map(p => p.id !== id ? p : {
        ...p, status: "success", triggeredAt: "Just now",
        stages: p.stages.map(s => ({ ...s, status: "success" as StageStatus })),
      }));
      setRunningId(null);
    }, 43500);
  };

  const rollback = (id: string) => {
    setPipelines(prev => prev.map(p => p.id === id ? { ...p, status: "idle", triggeredAt: "Rolled back just now" } : p));
  };

  const handleAddPipeline = () => {
    if (!form.name || !form.repo) return;
    const newPipeline: Pipeline = {
      id: `p${Date.now()}`, ...form, lastCommit: "Initial configuration",
      status: "idle", triggeredBy: "John", triggeredAt: "Just now",
      stages: [
        { id: "s1", name: "Clone", icon: <GitCommit size={12} />, status: "pending", duration: "—", logs: [] },
        { id: "s2", name: "Install", icon: <Package size={12} />, status: "pending", duration: "—", logs: [] },
        { id: "s3", name: "Test", icon: <CheckCircle size={12} />, status: "pending", duration: "—", logs: [] },
        { id: "s4", name: "Scan", icon: <AlertTriangle size={12} />, status: "pending", duration: "—", logs: [] },
        { id: "s5", name: "Build", icon: <Code2 size={12} />, status: "pending", duration: "—", logs: [] },
        { id: "s6", name: "Push", icon: <Upload size={12} />, status: "pending", duration: "—", logs: [] },
        { id: "s7", name: "Deploy", icon: <Zap size={12} />, status: "pending", duration: "—", logs: [] },
      ],
    };
    setPipelines(prev => [newPipeline, ...prev]);
    setForm({ name: "", repo: "", branch: "main", environment: "staging" });
    setAddPipelineOpen(false);
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Pipelines", value: pipelines.length.toString(), sub: "configured" },
          { label: "Last 24h Runs", value: "18", sub: "14 passed · 4 failed" },
          { label: "Success Rate", value: "77.8%", sub: "last 30 days" },
          { label: "Avg Deploy Time", value: "43s", sub: "p95: 72s" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-white">Pipelines</p>
        <button onClick={() => setAddPipelineOpen(true)} className="btn-primary text-xs py-1.5 px-3">
          <Plus size={12} /> New Pipeline
        </button>
      </div>

      {/* Pipeline cards */}
      <div className="flex flex-col gap-4">
        {pipelines.map(pipeline => (
          <div key={pipeline.id} className="card rounded-lg overflow-hidden">
            {/* Pipeline header */}
            <div className="p-4 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-bold text-white">{pipeline.name}</p>
                  <span className={ENV_COLORS[pipeline.environment]}>{pipeline.environment}</span>
                  <span className={
                    pipeline.status === "success" ? "badge-green" :
                    pipeline.status === "failed" ? "badge-red" :
                    pipeline.status === "running" ? "badge-blue" : "text-xs text-slate-600"
                  }>{pipeline.status}</span>
                </div>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  <span className="flex items-center gap-1 text-xs text-slate-600"><GitBranch size={10} />{pipeline.repo}@{pipeline.branch}</span>
                  <span className="flex items-center gap-1 text-xs text-slate-700"><GitCommit size={10} />{pipeline.lastCommit.slice(0, 50)}</span>
                  <span className="text-xs text-slate-700">{pipeline.triggeredBy} · {pipeline.triggeredAt}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => runPipeline(pipeline.id)}
                  disabled={!!runningId}
                  className="btn-primary text-xs py-1.5 px-3 gap-1.5"
                >
                  {runningId === pipeline.id ? <Loader size={11} className="animate-spin" /> : <Play size={11} />}
                  {runningId === pipeline.id ? "Running…" : "Run"}
                </button>
                <button onClick={() => rollback(pipeline.id)} className="btn-outline text-xs py-1.5 px-3 gap-1.5" title="Rollback">
                  <RotateCcw size={11} /> Rollback
                </button>
                <button onClick={() => setDeletePipeline(pipeline)} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors"><Trash2 size={13} /></button>
              </div>
            </div>

            {/* Stage pipeline visual */}
            <div className="px-4 pb-3 flex items-center gap-1 overflow-x-auto">
              {pipeline.stages.map((stage, i) => (
                <div key={stage.id} className="flex items-center gap-1 shrink-0">
                  <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-medium transition-all ${STAGE_COLORS[stage.status]}`}>
                    {stage.status === "running" ? <Loader size={10} className="animate-spin" /> : stage.icon}
                    <span>{stage.name}</span>
                    {stage.duration !== "—" && <span className="opacity-60 text-xs">{stage.duration}</span>}
                  </div>
                  {i < pipeline.stages.length - 1 && <ArrowRight size={10} className="text-slate-700 shrink-0" />}
                </div>
              ))}
            </div>

            {/* Live log output */}
            {expandedLogs === pipeline.id && (
              <div className="border-t border-white/5">
                <div ref={pipeline.id === runningId ? logRef : undefined}
                  className="bg-navy-950 max-h-56 overflow-y-auto p-4 font-mono text-xs space-y-1">
                  {(pipeline.id === runningId ? liveLog : BUILD_LOG_LINES).map((line, i) => (
                    <div key={i} className={`${line.includes("✗") || line.includes("✘") || line.includes("❌") ? "text-red-400" : line.includes("✓") || line.includes("✅") ? "text-green-400" : "text-slate-400"}`}>
                      {line}
                    </div>
                  ))}
                  {pipeline.id === runningId && logLineIndex < BUILD_LOG_LINES.length && (
                    <div className="flex items-center gap-2 text-blue-400"><Loader size={10} className="animate-spin" /> Processing…</div>
                  )}
                </div>
              </div>
            )}

            {/* Show/hide logs toggle */}
            <button onClick={() => setExpandedLogs(prev => prev === pipeline.id ? null : pipeline.id)}
              className="w-full flex items-center justify-center gap-1.5 py-2 text-xs text-slate-700 hover:text-slate-500 border-t border-white/5 transition-colors">
              {expandedLogs === pipeline.id ? <><ChevronDown size={10} /> Hide logs</> : <><ChevronRight size={10} /> View logs</>}
            </button>
          </div>
        ))}
      </div>

      {/* Add pipeline modal */}
      <Modal open={addPipelineOpen} onClose={() => setAddPipelineOpen(false)} title="New Pipeline">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Pipeline Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. my-service"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Repository</label>
            <input value={form.repo} onChange={e => setForm(f => ({ ...f, repo: e.target.value }))}
              placeholder="org/repo-name"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors font-mono" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">Branch</label>
              <input value={form.branch} onChange={e => setForm(f => ({ ...f, branch: e.target.value }))}
                placeholder="main"
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors font-mono" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Environment</label>
              <select value={form.environment} onChange={e => setForm(f => ({ ...f, environment: e.target.value as Pipeline["environment"] }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-1">
            <button onClick={() => setAddPipelineOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAddPipeline} className="btn-primary">Create Pipeline</button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!deletePipeline} onClose={() => setDeletePipeline(null)}
        onConfirm={() => { setPipelines(p => p.filter(pp => pp.id !== deletePipeline?.id)); setDeletePipeline(null); }}
        title="Delete Pipeline" message={`Remove pipeline "${deletePipeline?.name}"?`} confirmLabel="Delete" danger />
    </div>
  );
}
