"use client";
import { useState, useRef, useEffect } from "react";
import { useCloud } from "@/context/CloudContext";
import {
  ChevronRight, ChevronLeft, CheckCircle, XCircle, Loader,
  Server, HardDrive, Database, Box, Network, Cloud,
  Shield, Copy, Download, AlertTriangle, Zap, GitBranch
} from "lucide-react";
import { safeJson } from "@/lib/safeFetch";

type Provider = "aws" | "azure" | "gcp";
type DeployMode = "sdk" | "terraform";

interface ResourceOption {
  id: string;
  label: string;
  icon: React.ReactNode;
  desc: string;
  providers: Provider[];
}

const RESOURCE_OPTIONS: ResourceOption[] = [
  { id: "vpc",     label: "VPC / Virtual Network", icon: <Network size={16} />,  desc: "Private network with public/private subnets, IGW, route tables, security groups", providers: ["aws", "azure", "gcp"] },
  { id: "ec2",     label: "Compute Instance",       icon: <Server size={16} />,   desc: "EC2 / Virtual Machine / GCE with IAM role, disk encryption, IMDSv2", providers: ["aws", "azure"] },
  { id: "rds",     label: "Managed Database",       icon: <Database size={16} />, desc: "RDS PostgreSQL/MySQL with encryption, multi-AZ, Secrets Manager password", providers: ["aws"] },
  { id: "eks",     label: "Kubernetes Cluster",     icon: <Box size={16} />,      desc: "EKS / AKS / GKE with managed node groups, RBAC, encrypted secrets", providers: ["aws", "azure", "gcp"] },
  { id: "s3",      label: "Object Storage",         icon: <HardDrive size={16} />, desc: "S3 / Blob / GCS bucket with versioning, encryption, lifecycle policies", providers: ["aws", "azure", "gcp"] },
];

const PROVIDER_META: Record<Provider, { label: string; color: string; regions: string[] }> = {
  aws:   { label: "Amazon Web Services", color: "text-[#FF9900]",  regions: ["ap-south-1 (Mumbai)", "us-east-1 (N. Virginia)", "us-west-2 (Oregon)", "eu-west-1 (Ireland)", "ap-northeast-1 (Tokyo)"] },
  azure: { label: "Microsoft Azure",     color: "text-[#0078D4]",  regions: ["East US", "West Europe", "Southeast Asia", "UK South", "Central India"] },
  gcp:   { label: "Google Cloud",        color: "text-[#4285F4]",  regions: ["asia-south1 (Mumbai)", "us-central1 (Iowa)", "europe-west1 (Belgium)", "us-east1 (S. Carolina)"] },
};

const ENV_OPTIONS = ["production", "staging", "development"] as const;
type Env = typeof ENV_OPTIONS[number];

interface Policy { resource: string; action: string; effect: string; condition?: string; }
interface ProvisionOutput { key: string; value: string; }

interface WizardState {
  step: number;
  provider: Provider;
  resourceType: string;
  name: string;
  region: string;
  env: Env;
  cidr: string;
  config: Record<string, string | number | boolean>;
  deployMode: DeployMode;
  // Results
  terraform: string;
  policies: Policy[];
  provisionLogs: string[];
  provisionOutputs: ProvisionOutput[];
  provisionStatus: "idle" | "running" | "success" | "error";
}

const INIT: WizardState = {
  step: 1, provider: "aws", resourceType: "vpc",
  name: "", region: "ap-south-1 (Mumbai)", env: "production",
  cidr: "10.0.0.0/16", config: {}, deployMode: "sdk",
  terraform: "", policies: [], provisionLogs: [],
  provisionOutputs: [], provisionStatus: "idle",
};

const STEPS = ["Provider", "Resource", "Configure", "Review Policy", "Deploy"];

function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-0">
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <div key={n} className="flex items-center">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border transition-all
              ${done ? "bg-green-500/20 border-green-500/50 text-green-400" :
                active ? "bg-gold-500/20 border-gold-500/50 text-gold-400" :
                "bg-transparent border-white/10 text-slate-700"}`}>
              {done ? <CheckCircle size={14} /> : n}
            </div>
            {i < total - 1 && <div className={`h-px w-8 mx-1 ${done ? "bg-green-500/30" : "bg-white/8"}`} />}
          </div>
        );
      })}
    </div>
  );
}

function CodeBlock({ code, language = "hcl" }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  return (
    <div className="relative rounded-lg border border-white/8 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-navy-950 border-b border-white/5">
        <span className="text-xs text-slate-600 font-mono">{language}</span>
        <button onClick={copy} className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-300 transition-colors">
          {copied ? <CheckCircle size={11} className="text-green-400" /> : <Copy size={11} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-80 leading-relaxed whitespace-pre-wrap">
        {code}
      </pre>
    </div>
  );
}

export default function InfrastructurePage() {
  const { accounts } = useCloud();
  const [w, setW] = useState<WizardState>(INIT);
  const [history, setHistory] = useState<WizardState[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  const set = (patch: Partial<WizardState>) => setW(prev => ({ ...prev, ...patch }));

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [w.provisionLogs]);

  const regionRaw = w.region.split(" ")[0];
  const selectedResource = RESOURCE_OPTIONS.find(r => r.id === w.resourceType);
  const accountForProvider = accounts.find(a => a.provider === w.provider);

  // Step 3 → Step 4: generate Terraform + policies
  const generatePlan = async () => {
    set({ provisionStatus: "running", provisionLogs: ["Generating infrastructure plan…"] });
    try {
      const res = await fetch("/api/iac/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: w.provider, resourceType: w.resourceType,
          name: w.name, region: regionRaw, env: w.env, config: { ...w.config, cidr: w.cidr },
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);
      if (data.ok) {
        set({ terraform: data.terraform, policies: data.policies, provisionStatus: "idle", provisionLogs: [], step: 4 });
      } else {
        set({ provisionStatus: "error", provisionLogs: [`Error: ${data.error}`] });
      }
    } catch (e) {
      set({ provisionStatus: "error", provisionLogs: [`Network error: ${(e as Error).message}`] });
    }
  };

  // Step 5: deploy via SDK bootstrap or Terraform apply
  const deploy = async () => {
    set({ provisionStatus: "running", provisionLogs: ["Starting provisioning…"], provisionOutputs: [] });

    if (w.deployMode === "sdk") {
      await deployViaSdk();
    } else {
      await deployViaTerraform();
    }
  };

  const deployViaSdk = async () => {
    const creds = accountForProvider?.credentials;
    const addLog = (msg: string) => setW(prev => ({ ...prev, provisionLogs: [...prev.provisionLogs, msg] }));

    try {
      let endpoint = "";
      let body: Record<string, unknown> = {};

      if (w.provider === "aws") {
        endpoint = "/api/infra/aws/bootstrap";
        body = { accessKeyId: creds?.accessKeyId, secretAccessKey: creds?.secretAccessKey, region: regionRaw, name: w.name, env: w.env, cidr: w.cidr };
      } else if (w.provider === "azure") {
        endpoint = "/api/infra/azure/bootstrap";
        body = { clientId: creds?.clientId, clientSecret: creds?.clientSecret, tenantId: creds?.tenantId, subscriptionId: creds?.subscriptionId, name: w.name, location: regionRaw, env: w.env, cidr: w.cidr };
      } else if (w.provider === "gcp") {
        endpoint = "/api/infra/gcp/bootstrap";
        body = { serviceAccountKey: creds?.serviceAccountKey, projectId: creds?.projectId ?? w.config.projectId, name: w.name, region: regionRaw, env: w.env, cidr: w.cidr };
      }

      if (!endpoint) { addLog("✗ Provider not supported for direct SDK deploy"); set({ provisionStatus: "error" }); return; }
      if (!creds?.accessKeyId && !creds?.clientId && !creds?.serviceAccountKey) {
        addLog("⚠ No credentials found for this provider. Please connect a cloud account first.");
        addLog("  → Go to Cloud Accounts and connect your " + PROVIDER_META[w.provider].label + " account.");
        set({ provisionStatus: "error" }); return;
      }

      addLog(`→ Calling ${endpoint}...`);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await safeJson<any>(res);

      // Stream the server logs into the UI
      (data.logs ?? []).forEach((l: string) => addLog(l));

      if (data.ok) {
        const outputs: ProvisionOutput[] = Object.entries(data.outputs ?? {}).map(([k, v]) => ({ key: k, value: String(v) }));
        set({ provisionStatus: "success", provisionOutputs: outputs });
        addLog(""); addLog("🎉 Infrastructure successfully provisioned!");
      } else {
        set({ provisionStatus: "error" });
        addLog(`✗ Provisioning failed: ${data.error}`);
      }
    } catch (e) {
      addLog(`✗ Error: ${(e as Error).message}`);
      set({ provisionStatus: "error" });
    }
  };

  const deployViaTerraform = async () => {
    const creds = accountForProvider?.credentials;
    const addLog = (msg: string) => setW(prev => ({ ...prev, provisionLogs: [...prev.provisionLogs, msg] }));

    try {
      const res = await fetch("/api/iac/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terraform: w.terraform, provider: w.provider, name: w.name, credentials: creds }),
      });

      if (!res.body) { addLog("✗ No response body"); set({ provisionStatus: "error" }); return; }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const payload = JSON.parse(line.slice(6));
            if (payload.log) addLog(payload.log);
            if (payload.error) { addLog(`✗ ${payload.error}`); set({ provisionStatus: "error" }); }
            if (payload.done) {
              const outputs: ProvisionOutput[] = Object.entries(payload.outputs ?? {}).map(([k, v]) => ({ key: k, value: String(v) }));
              set({ provisionStatus: payload.done === true ? "success" : "error", provisionOutputs: outputs });
            }
          } catch (_e) { /* malformed chunk */ }
        }
      }
    } catch (e) {
      addLog(`✗ Error: ${(e as Error).message}`);
      set({ provisionStatus: "error" });
    }
  };

  const downloadTerraform = () => {
    const blob = new Blob([w.terraform], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${w.name || "main"}.tf`; a.click();
    URL.revokeObjectURL(url);
  };

  const reset = () => { setW(INIT); setHistory([]); };

  // ── Render steps ──────────────────────────────────────────────────────────

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-bold text-white">Infrastructure Provisioning</p>
          <p className="text-xs text-slate-600 mt-0.5">End-to-end cloud infrastructure with correct IAM policies</p>
        </div>
        {w.step > 1 && w.provisionStatus !== "running" && (
          <button onClick={reset} className="btn-ghost text-xs">Start Over</button>
        )}
      </div>

      {/* Step indicator */}
      <div className="card rounded-lg px-6 py-4 flex items-center justify-between">
        <StepIndicator current={w.step} total={STEPS.length} />
        <div className="flex items-center gap-3">
          {STEPS.map((s, i) => (
            <span key={s} className={`text-xs ${i + 1 === w.step ? "text-white font-semibold" : "text-slate-700"}`}>
              {i + 1 === w.step ? `Step ${i + 1}: ${s}` : ""}
            </span>
          ))}
        </div>
      </div>

      {/* ── Step 1: Provider ── */}
      {w.step === 1 && (
        <div className="card rounded-lg p-6 flex flex-col gap-6">
          <p className="text-xs font-semibold text-white">Select Cloud Provider</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(["aws", "azure", "gcp"] as Provider[]).map(p => {
              const meta = PROVIDER_META[p];
              const acc = accounts.find(a => a.provider === p);
              return (
                <button key={p} onClick={() => set({ provider: p })}
                  className={`p-5 rounded-lg border text-left transition-all ${w.provider === p ? "border-gold-500/40 bg-gold-500/5" : "border-white/8 hover:border-white/15"}`}>
                  <div className="flex items-center justify-between mb-3">
                    <p className={`text-sm font-bold ${meta.color}`}>{p.toUpperCase()}</p>
                    {acc ? <span className="badge-green">Connected</span> : <span className="text-xs text-slate-700">Not connected</span>}
                  </div>
                  <p className="text-xs text-slate-500">{meta.label}</p>
                  {acc && <p className="text-xs text-slate-700 mt-1 font-mono">{acc.name}</p>}
                  {!acc && <p className="text-xs text-yellow-500/60 mt-1">Connect on Cloud Accounts page for live deploy</p>}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button onClick={() => set({ step: 2 })} className="btn-primary">Next: Resource <ChevronRight size={13} /></button>
          </div>
        </div>
      )}

      {/* ── Step 2: Resource Type ── */}
      {w.step === 2 && (
        <div className="card rounded-lg p-6 flex flex-col gap-6">
          <p className="text-xs font-semibold text-white">Select Resource Type</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {RESOURCE_OPTIONS.filter(r => r.providers.includes(w.provider)).map(r => (
              <button key={r.id} onClick={() => set({ resourceType: r.id })}
                className={`p-4 rounded-lg border text-left flex items-start gap-3 transition-all ${w.resourceType === r.id ? "border-gold-500/40 bg-gold-500/5" : "border-white/8 hover:border-white/15"}`}>
                <div className={`mt-0.5 ${PROVIDER_META[w.provider].color}`}>{r.icon}</div>
                <div>
                  <p className="text-xs font-bold text-white">{r.label}</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{r.desc}</p>
                </div>
                {w.resourceType === r.id && <CheckCircle size={13} className="text-gold-400 shrink-0 ml-auto mt-0.5" />}
              </button>
            ))}
          </div>
          <div className="flex justify-between">
            <button onClick={() => set({ step: 1 })} className="btn-ghost"><ChevronLeft size={13} /> Back</button>
            <button onClick={() => set({ step: 3 })} className="btn-primary">Next: Configure <ChevronRight size={13} /></button>
          </div>
        </div>
      )}

      {/* ── Step 3: Configure ── */}
      {w.step === 3 && (
        <div className="card rounded-lg p-6 flex flex-col gap-6">
          <p className="text-xs font-semibold text-white">Configure {selectedResource?.label}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="section-label block mb-1.5">Resource Name <span className="text-red-400">*</span></label>
              <input value={w.name} onChange={e => set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
                placeholder={`e.g. ${w.provider}-${w.resourceType}-prod`}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors font-mono" />
              <p className="text-xs text-slate-700 mt-1">Lowercase alphanumeric and hyphens only</p>
            </div>

            <div>
              <label className="section-label block mb-1.5">Environment</label>
              <div className="flex gap-2">
                {ENV_OPTIONS.map(e => (
                  <button key={e} onClick={() => set({ env: e })}
                    className={`flex-1 py-2 rounded-lg border text-xs font-semibold transition-all ${w.env === e ? "border-gold-500/40 bg-gold-500/5 text-gold-400" : "border-white/8 text-slate-600 hover:text-slate-400"}`}>
                    {e}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="section-label block mb-1.5">Region</label>
              <select value={w.region} onChange={e => set({ region: e.target.value })}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {PROVIDER_META[w.provider].regions.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>

            {(w.resourceType === "vpc" || w.resourceType === "vnet") && (
              <div>
                <label className="section-label block mb-1.5">CIDR Block</label>
                <input value={w.cidr} onChange={e => set({ cidr: e.target.value })}
                  placeholder="10.0.0.0/16"
                  className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors font-mono" />
              </div>
            )}

            {w.resourceType === "ec2" && (
              <>
                <div>
                  <label className="section-label block mb-1.5">Instance Type</label>
                  <select value={String(w.config.instanceType ?? "t3.medium")} onChange={e => set({ config: { ...w.config, instanceType: e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                    {["t3.micro", "t3.small", "t3.medium", "t3.large", "m5.large", "m5.xlarge", "c5.large", "c5.2xlarge"].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="section-label block mb-1.5">Disk Size (GB)</label>
                  <input type="number" value={Number(w.config.diskGb ?? 30)} onChange={e => set({ config: { ...w.config, diskGb: +e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
                </div>
              </>
            )}

            {w.resourceType === "rds" && (
              <>
                <div>
                  <label className="section-label block mb-1.5">Database Engine</label>
                  <select value={String(w.config.engine ?? "postgres")} onChange={e => set({ config: { ...w.config, engine: e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                    {["postgres", "mysql", "mariadb"].map(e => <option key={e}>{e}</option>)}
                  </select>
                </div>
                <div>
                  <label className="section-label block mb-1.5">Instance Class</label>
                  <select value={String(w.config.instanceClass ?? "db.t3.medium")} onChange={e => set({ config: { ...w.config, instanceClass: e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                    {["db.t3.micro", "db.t3.medium", "db.t3.large", "db.m5.large", "db.m5.xlarge"].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="section-label block mb-1.5">Storage (GB)</label>
                  <input type="number" value={Number(w.config.storageGb ?? 100)} onChange={e => set({ config: { ...w.config, storageGb: +e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
                </div>
              </>
            )}

            {w.resourceType === "eks" && (
              <>
                <div>
                  <label className="section-label block mb-1.5">Kubernetes Version</label>
                  <select value={String(w.config.k8sVersion ?? "1.29")} onChange={e => set({ config: { ...w.config, k8sVersion: e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                    {["1.29", "1.28", "1.27"].map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="section-label block mb-1.5">Node Type</label>
                  <select value={String(w.config.nodeType ?? "m5.xlarge")} onChange={e => set({ config: { ...w.config, nodeType: e.target.value } })}
                    className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                    {["t3.medium", "m5.large", "m5.xlarge", "m5.2xlarge", "c5.xlarge"].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[["desiredNodes", "Desired"], ["minNodes", "Min"], ["maxNodes", "Max"]].map(([k, l]) => (
                    <div key={k}>
                      <label className="section-label block mb-1.5">{l} Nodes</label>
                      <input type="number" value={Number(w.config[k] ?? (k === "maxNodes" ? 5 : k === "minNodes" ? 1 : 2))}
                        onChange={e => set({ config: { ...w.config, [k]: +e.target.value } })}
                        className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Deploy mode */}
          <div>
            <label className="section-label block mb-2">Deployment Method</label>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => set({ deployMode: "sdk" })}
                className={`p-4 rounded-lg border text-left transition-all ${w.deployMode === "sdk" ? "border-gold-500/40 bg-gold-500/5" : "border-white/8 hover:border-white/15"}`}>
                <div className="flex items-center gap-2 mb-1">
                  <Zap size={13} className={w.deployMode === "sdk" ? "text-gold-400" : "text-slate-600"} />
                  <p className="text-xs font-bold text-white">Direct SDK (Recommended)</p>
                </div>
                <p className="text-xs text-slate-600">Provisions infrastructure directly via AWS/Azure/GCP SDK. Instant, no Terraform required.</p>
              </button>
              <button onClick={() => set({ deployMode: "terraform" })}
                className={`p-4 rounded-lg border text-left transition-all ${w.deployMode === "terraform" ? "border-gold-500/40 bg-gold-500/5" : "border-white/8 hover:border-white/15"}`}>
                <div className="flex items-center gap-2 mb-1">
                  <GitBranch size={13} className={w.deployMode === "terraform" ? "text-gold-400" : "text-slate-600"} />
                  <p className="text-xs font-bold text-white">Terraform (IaC)</p>
                </div>
                <p className="text-xs text-slate-600">Generate HCL, plan, and apply via Terraform CLI. State-tracked, auditable, repeatable.</p>
              </button>
            </div>
          </div>

          <div className="flex justify-between">
            <button onClick={() => set({ step: 2 })} className="btn-ghost"><ChevronLeft size={13} /> Back</button>
            <button onClick={generatePlan} disabled={!w.name || w.provisionStatus === "running"} className="btn-primary gap-2">
              {w.provisionStatus === "running" ? <><Loader size={13} className="animate-spin" /> Generating…</> : <>Generate Plan <ChevronRight size={13} /></>}
            </button>
          </div>
          {w.provisionStatus === "error" && (
            <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-xs text-red-400">
              {w.provisionLogs.join("\n")}
            </div>
          )}
        </div>
      )}

      {/* ── Step 4: Policy Review ── */}
      {w.step === 4 && (
        <div className="flex flex-col gap-4">
          <div className="card rounded-lg p-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Shield size={14} className="text-green-400" />
              <p className="text-xs font-semibold text-white">IAM Policy Review — Least Privilege</p>
            </div>
            <p className="text-xs text-slate-600">These are the exact permissions that will be granted. Review before deploying.</p>

            <div className="rounded-lg border border-white/5 overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/5">
                    {["Effect", "Actions", "Resource", "Condition"].map(h => (
                      <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-2.5">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {w.policies.map((p, i) => (
                    <tr key={i} className="border-b border-white/4 last:border-0 hover:bg-white/[0.01]">
                      <td className="px-4 py-3"><span className={p.effect === "Allow" ? "badge-green" : "badge-red"}>{p.effect}</span></td>
                      <td className="px-4 py-3 text-xs font-mono text-blue-300/80 max-w-[220px]">{p.action}</td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-500 truncate max-w-[200px]">{p.resource}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{p.condition ?? "—"}</td>
                    </tr>
                  ))}
                  {w.policies.length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-4 text-xs text-slate-700 text-center">No explicit IAM policies for this resource type</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Terraform HCL preview */}
          <div className="card rounded-lg p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-white">Generated Terraform HCL</p>
              <button onClick={downloadTerraform} className="btn-outline text-xs py-1.5 px-3 gap-1.5">
                <Download size={11} /> Download .tf
              </button>
            </div>
            <CodeBlock code={w.terraform} language="terraform (hcl)" />
          </div>

          {/* Summary */}
          <div className="card rounded-lg p-4">
            <p className="text-xs font-semibold text-white mb-3">Deployment Summary</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: "Provider", value: w.provider.toUpperCase() },
                { label: "Resource", value: selectedResource?.label ?? w.resourceType },
                { label: "Name", value: w.name },
                { label: "Region", value: regionRaw },
                { label: "Environment", value: w.env },
                { label: "CIDR", value: w.cidr },
                { label: "Deploy Method", value: w.deployMode === "sdk" ? "Direct SDK" : "Terraform" },
                { label: "Account", value: accountForProvider?.name ?? "None connected" },
              ].map(s => (
                <div key={s.label} className="p-3 rounded bg-navy-950 border border-white/5">
                  <p className="text-xs text-slate-600">{s.label}</p>
                  <p className="text-xs font-semibold text-white mt-0.5 truncate">{s.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-between">
            <button onClick={() => set({ step: 3 })} className="btn-ghost"><ChevronLeft size={13} /> Back</button>
            <button onClick={() => set({ step: 5 })} className="btn-primary">Proceed to Deploy <ChevronRight size={13} /></button>
          </div>
        </div>
      )}

      {/* ── Step 5: Deploy ── */}
      {w.step === 5 && (
        <div className="flex flex-col gap-4">
          {w.provisionStatus === "idle" && (
            <div className="card rounded-lg p-6 flex flex-col gap-5">
              <div className="flex items-center gap-3">
                <AlertTriangle size={14} className="text-yellow-400" />
                <p className="text-xs font-semibold text-white">Ready to Provision Real Infrastructure</p>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                This will create real cloud resources on <strong className={PROVIDER_META[w.provider].color}>{PROVIDER_META[w.provider].label}</strong> in region <strong className="text-white">{regionRaw}</strong>. Resources may incur costs. Ensure you have reviewed the IAM policies on the previous step.
              </p>
              {!accountForProvider?.credentials.accessKeyId && !accountForProvider?.credentials.clientId && !accountForProvider?.credentials.serviceAccountKey && (
                <div className="p-3 rounded-lg border border-yellow-500/20 bg-yellow-500/5 text-xs text-yellow-400 flex items-center gap-2">
                  <AlertTriangle size={12} /> No credentials found for {PROVIDER_META[w.provider].label}. Connect an account on the Cloud Accounts page first.
                </div>
              )}
              <div className="flex justify-between">
                <button onClick={() => set({ step: 4 })} className="btn-ghost"><ChevronLeft size={13} /> Back</button>
                <button onClick={deploy} className="btn-primary gap-2">
                  <Zap size={13} /> Deploy Infrastructure
                </button>
              </div>
            </div>
          )}

          {/* Provisioning log */}
          {(w.provisionStatus === "running" || w.provisionStatus === "success" || w.provisionStatus === "error") && (
            <div className="card rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b border-white/5">
                <div className="flex items-center gap-2">
                  {w.provisionStatus === "running" && <Loader size={12} className="animate-spin text-blue-400" />}
                  {w.provisionStatus === "success" && <CheckCircle size={12} className="text-green-400" />}
                  {w.provisionStatus === "error" && <XCircle size={12} className="text-red-400" />}
                  <p className="text-xs font-semibold text-white">
                    {w.provisionStatus === "running" ? "Provisioning…" : w.provisionStatus === "success" ? "Provisioning Complete" : "Provisioning Failed"}
                  </p>
                </div>
                {w.provisionStatus !== "running" && (
                  <button onClick={() => set({ step: 4 })} className="btn-ghost text-xs"><ChevronLeft size={11} /> Back</button>
                )}
              </div>

              {/* Log output */}
              <div ref={logRef} className="bg-navy-950 max-h-80 overflow-y-auto p-4 font-mono text-xs space-y-0.5">
                {w.provisionLogs.map((line, i) => (
                  <div key={i} className={
                    line.includes("✗") || line.includes("Error") || line.includes("failed") ? "text-red-400" :
                    line.includes("✓") || line.includes("🎉") || line.includes("complete") ? "text-green-400" :
                    line.includes("▶") || line.includes("→") ? "text-blue-400" :
                    line.includes("⚠") ? "text-yellow-400" :
                    line === "" ? "h-2" : "text-slate-400"
                  }>{line}</div>
                ))}
                {w.provisionStatus === "running" && (
                  <div className="flex items-center gap-2 text-blue-400 pt-1"><Loader size={10} className="animate-spin" /> Processing…</div>
                )}
              </div>

              {/* Outputs */}
              {w.provisionOutputs.length > 0 && (
                <div className="p-4 border-t border-white/5">
                  <p className="text-xs font-semibold text-white mb-3">Infrastructure Outputs</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {w.provisionOutputs.map(o => (
                      <div key={o.key} className="flex items-center gap-3 p-3 rounded-lg bg-navy-950 border border-white/5">
                        <span className="text-xs text-slate-600 font-semibold w-36 shrink-0">{o.key}</span>
                        <span className="text-xs font-mono text-green-300 truncate">{o.value}</span>
                        <button onClick={() => navigator.clipboard.writeText(o.value)} className="ml-auto p-1 text-slate-700 hover:text-slate-400">
                          <Copy size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {w.provisionStatus === "success" && (
                <div className="px-5 pb-4">
                  <button onClick={reset} className="btn-primary text-xs">Provision Another Resource</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
