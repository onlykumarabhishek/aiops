"use client";
import { useState, useEffect, useCallback } from "react";
import { Code, RefreshCw, CheckCircle, AlertTriangle, XCircle, Zap, Clock, ChevronDown, ChevronRight } from "lucide-react";
import { useCloud } from "@/context/CloudContext";

interface AzureFunctionApp {
  name:          string;
  id:            string;
  resourceGroup: string;
  location:      string;
  state:         string;
  runtime:       string;
  runtimeVersion:string;
  functionCount: number;
  functions:     { name: string; isDisabled: boolean }[];
  metrics: { invocations24h: number; errors24h: number; throttles24h: number; errorRatePct: number };
  healthStatus: "healthy" | "warning" | "critical";
}

interface AzureSummary {
  total: number; healthy: number; warning: number; critical: number;
  totalInvocations: number; totalErrors: number; overallErrorRatePct: number;
}

interface LambdaFn {
  name:        string;
  arn:         string;
  runtime:     string;
  handler:     string;
  memoryMb:    number;
  timeoutSec:  number;
  lastModified:string;
  codeSize:    number;
  description: string;
  reservedConcurrency: number | null;
  layers:      number;
  metrics: {
    invocations24h: number;
    errors24h:      number;
    throttles24h:   number;
    avgDurationMs:  number;
    maxConcurrency: number;
    errorRatePct:   number;
  };
  healthStatus: "healthy" | "warning" | "critical";
}

interface Summary {
  total: number; healthy: number; warning: number; critical: number;
  totalInvocations: number; totalErrors: number; overallErrorRatePct: number;
}

const HEALTH_CONFIG = {
  healthy:  { icon: CheckCircle,  color: "text-green-400",  badge: "badge-green",  label: "Healthy"  },
  warning:  { icon: AlertTriangle,color: "text-yellow-400", badge: "badge-yellow", label: "Warning"  },
  critical: { icon: XCircle,      color: "text-red-400",    badge: "badge-red",    label: "Critical" },
};

export default function ServerlessPage() {
  const { accounts } = useCloud();

  // AWS Lambda state
  const [functions,  setFunctions]  = useState<LambdaFn[]>([]);
  const [summary,    setSummary]    = useState<Summary | null>(null);
  const [awsAccId,   setAwsAccId]   = useState("");

  // Azure Functions state
  const [azureApps,  setAzureApps]  = useState<AzureFunctionApp[]>([]);
  const [azureSummary, setAzureSummary] = useState<AzureSummary | null>(null);
  const [azureAccId, setAzureAccId] = useState("");
  const [expandedApp, setExpandedApp] = useState<string | null>(null);

  const [activeTab,  setActiveTab]  = useState<"aws" | "azure">("aws");
  const [loading,    setLoading]    = useState(false);
  const [error,      setError]      = useState("");

  const awsAccounts   = accounts.filter(a => a.provider === "aws");
  const azureAccounts = accounts.filter(a => a.provider === "azure");

  const loadLambda = useCallback(async (accId: string) => {
    if (!accId) return;
    setLoading(true); setError("");
    try {
      const res  = await fetch("/api/cloud/aws/serverless", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: accId, detailed: false }),
      });
      const data = await res.json();
      if (data.ok) { setFunctions(data.functions ?? []); setSummary(data.summary ?? null); }
      else setError(data.error ?? "Failed to load Lambda functions");
    } catch (e) { setError(String(e)); }
    finally { setLoading(false); }
  }, []);

  const loadAzure = useCallback(async (accId: string) => {
    if (!accId) return;
    setLoading(true); setError("");
    try {
      const res  = await fetch("/api/cloud/azure/serverless", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: accId }),
      });
      const data = await res.json();
      if (data.ok) { setAzureApps(data.functionApps ?? []); setAzureSummary(data.summary ?? null); }
      else setError(data.error ?? "Failed to load Azure Function Apps");
    } catch (e) { setError(String(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (awsAccounts.length > 0 && !awsAccId) setAwsAccId(awsAccounts[0].id);
  }, [awsAccounts, awsAccId]);

  useEffect(() => {
    if (azureAccounts.length > 0 && !azureAccId) setAzureAccId(azureAccounts[0].id);
  }, [azureAccounts, azureAccId]);

  useEffect(() => { if (activeTab === "aws"   && awsAccId)   loadLambda(awsAccId);   }, [activeTab, awsAccId,   loadLambda]);
  useEffect(() => { if (activeTab === "azure" && azureAccId) loadAzure(azureAccId);  }, [activeTab, azureAccId, loadAzure]);

  function refresh() {
    if (activeTab === "aws")   loadLambda(awsAccId);
    if (activeTab === "azure") loadAzure(azureAccId);
  }

  const activeSummary = activeTab === "aws" ? summary : azureSummary;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Code size={18} className="text-gold-500" /> Serverless Functions
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">AWS Lambda · Azure Functions — invocations, errors, health</p>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === "aws" && awsAccounts.length > 1 && (
            <select value={awsAccId} onChange={e => setAwsAccId(e.target.value)}
              className="bg-navy-900 border border-white/8 text-xs text-white rounded px-2 py-1.5 outline-none">
              {awsAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          {activeTab === "azure" && azureAccounts.length > 1 && (
            <select value={azureAccId} onChange={e => setAzureAccId(e.target.value)}
              className="bg-navy-900 border border-white/8 text-xs text-white rounded px-2 py-1.5 outline-none">
              {azureAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <button onClick={refresh} disabled={loading} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="card rounded px-4 py-3 border border-red-400/20 bg-red-400/5">
          <p className="text-xs text-red-400">{error}</p>
        </div>
      )}

      {/* Summary cards */}
      {activeSummary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{activeTab === "aws" ? "Lambda Functions" : "Function Apps"}</p>
            <p className="text-2xl font-black text-white">{activeSummary.total}</p>
          </div>
          <div className="stat-card">
            <p className="text-xs text-slate-600 mb-1">Invocations (24h)</p>
            <p className="text-2xl font-black text-blue-400">{activeSummary.totalInvocations.toLocaleString()}</p>
          </div>
          <div className="stat-card">
            <p className="text-xs text-slate-600 mb-1">Errors (24h)</p>
            <p className={`text-2xl font-black ${activeSummary.totalErrors > 0 ? "text-red-400" : "text-green-400"}`}>{activeSummary.totalErrors}</p>
          </div>
          <div className="stat-card">
            <p className="text-xs text-slate-600 mb-1">Error Rate</p>
            <p className={`text-2xl font-black ${activeSummary.overallErrorRatePct > 2 ? "text-red-400" : "text-green-400"}`}>
              {activeSummary.overallErrorRatePct}%
            </p>
          </div>
        </div>
      )}

      {/* Health overview */}
      {activeSummary && (
        <div className="grid grid-cols-3 gap-4">
          {(["healthy", "warning", "critical"] as const).map(h => {
            const cfg  = HEALTH_CONFIG[h];
            const Icon = cfg.icon;
            return (
              <div key={h} className="stat-card flex items-center gap-3">
                <Icon size={20} className={cfg.color} />
                <div>
                  <p className="text-xs text-slate-600">{cfg.label}</p>
                  <p className={`text-xl font-black ${cfg.color}`}>{activeSummary[h]}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Provider tabs */}
      <div className="flex gap-1 border-b border-white/5">
        {([["aws", "AWS Lambda"], ["azure", "Azure Functions"]] as const).map(([id, label]) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={`text-xs px-4 py-2 transition-colors border-b-2 -mb-px ${activeTab === id ? "text-white border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* AWS Lambda table */}
      {activeTab === "aws" && (
        <div className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5">
            <p className="text-sm font-semibold text-white">Lambda Functions</p>
          </div>
          {loading ? (
            <p className="text-xs text-slate-500 px-5 py-6 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading…</p>
          ) : awsAccounts.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-sm text-white font-semibold">No AWS Account Connected</p>
              <p className="text-xs text-slate-600 mt-1">Add an AWS account in Cloud Accounts.</p>
            </div>
          ) : functions.length === 0 ? (
            <p className="text-xs text-slate-500 px-5 py-6">No Lambda functions found in this account/region.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/5">
                    {["Function", "Runtime", "Memory", "Invocations", "Errors", "Throttles", "Avg Duration", "Health"].map(h => (
                      <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-3 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {functions.map(fn => {
                    const hcfg  = HEALTH_CONFIG[fn.healthStatus];
                    const HIcon = hcfg.icon;
                    return (
                      <tr key={fn.arn} className="border-b border-white/4 hover:bg-white/2 transition-colors">
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-white truncate max-w-40">{fn.name}</p>
                          <p className="text-xs text-slate-600 truncate max-w-40">{fn.description || fn.handler}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">{fn.runtime}</td>
                        <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">{fn.memoryMb} MB</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Zap size={11} className="text-blue-400" />
                            <span className="text-xs text-white">{fn.metrics.invocations24h.toLocaleString()}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-semibold ${fn.metrics.errors24h > 0 ? "text-red-400" : "text-green-400"}`}>
                            {fn.metrics.errors24h}{fn.metrics.errors24h > 0 && ` (${fn.metrics.errorRatePct}%)`}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-400">{fn.metrics.throttles24h}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Clock size={11} className="text-slate-500" />
                            <span className="text-xs text-white">{fn.metrics.avgDurationMs} ms</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <HIcon size={13} className={hcfg.color} />
                            <span className={`text-xs ${hcfg.color}`}>{hcfg.label}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Azure Functions list */}
      {activeTab === "azure" && (
        <div className="flex flex-col gap-3">
          {loading ? (
            <p className="text-xs text-slate-500 flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Loading Function Apps…</p>
          ) : azureAccounts.length === 0 ? (
            <div className="card rounded-lg px-5 py-8 text-center">
              <p className="text-sm text-white font-semibold">No Azure Account Connected</p>
              <p className="text-xs text-slate-600 mt-1">Add an Azure account in Cloud Accounts.</p>
            </div>
          ) : azureApps.length === 0 ? (
            <div className="card rounded-lg px-5 py-6">
              <p className="text-xs text-slate-500">No Function Apps found in this Azure subscription.</p>
            </div>
          ) : azureApps.map(app => {
            const hcfg  = HEALTH_CONFIG[app.healthStatus];
            const HIcon = hcfg.icon;
            return (
              <div key={app.id} className="card rounded-lg overflow-hidden">
                <button
                  onClick={() => setExpandedApp(e => e === app.id ? null : app.id)}
                  className="w-full flex items-center gap-4 px-5 py-4 hover:bg-white/2 transition-colors text-left"
                >
                  <div className={`w-2 h-2 rounded-full shrink-0 ${app.state === "Running" ? "bg-green-400" : "bg-yellow-400"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{app.name}</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {app.runtime || "unknown"}{app.runtimeVersion ? ` ${app.runtimeVersion}` : ""}
                      {" "}· {app.functionCount} function{app.functionCount !== 1 ? "s" : ""}
                      {" "}· {app.location} · {app.resourceGroup}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {app.metrics.invocations24h > 0 && (
                      <span className="text-xs text-blue-400">{app.metrics.invocations24h.toLocaleString()} inv</span>
                    )}
                    {app.metrics.errors24h > 0 && (
                      <span className="text-xs text-red-400">{app.metrics.errors24h} err</span>
                    )}
                    <HIcon size={13} className={hcfg.color} />
                    <span className={`text-xs ${hcfg.color}`}>{hcfg.label}</span>
                    {expandedApp === app.id ? <ChevronDown size={13} className="text-slate-500" /> : <ChevronRight size={13} className="text-slate-500" />}
                  </div>
                </button>
                {expandedApp === app.id && app.functions.length > 0 && (
                  <div className="border-t border-white/5 px-5 py-4">
                    <p className="text-xs font-semibold text-white mb-3">Individual Functions</p>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                      {app.functions.map(f => (
                        <div key={f.name} className="bg-navy-900 rounded px-3 py-2 border border-white/5 flex items-center gap-2">
                          <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${f.isDisabled ? "bg-slate-600" : "bg-green-400"}`} />
                          <span className="text-xs text-slate-300 truncate">{f.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
