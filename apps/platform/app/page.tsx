"use client";
import { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import AuthScreen from "@/components/AuthScreen";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import DashboardPage from "@/components/pages/DashboardPage";
import DeployPageV2 from "@/components/pages/DeployPageV2";
import ComputePageV2 from "@/components/pages/ComputePageV2";
import StoragePageV2 from "@/components/pages/StoragePageV2";
import SecurityPage from "@/components/pages/SecurityPage";
import LogsPage from "@/components/pages/LogsPage";
import IAMPage from "@/components/pages/IAMPage";
import AlertsPage from "@/components/pages/AlertsPage";
import CloudIntegrationsPage from "@/components/pages/CloudIntegrationsPage";
import BillingPage from "@/components/pages/BillingPage";
import MonitoringPage from "@/components/pages/MonitoringPage";
import CICDLivePage from "@/components/pages/CICDLivePage";
import ResourceActionsPage from "@/components/pages/ResourceActionsPage";
import InfrastructurePage from "@/components/pages/InfrastructurePage";
import AlertsNotificationsPage from "@/components/pages/AlertsNotificationsPage";
import SelfHealingPage from "@/components/pages/SelfHealingPage";
import DocumentationPage from "@/components/pages/DocumentationPage";
import CompliancePage from "@/components/pages/CompliancePage";
import DriftDetectionPage from "@/components/pages/DriftDetectionPage";
import IncidentManagementPage from "@/components/pages/IncidentManagementPage";
import AuditLogsPage from "@/components/pages/AuditLogsPage";
import UserManagementPage from "@/components/pages/UserManagementPage";
import FullSettingsPage from "@/components/pages/SettingsPage";
import ChatPanel from "@/components/ChatPanel";
import CloudMaturityPage from "@/components/pages/CloudMaturityPage";
import InventoryPage from "@/components/pages/InventoryPage";
import SchedulerPage from "@/components/pages/SchedulerPage";
import CostSavingsPage from "@/components/pages/CostSavingsPage";
import ServerlessPage from "@/components/pages/ServerlessPage";
import KubernetesPage from "@/components/pages/KubernetesPage";
import SecurityAuditPage from "@/components/pages/SecurityAuditPage";
import ApprovalsPage from "@/components/pages/ApprovalsPage";
import AgentPage from "@/components/pages/AgentPage";
import TcoFinopsPage from "@/components/pages/TcoFinopsPage";
import CatalogPage from "@/components/pages/CatalogPage";
import StacksPage from "@/components/pages/StacksPage";
import SLOPage from "@/components/pages/SLOPage";
import ShowbackPage from "@/components/pages/ShowbackPage";
import OrgPage from "@/components/pages/OrgPage";

function KeysPage() {
  const [apiTokens, setApiTokens] = useState<{ id: string; name: string; createdAt: string; lastUsed: string | null; expiresAt: string | null }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/tokens")
      .then(r => r.json())
      .then(d => { if (d.ok) setApiTokens(d.tokens ?? []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const active = apiTokens.filter(t => !t.expiresAt || new Date(t.expiresAt) > new Date()).length;
  const expired = apiTokens.length - active;

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Tokens", value: loading ? "—" : String(apiTokens.length) },
          { label: "Active", value: loading ? "—" : String(active) },
          { label: "Expired", value: loading ? "—" : String(expired) },
          { label: "Algorithm", value: "SHA-256" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">API Tokens</p>
        </div>
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6">Loading…</p>
        ) : apiTokens.length === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">No API tokens found. Create one in Settings → API Tokens.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Name", "Created", "Last Used", "Expires", "Status"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {apiTokens.map(t => {
                const isExpired = t.expiresAt && new Date(t.expiresAt) <= new Date();
                return (
                  <tr key={t.id} className="border-b border-white/4 table-row">
                    <td className="px-5 py-3 text-xs font-mono text-blue-400">{t.name}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{new Date(t.createdAt).toLocaleDateString()}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{t.lastUsed ? new Date(t.lastUsed).toLocaleDateString() : "Never"}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : "Never"}</td>
                    <td className="px-5 py-3">
                      <span className={isExpired ? "badge-yellow" : "badge-green"}>
                        {isExpired ? "Expired" : "Active"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function NetworkingPage() {
  const [accounts, setAccounts] = useState<{ id: string; name: string; provider: string; region: string; liveData: { ec2?: { id: string; az?: string }[] } }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/accounts")
      .then(r => r.json())
      .then(d => { if (d.ok) setAccounts(d.accounts ?? []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const awsAccounts = accounts.filter(a => a.provider === "aws");
  const regions = Array.from(new Set(accounts.map(a => a.region).filter(Boolean)));

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Connected Accounts", value: loading ? "—" : String(accounts.length) },
          { label: "AWS Accounts", value: loading ? "—" : String(awsAccounts.length) },
          { label: "Active Regions", value: loading ? "—" : String(regions.length) },
          { label: "Status", value: accounts.length > 0 ? "Connected" : "No Accounts" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5">
          <p className="text-sm font-semibold text-white">Connected Cloud Accounts</p>
        </div>
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6">Loading…</p>
        ) : accounts.length === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">No cloud accounts connected. Go to <strong>Cloud Integrations</strong> to add one.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {accounts.map(a => (
              <div key={a.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-xs font-mono text-blue-400">{a.name}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{a.provider.toUpperCase()} · {a.region || "global"}</p>
                </div>
                <span className="badge-green">Connected</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


export default function PlatformApp() {
  const { user } = useAuth();
  const [page, setPage] = useState("dashboard");

  if (!user) return <AuthScreen />;

  const renderPage = () => {
    switch (page) {
      case "dashboard":   return <DashboardPage />;
      case "deploy":      return <DeployPageV2 />;
      case "compute":     return <ComputePageV2 />;
      case "storage":     return <StoragePageV2 />;
      case "security":    return <SecurityPage />;
      case "logs":        return <LogsPage />;
      case "networking":  return <NetworkingPage />;
      case "keys":        return <KeysPage />;
      case "iam":         return <IAMPage />;
      case "alerts":      return <AlertsPage />;
      case "clouds":      return <CloudIntegrationsPage />;
      case "billing":     return <BillingPage />;
      case "monitoring":  return <MonitoringPage />;
      case "cicd":        return <CICDLivePage />;
      case "resources":   return <ResourceActionsPage />;
      case "infra":       return <InfrastructurePage />;
      case "alertsnotif": return <AlertsNotificationsPage />;
      case "selfhealing":  return <SelfHealingPage />;
      case "docs":          return <DocumentationPage />;
      case "settings":      return <FullSettingsPage />;
      case "compliance":    return <CompliancePage />;
      case "drift":         return <DriftDetectionPage />;
      case "incidents":     return <IncidentManagementPage />;
      case "auditlogs":     return <AuditLogsPage />;
      case "users":         return <UserManagementPage />;
      case "maturity":      return <CloudMaturityPage />;
      case "inventory":     return <InventoryPage />;
      case "scheduler":     return <SchedulerPage />;
      case "costsavings":   return <CostSavingsPage />;
      case "serverless":    return <ServerlessPage />;
      case "kubernetes":    return <KubernetesPage />;
      case "secaudit":    return <SecurityAuditPage />;
      case "approvals":   return <ApprovalsPage />;
      case "agent":       return <AgentPage />;
      case "tcofinops":   return <TcoFinopsPage />;
      case "catalog":     return <CatalogPage />;
      case "stacks":      return <StacksPage />;
      case "slo":         return <SLOPage />;
      case "showback":    return <ShowbackPage />;
      case "org":         return <OrgPage />;
      default:            return <DashboardPage />;
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-navy-950">
      <Sidebar activePage={page} onNavigate={setPage} />
      <div className="flex flex-col flex-1 overflow-hidden">
        <Topbar page={page} />
        <div className="flex-1 overflow-hidden">
          {renderPage()}
        </div>
      </div>
      <ChatPanel onNavigate={setPage} />
    </div>
  );
}
