"use client";
import { useState } from "react";
import {
  Play, Upload, GitBranch, Package, CheckCircle,
  Loader, Terminal, Plus, Trash2, File, FolderOpen,
  ExternalLink, ChevronRight, ChevronDown, Copy
} from "lucide-react";

const FILE_TREE = [
  { name: "app/", type: "dir", children: [
    { name: "main.py", type: "file", lang: "python" },
    { name: "models.py", type: "file", lang: "python" },
    { name: "routes.py", type: "file", lang: "python" },
  ]},
  { name: "tests/", type: "dir", children: [
    { name: "test_main.py", type: "file", lang: "python" },
  ]},
  { name: "requirements.txt", type: "file", lang: "text" },
  { name: "Dockerfile", type: "file", lang: "docker" },
];

const FILE_CONTENTS: Record<string, string> = {
  "app/main.py": `from fastapi import FastAPI
from app.routes import router

app = FastAPI(title="Expleo AI Service", version="2.4.1")
app.include_router(router, prefix="/v1")

@app.get("/health")
async def health():
    return {"status": "healthy", "version": "2.4.1"}
`,
  "app/models.py": `from pydantic import BaseModel

class InferenceRequest(BaseModel):
    prompt: str
    max_tokens: int = 256
    temperature: float = 0.7

class InferenceResponse(BaseModel):
    output: str
    tokens_used: int
    latency_ms: float
`,
  "app/routes.py": `from fastapi import APIRouter
from app.models import InferenceRequest, InferenceResponse

router = APIRouter()

@router.post("/infer", response_model=InferenceResponse)
async def infer(req: InferenceRequest):
    return InferenceResponse(
        output="Response from Expleo AI model",
        tokens_used=128,
        latency_ms=42.3,
    )
`,
  "tests/test_main.py": `from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    r = client.get("/health")
    assert r.status_code == 200

def test_infer():
    r = client.post("/v1/infer", json={"prompt": "hello"})
    assert r.status_code == 200
`,
  "requirements.txt": `fastapi==0.111.0
uvicorn[standard]==0.29.0
pydantic==2.7.1
httpx==0.27.0
pytest==8.1.1
`,
  "Dockerfile": `FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
EXPOSE 8080
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
`,
};

const BUILD_LOG = [
  { t: "00:01", msg: "→ Pulling base image python:3.11-slim", ok: false },
  { t: "00:03", msg: "→ Installing 42 packages from requirements.txt", ok: false },
  { t: "00:08", msg: "✓ Dependencies installed", ok: true },
  { t: "00:09", msg: "→ Running test suite (2 tests)…", ok: false },
  { t: "00:11", msg: "✓ All tests passed (2/2)", ok: true },
  { t: "00:12", msg: "→ Running security scan (Trivy)…", ok: false },
  { t: "00:13", msg: "✓ No critical vulnerabilities detected", ok: true },
  { t: "00:14", msg: "→ Building container image…", ok: false },
  { t: "00:19", msg: "✓ Image built: expleo-api:sha-a3f91b2 (148 MB)", ok: true },
  { t: "00:20", msg: "→ Pushing to Expleo Container Registry…", ok: false },
  { t: "00:22", msg: "✓ Image pushed to registry.expleo.cloud", ok: true },
  { t: "00:23", msg: "→ Rolling deployment to prod-cluster-01 (3 replicas)…", ok: false },
  { t: "00:26", msg: "✓ Replica 1/3 healthy", ok: true },
  { t: "00:27", msg: "✓ Replica 2/3 healthy", ok: true },
  { t: "00:28", msg: "✓ Replica 3/3 healthy — deployment complete!", ok: true },
];

const DEPLOYMENTS = [
  { id: "expleo-api-v2.4.1", env: "production", sha: "a3f91b2", time: "2m ago", status: "running" },
  { id: "expleo-api-v2.4.0", env: "staging",    sha: "c19d4e8", time: "1h ago",  status: "running" },
  { id: "expleo-api-v2.3.9", env: "production", sha: "f74b2a1", time: "2d ago",  status: "stopped" },
];

const ENV_INIT = [
  { key: "EXPLEO_API_KEY", value: "••••••••••••••••", secret: true },
  { key: "MODEL_ENDPOINT", value: "https://infer.expleo.cloud/v1", secret: false },
  { key: "MAX_CONCURRENCY", value: "64", secret: false },
];

type TreeNode = { name: string; type: string; lang?: string; children?: TreeNode[] };

function FileTreeNode({ node, depth, selected, onSelect, prefix }: {
  node: TreeNode; depth: number; selected: string; onSelect: (p: string) => void; prefix: string;
}) {
  const [open, setOpen] = useState(true);
  const path = prefix ? `${prefix}/${node.name}` : node.name;
  const displayPath = node.type === "dir" ? node.name : path;

  if (node.type === "dir") {
    return (
      <div>
        <button onClick={() => setOpen(o => !o)}
          className="flex items-center gap-1.5 w-full px-3 py-1 text-xs text-slate-500 hover:text-slate-300 transition-colors"
          style={{ paddingLeft: `${12 + depth * 12}px` }}>
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          <FolderOpen size={11} className="text-gold-500/60" />
          <span>{node.name}</span>
        </button>
        {open && node.children?.map(c => (
          <FileTreeNode key={c.name} node={c} depth={depth + 1} selected={selected} onSelect={onSelect}
            prefix={node.name.replace("/", "")} />
        ))}
      </div>
    );
  }

  return (
    <button
      onClick={() => onSelect(displayPath)}
      className={`flex items-center gap-1.5 w-full py-1 text-xs transition-colors ${selected === displayPath ? "text-gold-400 bg-gold-500/5" : "text-slate-500 hover:text-slate-300"}`}
      style={{ paddingLeft: `${12 + depth * 12}px` }}>
      <File size={10} />
      <span>{node.name}</span>
    </button>
  );
}

export default function DeployPageV2() {
  const [selectedFile, setSelectedFile] = useState("app/main.py");
  const [files, setFiles] = useState(FILE_CONTENTS);
  const [deploying, setDeploying] = useState(false);
  const [deployed, setDeployed] = useState(false);
  const [logStep, setLogStep] = useState(0);
  const [envVars, setEnvVars] = useState(ENV_INIT);
  const [newEnvKey, setNewEnvKey] = useState("");
  const [newEnvVal, setNewEnvVal] = useState("");
  const [runtime, setRuntime] = useState("python:3.11");
  const [region, setRegion] = useState("ap-south-1");
  const [copied, setCopied] = useState(false);

  const handleDeploy = () => {
    setDeploying(true);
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
    }, 500);
  };

  const addEnvVar = () => {
    if (!newEnvKey) return;
    setEnvVars(prev => [...prev, { key: newEnvKey, value: newEnvVal, secret: false }]);
    setNewEnvKey(""); setNewEnvVal("");
  };

  const copyUrl = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* File tree */}
      <div className="w-44 shrink-0 border-r border-white/5 flex flex-col bg-[#050C18]">
        <div className="px-3 py-2.5 border-b border-white/5 flex items-center gap-1.5">
          <GitBranch size={11} className="text-gold-500" />
          <span className="text-xs text-slate-500 font-mono">main</span>
        </div>
        <div className="flex-1 overflow-y-auto py-1">
          {FILE_TREE.map(node => (
            <FileTreeNode key={node.name} node={node as TreeNode} depth={0}
              selected={selectedFile} onSelect={setSelectedFile} prefix="" />
          ))}
        </div>
      </div>

      {/* Editor */}
      <div className="flex flex-col flex-1 overflow-hidden border-r border-white/5">
        {/* Tabs */}
        <div className="flex items-center border-b border-white/5 bg-navy-900/50 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-0">
            {Object.keys(files).map(f => (
              <button key={f} onClick={() => setSelectedFile(f)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs border-r border-white/5 transition-colors shrink-0 ${
                  selectedFile === f ? "text-gold-400 bg-gold-500/5 border-b-2 border-b-gold-500" : "text-slate-600 hover:text-slate-400"
                }`}>
                <File size={10} />
                {f.split("/").pop()}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2 px-3 shrink-0">
            <select value={runtime} onChange={e => setRuntime(e.target.value)}
              className="text-xs bg-navy-900 border border-white/8 text-slate-400 rounded px-2 py-1 outline-none">
              <option value="python:3.11">Python 3.11</option>
              <option value="node:20">Node.js 20</option>
              <option value="go:1.22">Go 1.22</option>
              <option value="java:21">Java 21</option>
            </select>
            <select value={region} onChange={e => setRegion(e.target.value)}
              className="text-xs bg-navy-900 border border-white/8 text-slate-400 rounded px-2 py-1 outline-none">
              <option value="ap-south-1">ap-south-1</option>
              <option value="us-east-1">us-east-1</option>
              <option value="eu-west-1">eu-west-1</option>
            </select>
          </div>
        </div>

        {/* Code area */}
        <div className="flex-1 overflow-hidden relative">
          <div className="absolute left-0 top-0 bottom-0 w-10 bg-[#040A14] border-r border-white/4 flex flex-col pt-4 items-end pr-2 pointer-events-none overflow-hidden z-10">
            {(files[selectedFile] ?? "").split("\n").map((_, i) => (
              <span key={i} className="text-navy-700 text-xs leading-[1.7] font-mono">{i + 1}</span>
            ))}
          </div>
          <textarea
            value={files[selectedFile] ?? ""}
            onChange={e => setFiles(prev => ({ ...prev, [selectedFile]: e.target.value }))}
            className="code-area pl-12 absolute inset-0"
            spellCheck={false}
          />
        </div>

        {/* Env vars */}
        <div className="border-t border-white/5 bg-navy-900/50 p-3 shrink-0">
          <p className="section-label mb-2">Environment Variables</p>
          <div className="flex flex-col gap-1 mb-2">
            {envVars.map((v, i) => (
              <div key={i} className="flex items-center gap-2 text-xs font-mono">
                <span className="text-blue-400 w-36 truncate">{v.key}</span>
                <span className="text-slate-600">=</span>
                <span className="text-green-400 flex-1 truncate">{v.value}</span>
                <button onClick={() => setEnvVars(prev => prev.filter((_, j) => j !== i))}
                  className="text-slate-700 hover:text-red-400 transition-colors shrink-0"><Trash2 size={10} /></button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input value={newEnvKey} onChange={e => setNewEnvKey(e.target.value)} placeholder="KEY"
              className="text-xs font-mono bg-navy-950 border border-white/6 text-blue-400 placeholder-slate-700 rounded px-2 py-1 w-28 outline-none" />
            <span className="text-slate-700 text-xs">=</span>
            <input value={newEnvVal} onChange={e => setNewEnvVal(e.target.value)} placeholder="value"
              className="text-xs font-mono bg-navy-950 border border-white/6 text-green-400 placeholder-slate-700 rounded px-2 py-1 flex-1 outline-none" />
            <button onClick={addEnvVar} className="p-1.5 text-gold-500/70 hover:text-gold-400 transition-colors"><Plus size={12} /></button>
          </div>
        </div>

        {/* Deploy bar */}
        <div className="border-t border-white/5 px-4 py-3 flex items-center gap-3 shrink-0">
          <button onClick={handleDeploy} disabled={deploying} className="btn-primary gap-2">
            {deploying ? <Loader size={13} className="animate-spin" /> : <Play size={13} />}
            {deploying ? "Deploying…" : deployed ? "Re-Deploy" : "Deploy to Cloud"}
          </button>
          <button className="btn-ghost gap-2"><Upload size={13} /> Import Git Repo</button>
          {deployed && (
            <div className="flex items-center gap-2 ml-auto">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500/5 border border-green-500/20">
                <CheckCircle size={12} className="text-green-400" />
                <span className="text-xs text-green-400 font-mono">expleo-api.expleo.cloud</span>
                <button onClick={copyUrl} className="text-green-600 hover:text-green-400 transition-colors ml-1">
                  {copied ? <CheckCircle size={11} /> : <Copy size={11} />}
                </button>
                <a href="#" className="text-green-600 hover:text-green-400 transition-colors">
                  <ExternalLink size={11} />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right panel: log + deployments */}
      <div className="w-80 flex flex-col overflow-hidden">
        {/* Build log */}
        <div className="flex-1 overflow-hidden flex flex-col border-b border-white/5">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/5 shrink-0">
            <Terminal size={12} className="text-gold-500" />
            <span className="text-xs font-semibold text-slate-400">Build & Deploy Log</span>
            {deploying && <Loader size={11} className="animate-spin text-gold-500 ml-auto" />}
            {deployed && <CheckCircle size={11} className="text-green-400 ml-auto" />}
          </div>
          <div className="flex-1 overflow-y-auto p-3 bg-[#040A14]">
            {logStep > 0 ? (
              <div className="flex flex-col gap-0.5">
                {BUILD_LOG.slice(0, logStep).map((line, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs font-mono">
                    <span className="text-slate-700 shrink-0 w-10">{line.t}</span>
                    <span className={line.ok ? "text-green-400" : "text-slate-400"}>{line.msg}</span>
                  </div>
                ))}
                {deploying && <div className="flex items-center gap-2 text-xs font-mono mt-1"><span className="text-gold-500 animate-pulse">▋</span></div>}
              </div>
            ) : (
              <p className="text-xs text-slate-700 font-mono">Waiting for deployment…</p>
            )}
          </div>
        </div>

        {/* Deployments */}
        <div className="shrink-0">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/5">
            <Package size={12} className="text-gold-500" />
            <span className="text-xs font-semibold text-slate-400">Recent Deployments</span>
          </div>
          <div className="flex flex-col divide-y divide-white/4 max-h-48 overflow-y-auto">
            {(deployed ? [{ id: "expleo-api-v2.4.1", env: "production", sha: "a3f91b2", time: "Just now", status: "running" }, ...DEPLOYMENTS.slice(1)] : DEPLOYMENTS).map(d => (
              <div key={d.id} className="px-4 py-3 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-white font-mono truncate">{d.id}</span>
                  <span className={d.status === "running" ? "badge-green" : "badge-red"}>{d.status}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="badge-blue">{d.env}</span>
                  <span className="font-mono">{d.sha}</span>
                  <span className="ml-auto">{d.time}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
