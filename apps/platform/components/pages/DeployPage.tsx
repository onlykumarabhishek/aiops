"use client";
import { useState } from "react";
import {
  Play, Upload, GitBranch, Package, CheckCircle,
  Loader, Terminal, ChevronDown, Plus, Trash2
} from "lucide-react";

const SAMPLE_CODE = `# Expleo Cloud — FastAPI Inference Service
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import uvicorn

app = FastAPI(title="Expleo AI Service", version="1.0.0")

class InferenceRequest(BaseModel):
    prompt: str
    max_tokens: int = 256
    temperature: float = 0.7

class InferenceResponse(BaseModel):
    output: str
    tokens_used: int
    latency_ms: float

@app.get("/health")
async def health():
    return {"status": "healthy", "version": "1.0.0"}

@app.post("/v1/infer", response_model=InferenceResponse)
async def infer(req: InferenceRequest):
    # AI inference logic here
    return InferenceResponse(
        output="Response from Expleo AI model",
        tokens_used=128,
        latency_ms=42.3
    )

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8080)
`;

const BUILD_LOG = [
  { t: "00:01", msg: "→ Pulling base image python:3.11-slim", type: "info" },
  { t: "00:03", msg: "→ Installing dependencies from requirements.txt", type: "info" },
  { t: "00:08", msg: "✓ Dependencies installed (42 packages)", type: "success" },
  { t: "00:09", msg: "→ Running security scan…", type: "info" },
  { t: "00:11", msg: "✓ No vulnerabilities detected", type: "success" },
  { t: "00:12", msg: "→ Building container image…", type: "info" },
  { t: "00:18", msg: "✓ Image built: expleo-api:sha-a3f91b2 (148 MB)", type: "success" },
  { t: "00:19", msg: "→ Pushing to Expleo Container Registry…", type: "info" },
  { t: "00:22", msg: "✓ Image pushed successfully", type: "success" },
  { t: "00:23", msg: "→ Rolling deployment to prod-cluster-01…", type: "info" },
  { t: "00:26", msg: "✓ 3/3 replicas healthy — deployment complete!", type: "success" },
];

const envVars = [
  { key: "EXPLEO_API_KEY", value: "••••••••••••••••", secret: true },
  { key: "MODEL_ENDPOINT", value: "https://infer.expleo.cloud/v1", secret: false },
  { key: "MAX_CONCURRENCY", value: "64", secret: false },
];

const deployments = [
  { id: "expleo-api-v2.4.1", status: "running", env: "production", time: "2m ago", sha: "a3f91b2" },
  { id: "expleo-api-v2.4.0", status: "running", env: "staging", time: "1h ago", sha: "c19d4e8" },
  { id: "expleo-api-v2.3.9", status: "stopped", env: "production", time: "2d ago", sha: "f74b2a1" },
];

export default function DeployPage() {
  const [code, setCode] = useState(SAMPLE_CODE);
  const [deploying, setDeploying] = useState(false);
  const [deployed, setDeployed] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [logStep, setLogStep] = useState(0);
  const [runtime, setRuntime] = useState("python:3.11");
  const [region, setRegion] = useState("ap-south-1");

  const handleDeploy = () => {
    setDeploying(true);
    setShowLogs(true);
    setDeployed(false);
    setLogStep(0);
    let step = 0;
    const interval = setInterval(() => {
      step++;
      setLogStep(step);
      if (step >= BUILD_LOG.length) {
        clearInterval(interval);
        setDeploying(false);
        setDeployed(true);
      }
    }, 600);
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left: Editor + Config */}
      <div className="flex flex-col flex-1 overflow-hidden border-r border-white/5">
        {/* Editor header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5 bg-navy-900/50 shrink-0">
          <div className="flex items-center gap-2">
            <GitBranch size={13} className="text-gold-500" />
            <span className="text-xs text-slate-400 font-mono">main</span>
            <span className="text-slate-700">·</span>
            <span className="text-xs text-slate-600 font-mono">app/main.py</span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={runtime}
              onChange={e => setRuntime(e.target.value)}
              className="text-xs bg-navy-900 border border-white/8 text-slate-400 rounded px-2 py-1 outline-none"
            >
              <option value="python:3.11">Python 3.11</option>
              <option value="node:20">Node.js 20</option>
              <option value="go:1.22">Go 1.22</option>
              <option value="java:21">Java 21</option>
            </select>
            <select
              value={region}
              onChange={e => setRegion(e.target.value)}
              className="text-xs bg-navy-900 border border-white/8 text-slate-400 rounded px-2 py-1 outline-none"
            >
              <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              <option value="us-east-1">us-east-1 (Virginia)</option>
              <option value="eu-west-1">eu-west-1 (Ireland)</option>
              <option value="ap-east-1">ap-east-1 (Singapore)</option>
            </select>
          </div>
        </div>

        {/* Code editor */}
        <div className="flex-1 overflow-hidden relative">
          {/* Line numbers */}
          <div className="absolute left-0 top-0 bottom-0 w-10 bg-[#050C18] border-r border-white/4 flex flex-col pt-4 items-end pr-2 pointer-events-none overflow-hidden">
            {code.split("\n").map((_, i) => (
              <span key={i} className="text-navy-700 text-xs leading-[1.7] font-mono">{i + 1}</span>
            ))}
          </div>
          <textarea
            value={code}
            onChange={e => setCode(e.target.value)}
            className="code-area pl-12 absolute inset-0"
            spellCheck={false}
          />
        </div>

        {/* Env vars */}
        <div className="border-t border-white/5 bg-navy-900/50 p-3 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="section-label">Environment Variables</span>
            <button className="text-xs text-gold-500/70 hover:text-gold-400 flex items-center gap-1">
              <Plus size={11} /> Add
            </button>
          </div>
          <div className="flex flex-col gap-1">
            {envVars.map(v => (
              <div key={v.key} className="flex items-center gap-2 text-xs font-mono">
                <span className="text-blue-400 w-40 truncate">{v.key}</span>
                <span className="text-slate-500">=</span>
                <span className="text-green-400 flex-1 truncate">{v.value}</span>
                <button className="text-slate-700 hover:text-red-400 transition-colors">
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Deploy button */}
        <div className="border-t border-white/5 px-4 py-3 flex items-center gap-3 shrink-0">
          <button
            onClick={handleDeploy}
            disabled={deploying}
            className="btn-primary gap-2"
          >
            {deploying ? <Loader size={13} className="animate-spin" /> : <Play size={13} />}
            {deploying ? "Deploying…" : deployed ? "Re-Deploy" : "Deploy to Cloud"}
          </button>
          <button className="btn-ghost gap-2">
            <Upload size={13} /> Import from Git
          </button>
          {deployed && (
            <div className="flex items-center gap-1.5 ml-auto">
              <CheckCircle size={13} className="text-green-400" />
              <span className="text-xs text-green-400 font-semibold">Live at expleo-api.expleo.cloud</span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Logs + Deployments */}
      <div className="w-80 flex flex-col overflow-hidden">
        {/* Build log */}
        <div className="flex-1 overflow-hidden flex flex-col border-b border-white/5">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/5 shrink-0">
            <Terminal size={12} className="text-gold-500" />
            <span className="text-xs font-semibold text-slate-400">Build Log</span>
            {deploying && <Loader size={11} className="animate-spin text-gold-500 ml-auto" />}
          </div>
          <div className="flex-1 overflow-y-auto p-3 bg-[#050C18]">
            {showLogs ? (
              <div className="flex flex-col gap-1">
                {BUILD_LOG.slice(0, logStep).map((line, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs font-mono">
                    <span className="text-slate-700 shrink-0">{line.t}</span>
                    <span className={line.type === "success" ? "text-green-400" : "text-slate-400"}>
                      {line.msg}
                    </span>
                  </div>
                ))}
                {deploying && (
                  <div className="flex items-center gap-2 text-xs font-mono mt-1">
                    <span className="text-gold-500 animate-pulse">▋</span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-700 font-mono">Waiting for deployment…</p>
            )}
          </div>
        </div>

        {/* Active deployments */}
        <div className="shrink-0">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/5">
            <Package size={12} className="text-gold-500" />
            <span className="text-xs font-semibold text-slate-400">Deployments</span>
          </div>
          <div className="flex flex-col divide-y divide-white/4">
            {deployments.map(d => (
              <div key={d.id} className="px-4 py-3 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-white font-mono">{d.id}</span>
                  <span className={d.status === "running" ? "badge-green" : "badge-red"}>{d.status}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>{d.env}</span>
                  <span>·</span>
                  <span className="font-mono">{d.sha}</span>
                  <span>·</span>
                  <span>{d.time}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
