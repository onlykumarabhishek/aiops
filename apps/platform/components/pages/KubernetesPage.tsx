"use client";
import { useState, useEffect, useCallback } from "react";
import { Box, RefreshCw, CheckCircle, AlertTriangle, XCircle, Layers, ChevronDown, ChevronRight } from "lucide-react";
import { useCloud } from "@/context/CloudContext";

interface Nodegroup { name: string; status?: string; instanceTypes?: string[]; desiredSize?: number; minSize?: number; maxSize?: number; amiType?: string; }
interface EKSCluster {
  name: string; status?: string; version?: string; endpoint?: string; loggingEnabled: boolean; secretsEncrypted: boolean;
  nodegroups: Nodegroup[];
  metrics: { cpuUsagePct: number; memUsagePct: number };
}
interface AKSCluster {
  name: string; resourceGroup: string; location: string; kubernetesVersion: string; provisioningState: string;
  agentPools: { name: string; count: number; vmSize: string; osType: string; mode: string }[];
  networkProfile: { networkPlugin?: string; networkPolicy?: string };
  rbacEnabled: boolean; fqdn: string; nodeCount: number;
}
interface GKENodePool {
  name: string; status: string; machineType: string; diskSizeGb: number; nodeCount: number;
  autoscaling: { enabled: boolean; minNodeCount: number; maxNodeCount: number };
}
interface GKECluster {
  name: string; location: string; status: string; kubernetesVersion: string; nodeVersion: string;
  endpoint: string; nodeCount: number; nodePools: GKENodePool[];
  network: string; subnetwork: string; loggingService: string; monitoringService: string;
  autopilot: boolean; privateCluster: boolean; workloadIdentity: boolean; createTime: string;
}

export default function KubernetesPage() {
  const { accounts } = useCloud();
  const [awsClusters,   setAwsClusters]   = useState<EKSCluster[]>([]);
  const [azureClusters, setAzureClusters] = useState<AKSCluster[]>([]);
  const [gcpClusters,   setGcpClusters]   = useState<GKECluster[]>([]);
  const [loading,       setLoading]       = useState(false);
  const [activeTab,     setActiveTab]     = useState<"aws" | "azure" | "gcp">("aws");
  const [expandedEKS,   setExpandedEKS]   = useState<string | null>(null);
  const [expandedAKS,   setExpandedAKS]   = useState<string | null>(null);
  const [expandedGKE,   setExpandedGKE]   = useState<string | null>(null);
  const [error,         setError]         = useState("");

  const awsAccs   = accounts.filter(a => a.provider === "aws");
  const azureAccs = accounts.filter(a => a.provider === "azure");
  const gcpAccs   = accounts.filter(a => a.provider === "gcp");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      // EKS - scan first connected AWS account
      if (awsAccs.length > 0) {
        const res = await fetch("/api/cloud/aws/kubernetes", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ accountId: awsAccs[0].id }),
        });
        const data = await res.json();
        if (data.ok) setAwsClusters(data.clusters ?? []);
      }
      // AKS - scan first connected Azure account
      if (azureAccs.length > 0) {
        const res = await fetch("/api/cloud/azure/kubernetes", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ accountId: azureAccs[0].id }),
        });
        const data = await res.json();
        if (data.ok) setAzureClusters(data.clusters ?? []);
      }
      // GKE - scan first connected GCP account
      if (gcpAccs.length > 0) {
        const res = await fetch("/api/cloud/gcp/kubernetes", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ accountId: gcpAccs[0].id }),
        });
        const data = await res.json();
        if (data.ok) setGcpClusters(data.clusters ?? []);
      }
    } catch (e) { setError(String(e)); }
    finally { setLoading(false); }
  }, [awsAccs, azureAccs, gcpAccs]);

  useEffect(() => { load(); }, [load]);

  const totalNodes = awsClusters.reduce((s, c) => s + c.nodegroups.reduce((ns, ng) => ns + (ng.desiredSize ?? 0), 0), 0)
    + azureClusters.reduce((s, c) => s + c.nodeCount, 0)
    + gcpClusters.reduce((s, c) => s + c.nodeCount, 0);

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Box size={18} className="text-gold-500" /> Kubernetes Clusters
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">EKS (AWS) · AKS (Azure) · GKE (GCP) cluster monitoring</p>
        </div>
        <button onClick={load} disabled={loading} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {error && <div className="card rounded px-4 py-3 border border-red-400/20 bg-red-400/5"><p className="text-xs text-red-400">{error}</p></div>}

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "EKS Clusters",   value: awsClusters.length,   color: "text-orange-400" },
          { label: "AKS Clusters",   value: azureClusters.length, color: "text-blue-400"   },
          { label: "GKE Clusters",   value: gcpClusters.length,   color: "text-green-400"  },
          { label: "Total Nodes",    value: totalNodes,           color: "text-white"      },
          { label: "Healthy",        value: awsClusters.filter(c => c.status === "ACTIVE").length + azureClusters.filter(c => c.provisioningState === "Succeeded").length + gcpClusters.filter(c => c.status === "RUNNING").length, color: "text-green-400" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-white/5">
        {([["aws", "AWS EKS"], ["azure", "Azure AKS"], ["gcp", "GCP GKE"]] as const).map(([id, label]) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={`text-xs px-4 py-2 transition-colors border-b-2 -mb-px ${activeTab === id ? "text-white border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* EKS */}
      {activeTab === "aws" && (
        <div className="flex flex-col gap-3">
          {loading ? (
            <p className="text-xs text-slate-500 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading EKS clusters…</p>
          ) : awsAccs.length === 0 ? (
            <div className="card rounded-lg px-5 py-8 text-center">
              <p className="text-sm text-white font-semibold">No AWS Account Connected</p>
              <p className="text-xs text-slate-600 mt-1">Add an AWS account in Cloud Accounts.</p>
            </div>
          ) : awsClusters.length === 0 ? (
            <div className="card rounded-lg px-5 py-6"><p className="text-xs text-slate-500">No EKS clusters found in this account.</p></div>
          ) : awsClusters.map(cluster => (
            <div key={cluster.name} className="card rounded-lg overflow-hidden">
              <button
                onClick={() => setExpandedEKS(e => e === cluster.name ? null : cluster.name)}
                className="w-full flex items-center gap-4 px-5 py-4 hover:bg-white/2 transition-colors text-left"
              >
                <div className={`w-2 h-2 rounded-full shrink-0 ${cluster.status === "ACTIVE" ? "bg-green-400" : "bg-yellow-400"}`} />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-white">{cluster.name}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    k8s {cluster.version} · {cluster.nodegroups.length} node group{cluster.nodegroups.length !== 1 ? "s" : ""}
                    · {cluster.nodegroups.reduce((s, ng) => s + (ng.desiredSize ?? 0), 0)} nodes
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {!cluster.loggingEnabled    && <span className="badge-yellow text-xs">No Logging</span>}
                  {!cluster.secretsEncrypted  && <span className="badge-yellow text-xs">Unencrypted Secrets</span>}
                  <span className={cluster.status === "ACTIVE" ? "badge-green" : "badge-yellow"}>{cluster.status ?? "Unknown"}</span>
                  {cluster.metrics.cpuUsagePct > 0 && (
                    <span className="text-xs text-slate-500">CPU {cluster.metrics.cpuUsagePct}%</span>
                  )}
                  {expandedEKS === cluster.name ? <ChevronDown size={13} className="text-slate-500" /> : <ChevronRight size={13} className="text-slate-500" />}
                </div>
              </button>
              {expandedEKS === cluster.name && (
                <div className="border-t border-white/5 px-5 py-4">
                  <p className="text-xs font-semibold text-white mb-3 flex items-center gap-2"><Layers size={12} className="text-slate-500" /> Node Groups</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cluster.nodegroups.map(ng => (
                      <div key={ng.name} className="bg-navy-900 rounded p-3 border border-white/5">
                        <p className="text-xs font-semibold text-white">{ng.name}</p>
                        <div className="grid grid-cols-3 gap-2 mt-2 text-xs text-slate-600">
                          <div><span className="text-slate-500">Size</span><br />{ng.desiredSize} / {ng.maxSize}</div>
                          <div><span className="text-slate-500">Type</span><br />{ng.instanceTypes?.[0] ?? "—"}</div>
                          <div><span className="text-slate-500">Status</span><br /><span className={ng.status === "ACTIVE" ? "text-green-400" : "text-yellow-400"}>{ng.status}</span></div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {cluster.endpoint && (
                    <p className="text-xs text-slate-600 mt-3">Endpoint: <span className="font-mono text-slate-500">{cluster.endpoint}</span></p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* AKS */}
      {activeTab === "azure" && (
        <div className="flex flex-col gap-3">
          {loading ? (
            <p className="text-xs text-slate-500 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading AKS clusters…</p>
          ) : azureAccs.length === 0 ? (
            <div className="card rounded-lg px-5 py-8 text-center">
              <p className="text-sm text-white font-semibold">No Azure Account Connected</p>
              <p className="text-xs text-slate-600 mt-1">Add an Azure account in Cloud Accounts.</p>
            </div>
          ) : azureClusters.length === 0 ? (
            <div className="card rounded-lg px-5 py-6"><p className="text-xs text-slate-500">No AKS clusters found in this Azure subscription.</p></div>
          ) : azureClusters.map(cluster => (
            <div key={cluster.name} className="card rounded-lg overflow-hidden">
              <button
                onClick={() => setExpandedAKS(e => e === cluster.name ? null : cluster.name)}
                className="w-full flex items-center gap-4 px-5 py-4 hover:bg-white/2 transition-colors text-left"
              >
                <div className={`w-2 h-2 rounded-full shrink-0 ${cluster.provisioningState === "Succeeded" ? "bg-green-400" : "bg-yellow-400"}`} />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-white">{cluster.name}</p>
                  <p className="text-xs text-slate-600 mt-0.5">k8s {cluster.kubernetesVersion} · {cluster.nodeCount} nodes · {cluster.location}</p>
                </div>
                <div className="flex items-center gap-3">
                  {cluster.rbacEnabled && <span className="badge-green text-xs">RBAC</span>}
                  <span className={cluster.provisioningState === "Succeeded" ? "badge-green" : "badge-yellow"}>{cluster.provisioningState}</span>
                  {expandedAKS === cluster.name ? <ChevronDown size={13} className="text-slate-500" /> : <ChevronRight size={13} className="text-slate-500" />}
                </div>
              </button>
              {expandedAKS === cluster.name && (
                <div className="border-t border-white/5 px-5 py-4">
                  <p className="text-xs font-semibold text-white mb-3 flex items-center gap-2"><Layers size={12} className="text-slate-500" /> Agent Pools</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cluster.agentPools.map(p => (
                      <div key={p.name} className="bg-navy-900 rounded p-3 border border-white/5">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs font-semibold text-white">{p.name}</p>
                          <span className="text-xs text-slate-600">{p.mode} pool</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
                          <div><span className="text-slate-500">Nodes</span><br />{p.count}</div>
                          <div><span className="text-slate-500">VM Size</span><br />{p.vmSize.split("_").slice(1).join("_") || p.vmSize}</div>
                          <div><span className="text-slate-500">OS</span><br />{p.osType}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {cluster.networkProfile.networkPlugin && (
                    <p className="text-xs text-slate-600 mt-3">Network: <span className="text-slate-400">{cluster.networkProfile.networkPlugin}</span>
                      {cluster.networkProfile.networkPolicy && <> · Policy: <span className="text-slate-400">{cluster.networkProfile.networkPolicy}</span></>}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {/* GKE */}
      {activeTab === "gcp" && (
        <div className="flex flex-col gap-3">
          {loading ? (
            <p className="text-xs text-slate-500 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading GKE clusters…</p>
          ) : gcpAccs.length === 0 ? (
            <div className="card rounded-lg px-5 py-8 text-center">
              <p className="text-sm text-white font-semibold">No GCP Account Connected</p>
              <p className="text-xs text-slate-600 mt-1">Add a GCP account in Cloud Accounts.</p>
            </div>
          ) : gcpClusters.length === 0 ? (
            <div className="card rounded-lg px-5 py-6"><p className="text-xs text-slate-500">No GKE clusters found in this GCP project.</p></div>
          ) : gcpClusters.map(cluster => (
            <div key={cluster.name} className="card rounded-lg overflow-hidden">
              <button
                onClick={() => setExpandedGKE(e => e === cluster.name ? null : cluster.name)}
                className="w-full flex items-center gap-4 px-5 py-4 hover:bg-white/2 transition-colors text-left"
              >
                <div className={`w-2 h-2 rounded-full shrink-0 ${cluster.status === "RUNNING" ? "bg-green-400" : "bg-yellow-400"}`} />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-white">{cluster.name}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    k8s {cluster.kubernetesVersion} · {cluster.nodePools.length} node pool{cluster.nodePools.length !== 1 ? "s" : ""}
                    · {cluster.nodeCount} nodes · {cluster.location}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {cluster.autopilot      && <span className="badge-blue text-xs">Autopilot</span>}
                  {cluster.privateCluster && <span className="badge-green text-xs">Private</span>}
                  {cluster.workloadIdentity && <span className="badge-green text-xs">WI</span>}
                  <span className={cluster.status === "RUNNING" ? "badge-green" : "badge-yellow"}>{cluster.status}</span>
                  {expandedGKE === cluster.name ? <ChevronDown size={13} className="text-slate-500" /> : <ChevronRight size={13} className="text-slate-500" />}
                </div>
              </button>
              {expandedGKE === cluster.name && (
                <div className="border-t border-white/5 px-5 py-4">
                  <p className="text-xs font-semibold text-white mb-3 flex items-center gap-2"><Layers size={12} className="text-slate-500" /> Node Pools</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cluster.nodePools.map(np => (
                      <div key={np.name} className="bg-navy-900 rounded p-3 border border-white/5">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs font-semibold text-white">{np.name}</p>
                          <span className={`text-xs ${np.status === "RUNNING" ? "text-green-400" : "text-yellow-400"}`}>{np.status}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
                          <div><span className="text-slate-500">Nodes</span><br />
                            {np.autoscaling.enabled ? `${np.autoscaling.minNodeCount}–${np.autoscaling.maxNodeCount}` : np.nodeCount}
                          </div>
                          <div><span className="text-slate-500">Machine</span><br />{np.machineType}</div>
                          <div><span className="text-slate-500">Disk</span><br />{np.diskSizeGb} GB</div>
                        </div>
                        {np.autoscaling.enabled && (
                          <p className="text-xs text-blue-400 mt-1.5">Autoscaling enabled</p>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 text-xs">
                    <div><p className="text-slate-600">Network</p><p className="text-slate-400 truncate">{cluster.network || "—"}</p></div>
                    <div><p className="text-slate-600">Logging</p><p className="text-slate-400">{cluster.loggingService || "none"}</p></div>
                    <div><p className="text-slate-600">Monitoring</p><p className="text-slate-400">{cluster.monitoringService || "none"}</p></div>
                    {cluster.endpoint && <div><p className="text-slate-600">Endpoint</p><p className="font-mono text-slate-500 truncate">{cluster.endpoint}</p></div>}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
