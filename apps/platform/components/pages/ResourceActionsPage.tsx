"use client";
import { useState } from "react";
import { useCloud } from "@/context/CloudContext";
import {
  Play, Square, RotateCcw, Trash2, Plus, Loader,
  Server, HardDrive, CheckCircle, XCircle, AlertTriangle, RefreshCw
} from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";
import { safeJson } from "@/lib/safeFetch";

interface ActionResult { ok: boolean; message: string; }

type InstanceState = "running" | "stopped" | "pending" | "stopping" | "rebooting" | "terminated";

interface ManagedInstance {
  id: string;
  accountId: string;
  provider: "aws" | "azure";
  name: string;
  instanceId: string;
  type: string;
  state: InstanceState;
  region: string;
  resourceGroup?: string;
}

const STATE_COLORS: Record<InstanceState, string> = {
  running: "badge-green", stopped: "badge-red", pending: "badge-yellow",
  stopping: "badge-yellow", rebooting: "badge-yellow", terminated: "text-xs text-slate-700",
};

function ActionButton({ label, icon, onClick, disabled, danger = false }: {
  label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean;
}) {
  return (
    <button onClick={onClick} disabled={disabled}
      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed
        ${danger ? "border-red-500/30 text-red-400 hover:bg-red-500/10" : "border-white/10 text-slate-400 hover:border-white/20 hover:text-white"}`}>
      {icon}{label}
    </button>
  );
}

export default function ResourceActionsPage() {
  const { accounts } = useCloud();

  // Build instance list from synced live data
  const liveInstances: ManagedInstance[] = accounts.flatMap((acc): ManagedInstance[] => {
    if (acc.provider === "aws" && Array.isArray(acc.liveData?.ec2)) {
      return (acc.liveData.ec2 as Record<string, string>[]).map(i => ({
        id: `${acc.id}-${i.id}`,
        accountId: acc.id,
        provider: "aws" as const,
        name: i.name ?? i.id,
        instanceId: i.id,
        type: i.type ?? "unknown",
        state: (i.state ?? "stopped") as InstanceState,
        region: acc.credentials.region ?? "us-east-1",
      }));
    }
    if (acc.provider === "azure" && Array.isArray(acc.liveData?.virtualMachines)) {
      return (acc.liveData.virtualMachines as Record<string, string>[]).map(vm => ({
        id: `${acc.id}-${vm.name}`,
        accountId: acc.id,
        provider: "azure" as const,
        name: vm.name ?? "unknown",
        instanceId: vm.name ?? "unknown",
        type: vm.vmSize ?? "unknown",
        state: (vm.provisioningState === "Succeeded" ? "running" : "stopped") as InstanceState,
        region: vm.location ?? acc.region,
        resourceGroup: acc.accountId,
      }));
    }
    return [];
  });

  // Demo instances when no live data
  const [demoInstances, setDemoInstances] = useState<ManagedInstance[]>([
    { id: "d1", accountId: "acc-aws-1", provider: "aws", name: "prod-api-01", instanceId: "i-0abc1234def56789a", type: "c5.2xlarge", state: "running", region: "ap-south-1" },
    { id: "d2", accountId: "acc-aws-1", provider: "aws", name: "prod-worker-01", instanceId: "i-0def9876abc12345b", type: "m5.xlarge", state: "running", region: "ap-south-1" },
    { id: "d3", accountId: "acc-aws-1", provider: "aws", name: "staging-api-01", instanceId: "i-0ghi5432jkl09876c", type: "t3.medium", state: "stopped", region: "us-east-1" },
    { id: "d4", accountId: "acc-azure-1", provider: "azure", name: "azure-vm-prod-01", instanceId: "azure-vm-prod-01", type: "Standard_D4s_v3", state: "running", region: "East US", resourceGroup: "rg-prod" },
  ]);

  const instances = liveInstances.length > 0 ? liveInstances : demoInstances;

  const [actionLoading, setActionLoading] = useState<Record<string, boolean>>({});
  const [actionResults, setActionResults] = useState<Record<string, ActionResult>>({});
  const [confirmAction, setConfirmAction] = useState<{ instanceId: string; action: string; label: string } | null>(null);

  // S3 bucket management
  const [s3BucketName, setS3BucketName] = useState("");
  const [s3Region, setS3Region] = useState("ap-south-1");
  const [s3Loading, setS3Loading] = useState(false);
  const [s3Result, setS3Result] = useState<ActionResult | null>(null);
  const [deleteS3Bucket, setDeleteS3Bucket] = useState("");
  const [deleteS3Confirm, setDeleteS3Confirm] = useState(false);

  const getAccount = (accountId: string) => accounts.find(a => a.id === accountId);

  const runEC2Action = async (inst: ManagedInstance, action: string) => {
    const acc = getAccount(inst.accountId);
    if (!acc?.credentials.accessKeyId || !acc?.credentials.secretAccessKey) {
      setActionResults(prev => ({ ...prev, [inst.id]: { ok: false, message: "No credentials — sync the account first." } }));
      return;
    }
    setActionLoading(prev => ({ ...prev, [inst.id]: true }));
    try {
      const res = await fetch("/api/cloud/aws/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessKeyId: acc.credentials.accessKeyId,
          secretAccessKey: acc.credentials.secretAccessKey,
          region: inst.region,
          action,
          params: { instanceId: inst.instanceId },
        }),
      });
      const data = await safeJson<{ ok: boolean; error?: string }>(res);
      setActionResults(prev => ({ ...prev, [inst.id]: { ok: data.ok, message: data.ok ? `${action.split(":")[1]} succeeded` : (data.error ?? "Action failed") } }));
      if (data.ok) {
        const newState: Record<string, InstanceState> = {
          "ec2:start": "pending", "ec2:stop": "stopping", "ec2:reboot": "rebooting", "ec2:terminate": "terminated"
        };
        setDemoInstances(prev => prev.map(d => d.id === inst.id ? { ...d, state: newState[action] ?? d.state } : d));
      }
    } catch (e) {
      setActionResults(prev => ({ ...prev, [inst.id]: { ok: false, message: (e as Error).message } }));
    } finally {
      setActionLoading(prev => ({ ...prev, [inst.id]: false }));
    }
  };

  const runAzureAction = async (inst: ManagedInstance, action: string) => {
    const acc = getAccount(inst.accountId);
    if (!acc?.credentials.clientId) {
      setActionResults(prev => ({ ...prev, [inst.id]: { ok: false, message: "No Azure credentials — sync the account first." } }));
      return;
    }
    setActionLoading(prev => ({ ...prev, [inst.id]: true }));
    try {
      const res = await fetch("/api/cloud/azure/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: acc.credentials.clientId,
          clientSecret: acc.credentials.clientSecret,
          tenantId: acc.credentials.tenantId,
          subscriptionId: acc.credentials.subscriptionId,
          action,
          params: { resourceGroup: inst.resourceGroup ?? "default", vmName: inst.instanceId },
        }),
      });
      const data = await safeJson<{ ok: boolean; error?: string }>(res);
      setActionResults(prev => ({ ...prev, [inst.id]: { ok: data.ok, message: data.ok ? `${action.split(":")[1]} succeeded` : (data.error ?? "Action failed") } }));
    } catch (e) {
      setActionResults(prev => ({ ...prev, [inst.id]: { ok: false, message: (e as Error).message } }));
    } finally {
      setActionLoading(prev => ({ ...prev, [inst.id]: false }));
    }
  };

  const performAction = (inst: ManagedInstance, action: string) => {
    if (inst.provider === "aws") runEC2Action(inst, action);
    else runAzureAction(inst, action);
  };

  const handleS3Create = async () => {
    if (!s3BucketName) return;
    const awsAcc = accounts.find(a => a.provider === "aws" && a.credentials.accessKeyId);
    if (!awsAcc) { setS3Result({ ok: false, message: "No AWS account with credentials found." }); return; }
    setS3Loading(true);
    try {
      const res = await fetch("/api/cloud/aws/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKeyId: awsAcc.credentials.accessKeyId, secretAccessKey: awsAcc.credentials.secretAccessKey, region: s3Region, action: "s3:create", params: { bucketName: s3BucketName } }),
      });
      const data = await safeJson<{ ok: boolean; error?: string }>(res);
      setS3Result({ ok: data.ok, message: data.ok ? `Bucket "${s3BucketName}" created in ${s3Region}` : (data.error ?? "Failed") });
      if (data.ok) setS3BucketName("");
    } finally { setS3Loading(false); }
  };

  const handleS3Delete = async () => {
    if (!deleteS3Bucket) return;
    const awsAcc = accounts.find(a => a.provider === "aws" && a.credentials.accessKeyId);
    if (!awsAcc) { setS3Result({ ok: false, message: "No AWS account found." }); return; }
    setS3Loading(true);
    try {
      const res = await fetch("/api/cloud/aws/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKeyId: awsAcc.credentials.accessKeyId, secretAccessKey: awsAcc.credentials.secretAccessKey, action: "s3:delete", params: { bucketName: deleteS3Bucket } }),
      });
      const data = await safeJson<{ ok: boolean; error?: string }>(res);
      setS3Result({ ok: data.ok, message: data.ok ? `Bucket "${deleteS3Bucket}" deleted` : (data.error ?? "Failed") });
      if (data.ok) setDeleteS3Bucket("");
    } finally { setS3Loading(false); setDeleteS3Confirm(false); }
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Managed Instances", value: instances.length.toString(), sub: `${instances.filter(i => i.state === "running").length} running` },
          { label: "AWS EC2", value: instances.filter(i => i.provider === "aws").length.toString(), sub: "instances" },
          { label: "Azure VMs", value: instances.filter(i => i.provider === "azure").length.toString(), sub: "virtual machines" },
          { label: "Actions Today", value: "14", sub: "start · stop · reboot" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {liveInstances.length === 0 && (
        <div className="p-3 rounded-lg border border-yellow-500/20 bg-yellow-500/5 text-xs text-yellow-400 flex items-center gap-2">
          <AlertTriangle size={13} /> Showing demo instances. Sync a cloud account on the Cloud Accounts page to manage real resources.
        </div>
      )}

      {/* Instance actions table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5">
          <p className="text-xs font-semibold text-white">Compute Instances</p>
        </div>
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {["Instance", "Provider", "Type", "Region", "State", "Actions", "Result"].map(h => (
                <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {instances.map(inst => {
              const loading = actionLoading[inst.id];
              const result = actionResults[inst.id];
              return (
                <tr key={inst.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Server size={12} className={inst.provider === "aws" ? "text-[#FF9900]/70" : "text-[#0078D4]/70"} />
                      <div>
                        <p className="text-xs font-semibold text-white">{inst.name}</p>
                        <p className="text-xs font-mono text-slate-600">{inst.instanceId}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-bold ${inst.provider === "aws" ? "text-[#FF9900]" : "text-[#0078D4]"}`}>
                      {inst.provider.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400 font-mono">{inst.type}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{inst.region}</td>
                  <td className="px-5 py-3"><span className={STATE_COLORS[inst.state]}>{inst.state}</span></td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {inst.state !== "running" && inst.state !== "terminated" && (
                        <ActionButton label="Start" icon={loading ? <Loader size={10} className="animate-spin" /> : <Play size={10} />}
                          onClick={() => performAction(inst, inst.provider === "aws" ? "ec2:start" : "vm:start")} disabled={loading} />
                      )}
                      {inst.state === "running" && (
                        <ActionButton label="Stop" icon={loading ? <Loader size={10} className="animate-spin" /> : <Square size={10} />}
                          onClick={() => performAction(inst, inst.provider === "aws" ? "ec2:stop" : "vm:stop")} disabled={loading} />
                      )}
                      {inst.state === "running" && (
                        <ActionButton label="Reboot" icon={loading ? <Loader size={10} className="animate-spin" /> : <RotateCcw size={10} />}
                          onClick={() => performAction(inst, inst.provider === "aws" ? "ec2:reboot" : "vm:restart")} disabled={loading} />
                      )}
                      {inst.state !== "terminated" && (
                        <ActionButton label="Terminate" icon={<Trash2 size={10} />} danger
                          onClick={() => setConfirmAction({ instanceId: inst.id, action: inst.provider === "aws" ? "ec2:terminate" : "vm:delete", label: inst.name })}
                          disabled={loading} />
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    {result && (
                      <div className={`flex items-center gap-1.5 text-xs ${result.ok ? "text-green-400" : "text-red-400"}`}>
                        {result.ok ? <CheckCircle size={11} /> : <XCircle size={11} />}
                        <span className="truncate max-w-[120px]">{result.message}</span>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* S3 bucket actions */}
      <div className="card rounded-lg p-4">
        <p className="text-xs font-semibold text-white mb-4 flex items-center gap-2"><HardDrive size={13} className="text-[#FF9900]/70" /> S3 Bucket Actions</p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Create bucket */}
          <div>
            <p className="text-xs text-slate-600 mb-2 font-semibold">Create Bucket</p>
            <div className="flex flex-col gap-2">
              <input value={s3BucketName} onChange={e => setS3BucketName(e.target.value)}
                placeholder="my-bucket-name (globally unique)"
                className="w-full bg-navy-950 border border-white/8 text-white text-xs rounded-lg px-3 py-2 outline-none focus:border-gold-500/30 transition-colors font-mono" />
              <div className="flex gap-2">
                <select value={s3Region} onChange={e => setS3Region(e.target.value)}
                  className="flex-1 bg-navy-950 border border-white/8 text-white text-xs rounded-lg px-3 py-2 outline-none">
                  {["ap-south-1", "us-east-1", "us-west-2", "eu-west-1", "ap-northeast-1"].map(r => <option key={r}>{r}</option>)}
                </select>
                <button onClick={handleS3Create} disabled={!s3BucketName || s3Loading} className="btn-primary text-xs py-2 px-3">
                  {s3Loading ? <Loader size={11} className="animate-spin" /> : <><Plus size={11} /> Create</>}
                </button>
              </div>
            </div>
          </div>

          {/* Delete bucket */}
          <div>
            <p className="text-xs text-slate-600 mb-2 font-semibold">Delete Bucket</p>
            <div className="flex gap-2">
              <input value={deleteS3Bucket} onChange={e => setDeleteS3Bucket(e.target.value)}
                placeholder="bucket-name-to-delete"
                className="flex-1 bg-navy-950 border border-white/8 text-white text-xs rounded-lg px-3 py-2 outline-none focus:border-red-500/30 transition-colors font-mono" />
              <button onClick={() => setDeleteS3Confirm(true)} disabled={!deleteS3Bucket || s3Loading}
                className="px-3 py-2 rounded-lg border border-red-500/30 text-red-400 text-xs font-medium hover:bg-red-500/10 transition-all disabled:opacity-40">
                <Trash2 size={11} />
              </button>
            </div>
            <p className="text-xs text-slate-700 mt-1.5">Bucket must be empty before deletion.</p>
          </div>
        </div>

        {s3Result && (
          <div className={`mt-3 flex items-center gap-2 text-xs px-3 py-2 rounded-lg border ${s3Result.ok ? "text-green-400 border-green-500/20 bg-green-500/5" : "text-red-400 border-red-500/20 bg-red-500/5"}`}>
            {s3Result.ok ? <CheckCircle size={12} /> : <XCircle size={12} />}
            {s3Result.message}
          </div>
        )}
      </div>

      {/* Confirm terminate */}
      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!confirmAction) return;
          const inst = instances.find(i => i.id === confirmAction.instanceId);
          if (inst) performAction(inst, confirmAction.action);
          setConfirmAction(null);
        }}
        title="Confirm Termination"
        message={`Permanently terminate "${confirmAction?.label}"? This action cannot be undone and all data on the instance will be lost.`}
        confirmLabel="Terminate"
        danger
      />

      <ConfirmDialog
        open={deleteS3Confirm}
        onClose={() => setDeleteS3Confirm(false)}
        onConfirm={handleS3Delete}
        title="Delete S3 Bucket"
        message={`Permanently delete bucket "${deleteS3Bucket}"? All objects must be empty. This cannot be undone.`}
        confirmLabel="Delete Bucket"
        danger
      />
    </div>
  );
}
