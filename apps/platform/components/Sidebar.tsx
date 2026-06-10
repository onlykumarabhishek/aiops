"use client";
import { useState, useEffect } from "react";
import {
  LayoutDashboard, Code2, Server, HardDrive, Shield,
  ScrollText, Network, Key, Bell, Settings, ChevronRight,
  LogOut, Users, Cloud, DollarSign, Activity, GitBranch, Zap, Layers,
  Heart, BookOpen, BellRing, ShieldCheck, GitCompare, Siren, UserCog, ClipboardList,
  Package, CalendarClock, TrendingDown, Box, Code, BarChart3, Calculator
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const navSections = [
  {
    label: "Overview",
    items: [
      { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "Develop",
    items: [
      { id: "deploy", label: "Deploy", icon: Code2 },
      { id: "cicd", label: "CI/CD Pipelines", icon: GitBranch },
      { id: "catalog", label: "Service Catalog", icon: Package },
    ],
  },
  {
    label: "Infrastructure",
    items: [
      { id: "compute", label: "Compute", icon: Server },
      { id: "storage", label: "Storage", icon: HardDrive },
      { id: "networking", label: "Networking", icon: Network },
      { id: "stacks", label: "IaC Stacks", icon: Layers },
    ],
  },
  {
    label: "Security",
    items: [
      { id: "secaudit", label: "Security Audit",      icon: Shield },
      { id: "security", label: "Zero Trust Controls", icon: ShieldCheck },
      { id: "keys",     label: "Key Management",      icon: Key },
      { id: "iam",      label: "IAM & RBAC",          icon: Users },
      { id: "alerts",   label: "Real-Time Alerts",    icon: Bell },
    ],
  },
  {
    label: "Integrations",
    items: [
      { id: "clouds",     label: "Cloud Accounts",   icon: Cloud },
      { id: "infra",      label: "Infrastructure",   icon: Layers },
      { id: "resources",  label: "Resource Actions", icon: Zap },
      { id: "monitoring", label: "Monitoring",       icon: Activity },
      { id: "selfhealing",label: "Self-Healing",     icon: Heart },
      { id: "billing",    label: "Billing & Costs",  icon: DollarSign },
      { id: "alertsnotif",label: "Alert Channels",   icon: BellRing },
      { id: "docs",       label: "Documentation",    icon: BookOpen },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { id: "inventory",   label: "Asset Inventory",    icon: Package },
      { id: "costsavings", label: "Cost Optimizer",     icon: TrendingDown },
      { id: "serverless",  label: "Serverless",         icon: Code },
      { id: "kubernetes",  label: "Kubernetes",         icon: Box },
      { id: "scheduler",   label: "Automation Scheduler", icon: CalendarClock },
      { id: "showback",    label: "FinOps Showback",    icon: DollarSign },
    ],
  },
  {
    label: "Compliance",
    items: [
      { id: "logs",       label: "Access Logs",   icon: ScrollText },
      { id: "auditlogs",  label: "Audit Trail",   icon: BarChart3 },
      { id: "compliance", label: "Compliance",    icon: ShieldCheck },
    ],
  },
  {
    label: "Operations",
    items: [
      { id: "incidents",  label: "Incident Management", icon: Siren },
      { id: "drift",      label: "Drift Detection",      icon: GitCompare },
      { id: "slo",        label: "SLOs",                 icon: Activity },
      { id: "approvals",  label: "Infra Approvals",      icon: ShieldCheck },
      { id: "agent",      label: "AI Agent",             icon: Zap },
    ],
  },
  {
    label: "Consulting",
    items: [
      { id: "maturity",  label: "Cloud Maturity",      icon: ClipboardList },
      { id: "tcofinops", label: "TCO & FinOps",        icon: Calculator },
    ],
  },
  {
    label: "Admin",
    items: [
      { id: "org",       label: "Organization",        icon: Users },
      { id: "users",     label: "User Management",     icon: UserCog },
    ],
  },
];

interface SidebarProps {
  activePage: string;
  onNavigate: (page: string) => void;
}

export default function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const { logout } = useAuth();

  useEffect(() => {
    const load = () =>
      fetch("/api/approvals?status=pending")
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.ok) setPendingApprovals(d.approvals?.length ?? 0); })
        .catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <aside
      className={`flex flex-col bg-navy-900 border-r border-white/5 transition-all duration-200 ${
        collapsed ? "w-14" : "w-56"
      } shrink-0`}
    >
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-3 py-3 border-b border-white/5"
        style={{ borderTop: "3px solid #7C3AED" }}>
        <div className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center"
          style={{ background: "#7C3AED" }}>
          <Cloud size={14} className="text-white" />
        </div>
        {!collapsed && (
          <div className="flex flex-col leading-none">
            <span className="text-white font-black text-sm tracking-tight whitespace-nowrap"
              style={{ fontFamily: "Montserrat, sans-serif" }}>expleo</span>
            <span className="text-slate-600 text-xs font-semibold uppercase tracking-widest">cloud.ai</span>
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="ml-auto text-slate-600 hover:text-slate-400 transition-colors"
        >
          <ChevronRight size={13} className={`transition-transform ${collapsed ? "" : "rotate-180"}`} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 flex flex-col gap-5">
        {navSections.map((section) => (
          <div key={section.label}>
            {!collapsed && (
              <p className="section-label px-2 mb-1.5">{section.label}</p>
            )}
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`sidebar-link w-full text-left ${activePage === item.id ? "active" : ""} ${collapsed ? "justify-center px-0" : ""}`}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={15} className="shrink-0" />
                  {!collapsed && (
                    <span className="flex-1 flex items-center justify-between">
                      {item.label}
                      {item.id === "approvals" && pendingApprovals > 0 && (
                        <span className="ml-1 min-w-[18px] h-[18px] rounded-full text-[10px] font-black text-white flex items-center justify-center px-1"
                          style={{ background: "#7C3AED" }}>
                          {pendingApprovals > 99 ? "99+" : pendingApprovals}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom */}
      <div className="px-2 pb-4 border-t border-white/5 pt-3 flex flex-col gap-1">
        <button
          onClick={() => onNavigate("settings")}
          className={`sidebar-link w-full text-left ${activePage === "settings" ? "active" : ""} ${collapsed ? "justify-center px-0" : ""}`}
        >
          <Settings size={15} className="shrink-0" />
          {!collapsed && <span>Settings</span>}
        </button>
        <button onClick={logout} className={`sidebar-link w-full text-left ${collapsed ? "justify-center px-0" : ""}`}>
          <LogOut size={15} className="shrink-0 text-red-400/50" />
          {!collapsed && <span className="text-red-400/50">Sign Out</span>}
        </button>
      </div>
    </aside>
  );
}
