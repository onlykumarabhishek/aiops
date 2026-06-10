"use client";
import { Bell, Search, ChevronDown, LogOut } from "lucide-react";
import { useSession, signOut } from "next-auth/react";
import { useState } from "react";

const pageTitles: Record<string, { title: string; sub: string }> = {
  dashboard:      { title: "Dashboard",           sub: "Platform overview & live metrics" },
  deploy:         { title: "Code & Deploy",         sub: "Write, build, and ship your workloads" },
  compute:        { title: "Compute",               sub: "Manage virtual machines and bare-metal nodes" },
  storage:        { title: "Storage",               sub: "Object, block, and file storage management" },
  networking:     { title: "Networking",             sub: "VPC, subnets, routing, and load balancers" },
  security:       { title: "Zero Trust Security",   sub: "WAF, MFA, Secure Boot, Security Groups" },
  "security-audit":{ title: "Security Audit",       sub: "Posture findings and CIS benchmark checks" },
  compliance:     { title: "Compliance",             sub: "Frameworks, controls and evidence" },
  keys:           { title: "Key Management",         sub: "Encryption keys, secrets, and certificate rotation" },
  iam:            { title: "IAM & RBAC",             sub: "Users, roles, and permission management" },
  alerts:         { title: "Real-Time Alerts",       sub: "Security events and anomaly detection" },
  logs:           { title: "Access Logs",            sub: "Audit trail and compliance reporting" },
  billing:        { title: "Billing & Costs",        sub: "Spend overview and budget alerts" },
  "cost-savings": { title: "Cost Optimizer",         sub: "Rightsizing and savings recommendations" },
  inventory:      { title: "Asset Inventory",        sub: "Unified multi-cloud resource inventory" },
  kubernetes:     { title: "Kubernetes",             sub: "EKS, AKS, and GKE cluster monitoring" },
  serverless:     { title: "Serverless",             sub: "Lambda and Azure Functions monitoring" },
  scheduler:      { title: "Automation Scheduler",  sub: "Scheduled scans and automated jobs" },
  monitoring:     { title: "Monitoring",             sub: "Metrics, logs, and health checks" },
  settings:       { title: "Settings",              sub: "Platform preferences and configuration" },
  approvals:      { title: "Infra Approval Queue",  sub: "Review and approve AI agent infrastructure requests" },
  agent:          { title: "AI Agent Orchestrator",  sub: "Autonomous multi-step cloud ops with ReAct reasoning" },
  tcofinops:      { title: "TCO & FinOps Accelerator", sub: "Product-level cost lens · maturity, optimisation & 3-yr projection" },
  cicd:           { title: "CI/CD Pipelines",        sub: "GitHub Actions, GitLab CI & Jenkins — unified status" },
  catalog:        { title: "Service Catalog",         sub: "Software catalog, maturity scorecards & golden paths" },
  stacks:         { title: "IaC Stacks",              sub: "Terraform orchestration · remote state · policy-gated runs" },
  slo:            { title: "Service Level Objectives", sub: "Error budgets and burn-rate alerts (SRE model)" },
  showback:       { title: "FinOps Showback",         sub: "Cost allocation & chargeback by team / cost-centre" },
  org:            { title: "Organization & Team",     sub: "Tenancy, members and role distribution" },
};

export default function Topbar({ page }: { page: string }) {
  const { data: session } = useSession();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const info = pageTitles[page] ?? { title: "Platform", sub: "" };

  const userEmail = session?.user?.email ?? "";
  const userName  = session?.user?.name  ?? userEmail.split("@")[0] ?? "User";
  const initials  = userName.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <header className="shrink-0 bg-navy-950 border-b border-white/5" style={{ borderTop: "2px solid #7C3AED" }}>
      <div className="h-13 flex items-center justify-between px-6 py-3">
        <div>
          <h1 className="text-sm font-bold text-white tracking-tight">{info.title}</h1>
          {info.sub && <p className="text-xs text-slate-600 mt-0.5">{info.sub}</p>}
        </div>

        <div className="flex items-center gap-3">
          {/* Search */}
          <div className="relative hidden md:block">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600" />
            <input type="text" placeholder="Search resources…"
              className="bg-navy-900 border border-white/6 text-xs text-slate-400 placeholder-slate-700 rounded-lg pl-7 pr-3 py-1.5 w-44 outline-none focus:border-expleo-red/30 transition-colors" />
          </div>

          {/* Bell */}
          <button className="relative p-1.5 text-slate-600 hover:text-slate-300 transition-colors">
            <Bell size={15} />
            <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full" style={{ background: "#7C3AED" }} />
          </button>

          {/* User dropdown */}
          <div className="relative">
            <button onClick={() => setUserMenuOpen(o => !o)}
              className="flex items-center gap-2 pl-3 border-l border-white/6 hover:opacity-80 transition-opacity">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black text-white shrink-0"
                style={{ background: "linear-gradient(135deg, #7C3AED, #4C1D95)" }}>
                {initials || "U"}
              </div>
              <div className="text-left hidden md:block">
                <p className="text-xs font-semibold text-white leading-none">{userName}</p>
                <p className="text-xs text-slate-600 leading-none mt-0.5 truncate max-w-32">{userEmail}</p>
              </div>
              <ChevronDown size={11} className="text-slate-600" />
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-48 bg-navy-900 border border-white/8 rounded-xl shadow-2xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-white/5">
                  <p className="text-xs font-semibold text-white">{userName}</p>
                  <p className="text-xs text-slate-600 truncate">{userEmail}</p>
                </div>
                <button onClick={() => { setUserMenuOpen(false); signOut({ callbackUrl: "/login" }); }}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-xs text-slate-400 hover:text-red-400 hover:bg-red-400/5 transition-colors">
                  <LogOut size={13} /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
