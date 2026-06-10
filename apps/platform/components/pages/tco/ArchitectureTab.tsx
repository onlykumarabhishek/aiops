"use client";
import { Cloud, Layers, Server, Gauge, Network, Database, DollarSign, type LucideIcon } from "lucide-react";
import { Card } from "./ui";

const STACK = [
  ["Orchestration",  "Kubernetes",              "EKS",         "AKS",               "GKE"],
  ["API / services", "FastAPI (Python)",        "on K8s",      "on K8s",            "on K8s"],
  ["Relational DB",  "PostgreSQL",              "RDS",         "DB for PostgreSQL", "Cloud SQL"],
  ["Object storage", "S3-compatible API",       "S3",          "Blob",              "GCS"],
  ["Cache / queue",  "Redis",                   "ElastiCache", "Cache for Redis",   "Memorystore"],
  ["Identity",       "OIDC / Keycloak",         "Cognito",     "Entra ID",          "Identity Platform"],
  ["Secrets",        "HashiCorp Vault",         "Secrets Mgr", "Key Vault",         "Secret Mgr"],
  ["Observability",  "OpenTelemetry + Grafana", "CloudWatch",  "Monitor",           "Cloud Ops"],
  ["CDN / WAF",      "Cloudflare (or native)",  "CloudFront",  "Front Door",        "Cloud CDN"],
  ["IaC",            "Terraform + Helm",        "Terraform",   "Terraform",         "Terraform"],
  ["Cost ingestion", "FOCUS schema",            "CUR",         "Cost exports",      "Billing export"],
];
const AGNOSTIC = [
  ["Kubernetes as the universal runtime", "The same Helm chart deploys unchanged to EKS, AKS or GKE — the substrate, not the cloud, runs the app."],
  ["Open-source data layer",              "PostgreSQL + the S3 storage API are available everywhere; no proprietary database or warehouse to migrate off."],
  ["Standards at every boundary",         "OIDC for auth, OpenTelemetry for telemetry, Terraform for provisioning, FOCUS for cost data — vendor-neutral by spec."],
  ["Adapters, not dependencies",          "Storage, identity and billing connectors sit behind interfaces; swapping a cloud means swapping one adapter, not the app."],
  ["Stateless & 12-factor",               "Services hold no local state, so they scale and relocate freely — including into the client's own cloud account."],
];
const ROADMAP = [
  ["Phase 0 — Prototype", "now",      "This clickable console + the validated model. Proves the lens and the numbers. Statically hostable anywhere.", "#646c80"],
  ["Phase 1 — MVP",       "6–8 wks",  "FastAPI + calc engine + PostgreSQL + React SPA. Manual cost-file upload normalised to FOCUS. Keycloak auth, containerised, one-cloud deploy written cloud-agnostic.", "#7C3AED"],
  ["Phase 2 — Connected", "+8 wks",   "Automated AWS/Azure/GCP billing connectors, multi-tenant RBAC, automated showback / chargeback statements, scheduled refresh, anomaly detection.", "#2dd4bf"],
  ["Phase 3 — Optimising","+ongoing", "Recommendation engine, what-if scenario modelling, ticketing integration and cross-client benchmarking.", "#34d399"],
];
const TOPOLOGY: { t: string; s: string; c: string; icon: LucideIcon }[] = [
  { t: "CDN + WAF → Static SPA (React)", s: "Cloudflare / native · S3-API bucket + CDN", c: "#2dd4bf", icon: Cloud },
  { t: "Kubernetes — EKS / AKS / GKE", s: "one Helm chart · Ingress / API gateway", c: "#7C3AED", icon: Layers },
  { t: "FastAPI services · Async workers", s: "stateless · 12-factor · ingest & reports", c: "#38bdf8", icon: Server },
  { t: "TCO / FinOps calc engine", s: "pure domain core — cloud-independent", c: "#2dd4bf", icon: Gauge },
  { t: "Adapter layer", s: "storage · identity · billing connectors", c: "#818cf8", icon: Network },
  { t: "PostgreSQL · Object store · Redis", s: "RDS / Azure / Cloud SQL · S3-API · cache", c: "#34d399", icon: Database },
  { t: "Cost connectors → FOCUS normaliser", s: "AWS CUR · Azure exports · GCP billing", c: "#fbbf24", icon: DollarSign },
];

export default function ArchitectureTab() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Deployment topology" hint="Standards at every boundary; cloud-specific code isolated behind adapters">
          <div className="flex flex-col gap-2.5">
            {TOPOLOGY.map((b, i) => {
              const Icon = b.icon;
              return (
                <div key={i} className="flex items-center gap-3 rounded-lg border border-white/8 bg-navy-800 px-3 py-2.5" style={{ borderLeft: `3px solid ${b.c}` }}>
                  <Icon size={16} style={{ color: b.c }} className="shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-slate-200">{b.t}</p>
                    <p className="text-[10px] text-slate-500 font-mono">{b.s}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card title="Cloud-agnostic stack" hint="Portable choice → equivalent managed service per cloud">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-600">
                  {["Layer", "Portable choice", "AWS", "Azure", "GCP"].map((h) => <th key={h} className="text-left font-semibold px-2 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {STACK.map((row) => (
                  <tr key={row[0]} className="border-b border-white/5">
                    <td className="px-2 py-2 text-slate-500">{row[0]}</td>
                    <td className="px-2 py-2 font-semibold text-slate-200">{row[1]}</td>
                    <td className="px-2 py-2 text-slate-500">{row[2]}</td>
                    <td className="px-2 py-2 text-slate-500">{row[3]}</td>
                    <td className="px-2 py-2 text-slate-500">{row[4]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Why it stays portable" hint="The five levers that prevent lock-in">
          <div>
            {AGNOSTIC.map((a, i) => (
              <div key={i} className={`flex gap-3 py-2.5 ${i < AGNOSTIC.length - 1 ? "border-b border-white/5" : ""}`}>
                <span className="font-mono text-expleo-red font-semibold text-xs">0{i + 1}</span>
                <div>
                  <p className="font-semibold text-slate-200 text-xs">{a[0]}</p>
                  <p className="text-slate-500 text-[11px] mt-0.5">{a[1]}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="MVP roadmap" hint="From this prototype to a multi-tenant product">
          <div className="flex flex-col gap-2.5">
            {ROADMAP.map((r, i) => (
              <div key={i} className="rounded-xl border border-white/8 bg-navy-800 px-4 py-3" style={{ borderLeft: `3px solid ${r[3]}` }}>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200" style={{ fontFamily: "Montserrat, sans-serif" }}>{r[0]}</h4>
                  <span className="text-[10px] text-slate-500">{r[1]}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{r[2]}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
