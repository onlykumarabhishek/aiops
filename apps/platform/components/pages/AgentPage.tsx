"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Bot, Play, Trash2, ChevronDown, ChevronRight,
  CheckCircle2, XCircle, Loader2, Brain, Wrench,
  Eye, AlertTriangle, Clock, Sparkles, History, X,
} from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────
type StepType = "thought" | "tool_call" | "observation" | "finish" | "error" | "awaiting_approval";

interface AgentStep {
  id?:         string;
  stepIndex:   number;
  type:        StepType;
  content:     string;
  toolName?:   string;
  toolParams?: Record<string, unknown>;
  toolResult?: string;
  createdAt?:  string;
}

interface AgentRun {
  id:        string;
  goal:      string;
  status:    "running" | "completed" | "failed" | "awaiting_approval";
  result:    string;
  createdAt: string;
  maxSteps:  number;
  steps?:    AgentStep[];
}

// ── Step-type config ──────────────────────────────────────────────────────────
const STEP_CONFIG: Record<StepType, { icon: React.ReactNode; label: string; color: string; bg: string }> = {
  thought:            { icon: <Brain className="w-3.5 h-3.5" />,          label: "Thinking",     color: "text-purple-400",  bg: "bg-purple-500/10 border-purple-500/20" },
  tool_call:          { icon: <Wrench className="w-3.5 h-3.5" />,         label: "Tool Call",    color: "text-blue-400",    bg: "bg-blue-500/10 border-blue-500/20" },
  observation:        { icon: <Eye className="w-3.5 h-3.5" />,            label: "Observation",  color: "text-emerald-400", bg: "bg-emerald-500/10 border-emerald-500/20" },
  finish:             { icon: <CheckCircle2 className="w-3.5 h-3.5" />,   label: "Finished",     color: "text-green-400",   bg: "bg-green-500/10 border-green-500/20" },
  error:              { icon: <XCircle className="w-3.5 h-3.5" />,        label: "Error",        color: "text-red-400",     bg: "bg-red-500/10 border-red-500/20" },
  awaiting_approval:  { icon: <AlertTriangle className="w-3.5 h-3.5" />,  label: "Needs Approval", color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20" },
};

const STATUS_BADGE: Record<AgentRun["status"], string> = {
  running:            "bg-blue-500/15 text-blue-400 border border-blue-500/30",
  completed:          "bg-green-500/15 text-green-400 border border-green-500/30",
  failed:             "bg-red-500/15 text-red-400 border border-red-500/30",
  awaiting_approval:  "bg-amber-500/15 text-amber-400 border border-amber-500/30",
};

// ── Suggested goals ───────────────────────────────────────────────────────────
const SUGGESTED_GOALS = [
  "Audit all connected cloud accounts for security issues and create incidents for critical findings",
  "Check cost optimisation opportunities across all accounts and summarise the top savings",
  "Scan for infrastructure drift and report what changed",
  "Review all open incidents and check if self-healing rules can address them",
  "Give me a full platform health report: incidents, budget, drift, and compliance",
];

// ── StepCard ──────────────────────────────────────────────────────────────────
function StepCard({ step }: { step: AgentStep }) {
  const [open, setOpen] = useState(step.type !== "observation");
  const cfg = STEP_CONFIG[step.type];

  let parsedResult: unknown = null;
  if (step.toolResult) {
    try { parsedResult = JSON.parse(step.toolResult); } catch { parsedResult = step.toolResult; }
  }

  return (
    <div className={`rounded-lg border text-xs ${cfg.bg} overflow-hidden`}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:opacity-80"
      >
        <span className={cfg.color}>{cfg.icon}</span>
        <span className={`font-semibold ${cfg.color}`}>{cfg.label}</span>
        {step.toolName && step.toolName !== "finish" && (
          <span className="ml-1 font-mono text-slate-400 bg-slate-800/60 px-1.5 py-0.5 rounded">
            {step.toolName}
          </span>
        )}
        <span className="ml-auto text-slate-600">{open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-2 border-t border-white/5">
          {step.content && (
            <p className="text-slate-300 mt-2 leading-relaxed whitespace-pre-wrap">{step.content}</p>
          )}

          {step.toolParams && Object.keys(step.toolParams).length > 0 && (
            <div className="mt-2">
              <p className="text-slate-500 mb-1 font-medium">Params</p>
              <pre className="font-mono text-slate-400 bg-slate-900/60 p-2 rounded text-[10px] overflow-x-auto">
                {JSON.stringify(step.toolParams, null, 2)}
              </pre>
            </div>
          )}

          {parsedResult !== null && (
            <div className="mt-2">
              <p className="text-slate-500 mb-1 font-medium">Result</p>
              <pre className="font-mono text-slate-400 bg-slate-900/60 p-2 rounded text-[10px] overflow-x-auto max-h-48">
                {typeof parsedResult === "string" ? parsedResult : JSON.stringify(parsedResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── RunHistory ────────────────────────────────────────────────────────────────
function RunHistory({
  runs, onSelect, onDelete, activeRunId,
}: {
  runs: AgentRun[];
  onSelect: (run: AgentRun) => void;
  onDelete: (id: string) => void;
  activeRunId?: string;
}) {
  return (
    <div className="space-y-1.5">
      {runs.map(r => (
        <div
          key={r.id}
          className={`group flex items-start gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors
            ${r.id === activeRunId
              ? "border-blue-500/40 bg-blue-500/10"
              : "border-white/5 bg-white/2 hover:bg-white/5"}`}
          onClick={() => onSelect(r)}
        >
          <span className={`text-xs px-1.5 py-0.5 rounded font-medium shrink-0 mt-0.5 ${STATUS_BADGE[r.status]}`}>
            {r.status}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-slate-300 truncate">{r.goal}</p>
            <p className="text-[10px] text-slate-600 mt-0.5">
              {new Date(r.createdAt).toLocaleString()}
            </p>
          </div>
          <button
            onClick={e => { e.stopPropagation(); onDelete(r.id); }}
            className="opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-opacity shrink-0 mt-0.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      {runs.length === 0 && (
        <p className="text-xs text-slate-600 text-center py-4">No runs yet. Start your first agent task above.</p>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AgentPage() {
  const [goal, setGoal] = useState("");
  const [maxSteps, setMaxSteps] = useState(12);
  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [currentRun, setCurrentRun] = useState<AgentRun | null>(null);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef  = useRef<AbortController | null>(null);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  // Auto-scroll when steps update
  useEffect(() => { scrollToBottom(); }, [steps, scrollToBottom]);

  // Load run history on mount
  useEffect(() => {
    fetch("/api/agent/run")
      .then(r => r.json())
      .then((d: { runs?: AgentRun[] }) => { if (d.runs) setRuns(d.runs); })
      .catch(() => null);
  }, []);

  const startRun = async () => {
    if (!goal.trim() || isRunning) return;
    setError("");
    setSteps([]);
    setCurrentRun(null);
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: goal.trim(), maxSteps }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const err = await response.json() as { error?: string };
        throw new Error(err.error ?? "Failed to start agent");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const json = line.slice(5).trim();
          if (!json) continue;

          try {
            const event = JSON.parse(json) as {
              type?: string; runId?: string; goal?: string;
              stepIndex?: number; content?: string; toolName?: string;
              toolParams?: Record<string, unknown>; toolResult?: string;
            };

            if (event.type === "run_start") {
              setCurrentRun({ id: event.runId!, goal: event.goal!, status: "running", result: "", createdAt: new Date().toISOString(), maxSteps });
            } else if (event.type === "stream_end") {
              // Reload full run from server for canonical state
              const res = await fetch(`/api/agent/run?id=${event.runId}`);
              const data = await res.json() as { run?: AgentRun };
              if (data.run) {
                setCurrentRun(data.run);
                setRuns(prev => [{ ...data.run!, steps: undefined }, ...prev.filter(r => r.id !== data.run!.id)]);
              }
            } else if (event.type && event.type !== "run_start") {
              const step: AgentStep = {
                stepIndex: event.stepIndex ?? 0,
                type:      event.type as StepType,
                content:   event.content ?? "",
                toolName:  event.toolName,
                toolParams: event.toolParams,
                toolResult: event.toolResult,
              };
              setSteps(prev => [...prev, step]);
            }
          } catch { /* malformed SSE chunk */ }
        }
      }
    } catch (err: unknown) {
      if ((err as { name?: string }).name !== "AbortError") {
        setError((err as Error).message);
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const stopRun = () => {
    abortRef.current?.abort();
    setIsRunning(false);
  };

  const selectRun = async (run: AgentRun) => {
    setShowHistory(false);
    const res = await fetch(`/api/agent/run?id=${run.id}`);
    const data = await res.json() as { run?: AgentRun };
    if (data.run) {
      setCurrentRun(data.run);
      setSteps(data.run.steps ?? []);
      setGoal(data.run.goal);
    }
  };

  const deleteRun = async (id: string) => {
    await fetch(`/api/agent/run?id=${id}`, { method: "DELETE" });
    setRuns(prev => prev.filter(r => r.id !== id));
    if (currentRun?.id === id) { setCurrentRun(null); setSteps([]); }
  };

  const statusIcon = currentRun ? (
    currentRun.status === "running"            ? <Loader2 className="w-4 h-4 animate-spin text-blue-400" /> :
    currentRun.status === "completed"          ? <CheckCircle2 className="w-4 h-4 text-green-400" /> :
    currentRun.status === "failed"             ? <XCircle className="w-4 h-4 text-red-400" /> :
    currentRun.status === "awaiting_approval"  ? <AlertTriangle className="w-4 h-4 text-amber-400" /> :
    null
  ) : null;

  return (
    <div className="flex flex-col h-full min-h-0 gap-4">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-purple-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">AI Agent Orchestrator</h2>
            <p className="text-xs text-slate-500">Autonomous multi-step cloud ops — ReAct loop with tool execution</p>
          </div>
        </div>
        <button
          onClick={() => setShowHistory(h => !h)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-white/10 text-slate-400 hover:text-white hover:border-white/20 transition-colors"
        >
          <History className="w-3.5 h-3.5" />
          History ({runs.length})
        </button>
      </div>

      {/* ── History panel ──────────────────────────────────────────────────── */}
      {showHistory && (
        <div className="rounded-xl border border-white/10 bg-navy-900/60 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-300">Recent Runs</h3>
            <button onClick={() => setShowHistory(false)}><X className="w-3.5 h-3.5 text-slate-500" /></button>
          </div>
          <RunHistory runs={runs} onSelect={selectRun} onDelete={deleteRun} activeRunId={currentRun?.id} />
        </div>
      )}

      {/* ── Goal input ─────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-white/10 bg-navy-900/60 p-4 space-y-3">
        <label className="text-xs font-medium text-slate-400">Agent Goal</label>
        <textarea
          value={goal}
          onChange={e => setGoal(e.target.value)}
          disabled={isRunning}
          rows={3}
          placeholder="Describe what you want the agent to accomplish…"
          className="w-full bg-navy-950/60 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 resize-none focus:outline-none focus:border-purple-500/50 disabled:opacity-50"
        />

        {/* Suggested goals */}
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_GOALS.map(s => (
            <button
              key={s}
              onClick={() => setGoal(s)}
              disabled={isRunning}
              className="text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-slate-500 hover:text-slate-300 hover:border-white/20 transition-colors disabled:opacity-40 truncate max-w-xs"
            >
              {s.slice(0, 55)}…
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Max steps:</span>
            <select
              value={maxSteps}
              onChange={e => setMaxSteps(Number(e.target.value))}
              disabled={isRunning}
              className="bg-navy-950 border border-white/10 rounded px-2 py-0.5 text-white text-xs focus:outline-none disabled:opacity-50"
            >
              {[5, 8, 12, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>

          <div className="ml-auto flex gap-2">
            {isRunning ? (
              <button
                onClick={stopRun}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 text-xs hover:bg-red-500/30 transition-colors"
              >
                <XCircle className="w-3.5 h-3.5" /> Stop
              </button>
            ) : (
              <button
                onClick={startRun}
                disabled={!goal.trim()}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-purple-600 text-white text-xs hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Play className="w-3.5 h-3.5" /> Run Agent
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
          <XCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ── Execution panel ────────────────────────────────────────────────── */}
      {(steps.length > 0 || isRunning) && (
        <div className="flex-1 rounded-xl border border-white/10 bg-navy-900/60 flex flex-col min-h-0 overflow-hidden">
          {/* Run header */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5 shrink-0">
            {statusIcon}
            {isRunning && !currentRun && <Loader2 className="w-4 h-4 animate-spin text-blue-400" />}
            <span className="text-xs font-medium text-slate-300 truncate flex-1">
              {currentRun?.goal ?? goal}
            </span>
            {currentRun && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGE[currentRun.status]}`}>
                {currentRun.status.replace("_", " ")}
              </span>
            )}
            <span className="text-xs text-slate-600 shrink-0 flex items-center gap-1">
              <Clock className="w-3 h-3" /> {steps.length} steps
            </span>
          </div>

          {/* Steps */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
            {steps.map((s, i) => (
              <StepCard key={`${s.stepIndex}-${i}`} step={s} />
            ))}

            {isRunning && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-purple-500/20 bg-purple-500/10 text-xs text-purple-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Agent is thinking…
              </div>
            )}

            {currentRun?.status === "completed" && currentRun.result && (
              <div className="p-3 rounded-lg border border-green-500/20 bg-green-500/10 text-xs text-green-300 leading-relaxed">
                <p className="font-semibold mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Final Summary
                </p>
                <p className="text-slate-300 whitespace-pre-wrap">{currentRun.result}</p>
              </div>
            )}

            {currentRun?.status === "awaiting_approval" && (
              <div className="p-3 rounded-lg border border-amber-500/20 bg-amber-500/10 text-xs text-amber-300">
                <p className="font-semibold mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Awaiting Approval
                </p>
                <p className="text-slate-300">The agent wants to perform a high-risk action. Review and approve it on the <strong>Infra Approvals</strong> page.</p>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>
      )}

      {/* ── Empty state ────────────────────────────────────────────────────── */}
      {steps.length === 0 && !isRunning && (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-12">
          <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
            <Bot className="w-7 h-7 text-purple-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-400">Autonomous Agent Ready</p>
            <p className="text-xs text-slate-600 mt-1 max-w-xs">
              Describe a multi-step cloud ops goal above. The agent will plan, execute tools, and report back — pausing for approval on risky actions.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2 text-[10px] text-slate-600">
            {["Security Audit", "Cost Optimisation", "Drift Analysis", "Incident Triage", "Platform Health", "Compliance Check"].map(t => (
              <span key={t} className="px-2 py-1 rounded-md border border-white/5 bg-white/2">{t}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
