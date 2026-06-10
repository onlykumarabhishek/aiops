"use client";
import { useState } from "react";
import {
  Plus, Trash2, Edit2, RefreshCw, CheckCircle,
  XCircle, Clock, ChevronDown, ChevronRight, Eye, EyeOff, Loader
} from "lucide-react";
import { useCloud, CloudProvider, PROVIDER_REGIONS, CloudAccount } from "@/context/CloudContext";
import Modal, { ConfirmDialog } from "@/components/Modal";

/* ── Provider metadata ── */
const PROVIDER_META: Record<CloudProvider, { label: string; color: string; bg: string; border: string; services: string[]; credFields: { key: string; label: string; placeholder: string; secret?: boolean }[] }> = {
  aws: {
    label: "Amazon Web Services",
    color: "text-[#FF9900]",
    bg: "bg-[#FF9900]/5",
    border: "border-[#FF9900]/20",
    services: ["EC2", "S3", "RDS", "Lambda", "DynamoDB", "CloudWatch", "IAM", "VPC", "EKS", "SQS"],
    credFields: [
      { key: "accessKeyId",     label: "Access Key ID",     placeholder: "AKIAIOSFODNN7EXAMPLE" },
      { key: "secretAccessKey", label: "Secret Access Key",  placeholder: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", secret: true },
      { key: "region",          label: "Default Region",     placeholder: "ap-south-1" },
    ],
  },
  azure: {
    label: "Microsoft Azure",
    color: "text-[#0078D4]",
    bg: "bg-[#0078D4]/5",
    border: "border-[#0078D4]/20",
    services: ["Virtual Machines", "Blob Storage", "Azure SQL", "Azure AD", "AKS", "Monitor", "Key Vault", "Functions"],
    credFields: [
      { key: "clientId",       label: "Client ID (App ID)",  placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "clientSecret",  label: "Client Secret",        placeholder: "••••••••••••••", secret: true },
      { key: "tenantId",      label: "Tenant ID",            placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { key: "subscriptionId",label: "Subscription ID",      placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
    ],
  },
  gcp: {
    label: "Google Cloud Platform",
    color: "text-[#4285F4]",
    bg: "bg-[#4285F4]/5",
    border: "border-[#4285F4]/20",
    services: ["Compute Engine", "Cloud Storage", "BigQuery", "Vertex AI", "Cloud Run", "GKE", "Pub/Sub", "Cloud SQL"],
    credFields: [
      { key: "projectId",        label: "Project ID",                       placeholder: "my-gcp-project" },
      { key: "serviceAccountKey", label: "Service Account Key (JSON)",      placeholder: '{ "type": "service_account", ... }', secret: true },
    ],
  },
};

const PROVIDER_LOGOS: Record<CloudProvider, React.ReactNode> = {
  aws: (
    <svg viewBox="0 0 48 48" className="w-full h-full" fill="none">
      <path d="M13.5 28.5c-3.8 1.6-6 3.6-6 5.5 0 3.3 7.4 6 16.5 6s16.5-2.7 16.5-6c0-1.9-2.2-3.9-6-5.5" stroke="#FF9900" strokeWidth="2" strokeLinecap="round"/>
      <path d="M24 8c-4.4 0-8 3.6-8 8s3.6 8 8 8 8-3.6 8-8-3.6-8-8-8z" fill="#FF9900" opacity="0.15"/>
      <circle cx="24" cy="16" r="5" fill="#FF9900"/>
      <path d="M24 29v5M17 32l3-4M31 32l-3-4" stroke="#FF9900" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  ),
  azure: (
    <svg viewBox="0 0 48 48" className="w-full h-full" fill="none">
      <path d="M20 8l-12 24h8l-4 8h20L20 8z" fill="#0078D4" opacity="0.15"/>
      <path d="M20 8l-12 24h8l-4 8h20L20 8z" stroke="#0078D4" strokeWidth="1.5" strokeLinejoin="round"/>
      <path d="M28 8l8 32" stroke="#0078D4" strokeWidth="1.5" strokeLinecap="round" opacity="0.5"/>
    </svg>
  ),
  gcp: (
    <svg viewBox="0 0 48 48" className="w-full h-full" fill="none">
      <circle cx="24" cy="24" r="14" fill="#4285F4" opacity="0.1" stroke="#4285F4" strokeWidth="1.5"/>
      <path d="M24 10a14 14 0 0 1 14 14" stroke="#EA4335" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M38 24a14 14 0 0 1-14 14" stroke="#FBBC04" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M24 38a14 14 0 0 1-14-14" stroke="#34A853" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M10 24a14 14 0 0 1 14-14" stroke="#4285F4" strokeWidth="2.5" strokeLinecap="round"/>
      <circle cx="24" cy="24" r="4" fill="#4285F4"/>
    </svg>
  ),
};

const statusIcon = (s: CloudAccount["status"]) => {
  if (s === "connected") return <CheckCircle size={13} className="text-green-400" />;
  if (s === "error")     return <XCircle size={13} className="text-red-400" />;
  return <Clock size={13} className="text-yellow-400 animate-pulse" />;
};

const statusBadge = (s: CloudAccount["status"]) => {
  if (s === "connected") return <span className="badge-green">Connected</span>;
  if (s === "error")     return <span className="badge-red">Error</span>;
  return <span className="badge-yellow">Syncing…</span>;
};

/* ── AccountCard ── */
function AccountCard({ account, onEdit, onDelete, onSync }: {
  account: CloudAccount;
  onEdit: () => void;
  onDelete: () => void;
  onSync: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = PROVIDER_META[account.provider];
  type LiveData = {
    // AWS
    ec2?: Record<string,unknown>[]; s3?: Record<string,unknown>[]; iam?: Record<string,unknown>[];
    lambda?: Record<string,unknown>[]; rds?: Record<string,unknown>[];
    dynamodb?: Record<string,unknown>[]; sqs?: Record<string,unknown>[]; sns?: Record<string,unknown>[];
    eks?: Record<string,unknown>[]; ecs?: Record<string,unknown>[]; elasticache?: Record<string,unknown>[];
    cloudfront?: Record<string,unknown>[]; route53?: Record<string,unknown>[]; vpcs?: Record<string,unknown>[];
    // Azure
    virtualMachines?: Record<string,unknown>[]; storageAccounts?: Record<string,unknown>[];
    resourceGroups?: Record<string,unknown>[]; aksClusters?: Record<string,unknown>[];
    functionApps?: Record<string,unknown>[]; webApps?: Record<string,unknown>[];
    sqlServers?: Record<string,unknown>[]; sqlDatabases?: Record<string,unknown>[];
    cosmosAccounts?: Record<string,unknown>[]; serviceBusNS?: Record<string,unknown>[];
    keyVaults?: Record<string,unknown>[]; virtualNetworks?: Record<string,unknown>[];
    // GCP
    instances?: Record<string,unknown>[]; buckets?: Record<string,unknown>[];
    gkeClusters?: Record<string,unknown>[]; pubsubTopics?: Record<string,unknown>[];
    gcpProject?: Record<string,unknown>;
    error?: string
  };
  const ld = account.liveData as LiveData | undefined;

  return (
    <div className={`rounded-lg border ${meta.border} ${meta.bg} overflow-hidden`}>
      {/* Header */}
      <div className="p-4 flex items-start gap-3">
        <div className="w-9 h-9 shrink-0">{PROVIDER_LOGOS[account.provider]}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-bold text-white">{account.name}</p>
            {statusBadge(account.status)}
          </div>
          <p className={`text-xs font-mono mt-0.5 ${meta.color} opacity-80`}>{account.accountId}</p>
          <p className="text-xs text-slate-600 mt-0.5">{meta.label} · {account.region}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={onSync} title="Sync"
            className="p-1.5 text-slate-600 hover:text-blue-400 transition-colors">
            {account.status === "pending"
              ? <Loader size={13} className="animate-spin" />
              : <RefreshCw size={13} />}
          </button>
          <button onClick={onEdit} className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors" title="Edit"><Edit2 size={13} /></button>
          <button onClick={onDelete} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Remove"><Trash2 size={13} /></button>
        </div>
      </div>

      {/* Resource summary */}
      <div className="grid grid-cols-4 border-t border-white/5">
        {[
          { label: "Compute", value: account.resources.compute },
          { label: "Storage", value: account.resources.storage },
          { label: "Network", value: account.resources.network },
          { label: "Est. Cost", value: account.resources.cost, isStr: true },
        ].map(r => (
          <div key={r.label} className="p-3 border-r border-white/5 last:border-0 text-center">
            <p className={`text-sm font-black ${meta.color}`}>{r.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{r.label}</p>
          </div>
        ))}
      </div>

      {/* Services + live data expand */}
      <div className="border-t border-white/5 px-4 py-3">
        <button onClick={() => setExpanded(e => !e)}
          className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-400 transition-colors w-full">
          {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          <span>{account.services.length} linked services</span>
          {ld && !ld.error && (
            <span className="ml-auto text-xs text-green-400/70">● Live data</span>
          )}
          {ld?.error && (
            <span className="ml-auto text-xs text-red-400/70">⚠ {ld.error.slice(0, 40)}</span>
          )}
        </button>

        {expanded && (
          <div className="mt-3 space-y-3">
            {/* Linked service badges */}
            <div className="flex flex-wrap gap-1.5">
              {account.services.map(s => (
                <span key={s} className={`text-xs px-2 py-0.5 rounded border ${meta.border} ${meta.color} opacity-80`}>{s}</span>
              ))}
            </div>

            {/* AWS live data */}
            {account.provider === "aws" && ld ? (
              <div className="space-y-2">
                {Array.isArray(ld.ec2) && ld.ec2.length > 0 && (
                  <LiveTable title="EC2 Instances" color={meta.color}
                    columns={["Name", "Type", "State", "IP", "AZ"]}
                    rows={ld.ec2.slice(0, 8).map(i => [
                      String(i.name ?? i.id ?? "—"), String(i.type ?? "—"),
                      String(i.state ?? "—"), String(i.privateIp ?? "—"), String(i.az ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.s3) && ld.s3.length > 0 && (
                  <LiveTable title="S3 Buckets" color={meta.color}
                    columns={["Name", "Created"]}
                    rows={ld.s3.slice(0, 8).map(b => [
                      String(b.name ?? "—"),
                      String(b.creationDate ? new Date(b.creationDate as string).toLocaleDateString() : "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.lambda) && ld.lambda.length > 0 && (
                  <LiveTable title="Lambda Functions" color={meta.color}
                    columns={["Name", "Runtime", "Memory", "Size"]}
                    rows={ld.lambda.slice(0, 8).map(f => [
                      String(f.name ?? "—"), String(f.runtime ?? "—"),
                      String(f.memory ? `${f.memory} MB` : "—"),
                      String(f.size ? `${Math.round((f.size as number)/1024)} KB` : "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.rds) && ld.rds.length > 0 && (
                  <LiveTable title="RDS Databases" color={meta.color}
                    columns={["ID", "Engine", "Class", "Status", "AZ"]}
                    rows={ld.rds.slice(0, 8).map(d => [
                      String(d.id ?? "—"), String(d.engine ?? "—"),
                      String(d.instanceClass ?? "—"), String(d.status ?? "—"), String(d.az ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.dynamodb) && ld.dynamodb.length > 0 && (
                  <LiveTable title="DynamoDB Tables" color={meta.color}
                    columns={["Name", "Status", "Items"]}
                    rows={ld.dynamodb.slice(0, 8).map(t => [
                      String(t.name ?? "—"), String(t.status ?? "—"),
                      String(t.itemCount ?? 0),
                    ])}
                  />
                )}
                {Array.isArray(ld.eks) && ld.eks.length > 0 && (
                  <LiveTable title="EKS Clusters" color={meta.color}
                    columns={["Name", "Status"]}
                    rows={ld.eks.slice(0, 8).map(c => [
                      String(c.name ?? "—"), String(c.status ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.ecs) && ld.ecs.length > 0 && (
                  <LiveTable title="ECS Clusters" color={meta.color}
                    columns={["Name", "Status", "Services", "Tasks"]}
                    rows={ld.ecs.slice(0, 8).map(c => [
                      String(c.name ?? "—"), String(c.status ?? "—"),
                      String(c.activeServices ?? 0), String(c.runningTasks ?? 0),
                    ])}
                  />
                )}
                {Array.isArray(ld.sqs) && ld.sqs.length > 0 && (
                  <LiveTable title="SQS Queues" color={meta.color}
                    columns={["Name"]}
                    rows={ld.sqs.slice(0, 8).map(q => [String(q.name ?? q.url ?? "—")])}
                  />
                )}
                {Array.isArray(ld.sns) && ld.sns.length > 0 && (
                  <LiveTable title="SNS Topics" color={meta.color}
                    columns={["Name", "ARN"]}
                    rows={ld.sns.slice(0, 8).map(t => [
                      String(t.name ?? "—"), String((t.arn as string ?? "").split(":").slice(-1)[0] ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.elasticache) && ld.elasticache.length > 0 && (
                  <LiveTable title="ElastiCache Clusters" color={meta.color}
                    columns={["ID", "Engine", "Node Type", "Status"]}
                    rows={ld.elasticache.slice(0, 8).map(c => [
                      String(c.id ?? "—"), String(c.engine ?? "—"),
                      String(c.nodeType ?? "—"), String(c.status ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.cloudfront) && ld.cloudfront.length > 0 && (
                  <LiveTable title="CloudFront Distributions" color={meta.color}
                    columns={["ID", "Domain", "Status", "Origins"]}
                    rows={ld.cloudfront.slice(0, 8).map(d => [
                      String(d.id ?? "—"), String(d.domain ?? "—"),
                      String(d.status ?? "—"), String(d.origins ?? 0),
                    ])}
                  />
                )}
                {Array.isArray(ld.route53) && ld.route53.length > 0 && (
                  <LiveTable title="Route 53 Hosted Zones" color={meta.color}
                    columns={["Name", "Type"]}
                    rows={ld.route53.slice(0, 8).map(z => [
                      String(z.name ?? "—"), String(z.type ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.vpcs) && ld.vpcs.filter(v => !v.isDefault).length > 0 && (
                  <LiveTable title="VPCs" color={meta.color}
                    columns={["ID", "CIDR", "State"]}
                    rows={ld.vpcs.filter(v => !v.isDefault).slice(0, 8).map(v => [
                      String(v.id ?? "—"), String(v.cidr ?? "—"), String(v.state ?? "—"),
                    ])}
                  />
                )}
              </div>
            ) : null}

            {/* Azure live data */}
            {account.provider === "azure" && ld ? (
              <div className="space-y-2">
                {Array.isArray(ld.virtualMachines) && ld.virtualMachines.length > 0 && (
                  <LiveTable title="Virtual Machines" color={meta.color}
                    columns={["Name", "Location", "Size", "State"]}
                    rows={ld.virtualMachines.slice(0, 8).map(v => [
                      String(v.name ?? "—"), String(v.location ?? "—"),
                      String(v.size ?? "—"), String(v.state ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.aksClusters) && ld.aksClusters.length > 0 && (
                  <LiveTable title="AKS Clusters" color={meta.color}
                    columns={["Name", "Location", "k8s Version", "State"]}
                    rows={ld.aksClusters.slice(0, 8).map(c => [
                      String(c.name ?? "—"), String(c.location ?? "—"),
                      String(c.k8sVersion ?? "—"), String(c.state ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.functionApps) && ld.functionApps.length > 0 && (
                  <LiveTable title="Azure Functions" color={meta.color}
                    columns={["Name", "Location", "State"]}
                    rows={ld.functionApps.slice(0, 8).map(f => [
                      String(f.name ?? "—"), String(f.location ?? "—"), String(f.state ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.webApps) && ld.webApps.length > 0 && (
                  <LiveTable title="App Service" color={meta.color}
                    columns={["Name", "Location", "Kind", "State"]}
                    rows={ld.webApps.slice(0, 8).map(a => [
                      String(a.name ?? "—"), String(a.location ?? "—"),
                      String(a.kind ?? "—"), String(a.state ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.sqlDatabases) && ld.sqlDatabases.length > 0 && (
                  <LiveTable title="Azure SQL Databases" color={meta.color}
                    columns={["Name", "Server", "Status"]}
                    rows={ld.sqlDatabases.slice(0, 8).map(d => [
                      String(d.name ?? "—"), String(d.serverName ?? "—"), String(d.status ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.cosmosAccounts) && ld.cosmosAccounts.length > 0 && (
                  <LiveTable title="Cosmos DB" color={meta.color}
                    columns={["Name", "Location", "Kind"]}
                    rows={ld.cosmosAccounts.slice(0, 8).map(c => [
                      String(c.name ?? "—"), String(c.location ?? "—"), String(c.kind ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.storageAccounts) && ld.storageAccounts.length > 0 && (
                  <LiveTable title="Storage Accounts" color={meta.color}
                    columns={["Name", "Location", "Kind", "SKU"]}
                    rows={ld.storageAccounts.slice(0, 8).map(s => [
                      String(s.name ?? "—"), String(s.location ?? "—"),
                      String(s.kind ?? "—"), String(s.sku ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.serviceBusNS) && ld.serviceBusNS.length > 0 && (
                  <LiveTable title="Service Bus" color={meta.color}
                    columns={["Name", "Location", "SKU"]}
                    rows={ld.serviceBusNS.slice(0, 8).map(s => [
                      String(s.name ?? "—"), String(s.location ?? "—"), String(s.sku ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.keyVaults) && ld.keyVaults.length > 0 && (
                  <LiveTable title="Key Vaults" color={meta.color}
                    columns={["Name", "Location"]}
                    rows={ld.keyVaults.slice(0, 8).map(k => [
                      String(k.name ?? "—"), String(k.location ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.virtualNetworks) && ld.virtualNetworks.length > 0 && (
                  <LiveTable title="Virtual Networks" color={meta.color}
                    columns={["Name", "Location", "Address Space"]}
                    rows={ld.virtualNetworks.slice(0, 8).map(v => [
                      String(v.name ?? "—"), String(v.location ?? "—"), String(v.addressSpace ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.resourceGroups) && ld.resourceGroups.length > 0 && (
                  <LiveTable title="Resource Groups" color={meta.color}
                    columns={["Name", "Location", "State"]}
                    rows={ld.resourceGroups.slice(0, 8).map(g => [
                      String(g.name ?? "—"), String(g.location ?? "—"), String(g.state ?? "—"),
                    ])}
                  />
                )}
              </div>
            ) : null}

            {/* GCP live data */}
            {account.provider === "gcp" && ld ? (
              <div className="space-y-2">
                {Array.isArray(ld.instances) && ld.instances.length > 0 && (
                  <LiveTable title="Compute Engine" color={meta.color}
                    columns={["Name", "Zone", "Machine Type", "Status", "IP"]}
                    rows={ld.instances.slice(0, 8).map(i => [
                      String(i.name ?? "—"), String(i.zone ?? "—"),
                      String(i.machineType ?? "—"), String(i.status ?? "—"), String(i.ip ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.gkeClusters) && ld.gkeClusters.length > 0 && (
                  <LiveTable title="GKE Clusters" color={meta.color}
                    columns={["Name", "Location", "k8s Version", "Nodes"]}
                    rows={ld.gkeClusters.slice(0, 8).map(c => [
                      String(c.name ?? "—"), String(c.location ?? "—"),
                      String(c.k8sVersion ?? "—"), String(c.nodeCount ?? 0),
                    ])}
                  />
                )}
                {Array.isArray(ld.buckets) && ld.buckets.length > 0 && (
                  <LiveTable title="Cloud Storage" color={meta.color}
                    columns={["Name", "Location", "Class"]}
                    rows={ld.buckets.slice(0, 8).map(b => [
                      String(b.name ?? "—"), String(b.location ?? "—"), String(b.storageClass ?? "—"),
                    ])}
                  />
                )}
                {Array.isArray(ld.pubsubTopics) && ld.pubsubTopics.length > 0 && (
                  <LiveTable title="Pub/Sub Topics" color={meta.color}
                    columns={["Name"]}
                    rows={ld.pubsubTopics.slice(0, 8).map(t => [String(t.shortName ?? t.name ?? "—")])}
                  />
                )}
                {ld.gcpProject && (
                  <div className="p-3 rounded bg-navy-950 border border-white/5 text-xs space-y-1">
                    <p className="text-slate-500 font-semibold mb-2">GCP Project</p>
                    {Object.entries(ld.gcpProject as Record<string,unknown>).map(([k, v]) => (
                      <div key={k} className="flex gap-2">
                        <span className="text-slate-600 w-28 shrink-0">{k}</span>
                        <span className={`font-mono ${meta.color} opacity-80 truncate`}>{String(v ?? "—")}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {!ld && (
              <p className="text-xs text-slate-700 italic">Press the sync button to fetch live resources.</p>
            )}
          </div>
        )}

        <p className="text-xs text-slate-700 mt-2">Last synced: {account.lastSync}</p>
      </div>
    </div>
  );
}

/* ── Reusable mini-table for live resource data ── */
function LiveTable({ title, columns, rows, color }: {
  title: string;
  columns: string[];
  rows: string[][];
  color: string;
}) {
  return (
    <div className="rounded border border-white/5 overflow-hidden">
      <div className={`px-3 py-1.5 bg-navy-950 border-b border-white/5`}>
        <p className={`text-xs font-semibold ${color} opacity-80`}>{title} <span className="text-slate-700 font-normal">({rows.length})</span></p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {columns.map(c => (
                <th key={c} className="text-left text-xs text-slate-700 font-medium px-3 py-1.5">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b border-white/4 last:border-0 hover:bg-white/[0.01]">
                {row.map((cell, j) => (
                  <td key={j} className="px-3 py-1.5 text-xs font-mono text-slate-400 truncate max-w-[160px]">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Add Account Modal ── */
const EMPTY_FORM = {
  provider: "aws" as CloudProvider,
  name: "",
  accountId: "",
  region: "",
  services: [] as string[],
  credentials: {} as Record<string, string>,
};

function AddAccountModal({ open, onClose, onAdd }: {
  open: boolean;
  onClose: () => void;
  onAdd: (acc: Omit<CloudAccount, "id" | "status" | "lastSync" | "resources">) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [form, setForm] = useState({ ...EMPTY_FORM, credentials: {} as Record<string, string> });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [addError, setAddError] = useState("");
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});

  const meta = PROVIDER_META[form.provider];

  const reset = () => { setForm({ ...EMPTY_FORM, credentials: {} }); setStep(1); setLoading(false); setAddError(""); setShowSecrets({}); };

  const handleClose = () => { reset(); onClose(); };

  const handleSubmit = async () => {
    setLoading(true);
    setAddError("");
    const regions = PROVIDER_REGIONS[form.provider];
    const result = await onAdd({
      provider: form.provider,
      name: form.name || `${meta.label} Account`,
      accountId: form.accountId,
      region: form.region || regions[0],
      services: form.services.length ? form.services : meta.services.slice(0, 3),
      credentials: {
        accessKeyId:      form.credentials["accessKeyId"],
        secretAccessKey:  form.credentials["secretAccessKey"],
        region:           form.credentials["region"],
        clientId:         form.credentials["clientId"],
        clientSecret:     form.credentials["clientSecret"],
        tenantId:         form.credentials["tenantId"],
        subscriptionId:   form.credentials["subscriptionId"],
        serviceAccountKey: form.credentials["serviceAccountKey"],
        projectId:        form.credentials["projectId"],
      },
    });
    setLoading(false);
    if (!result.ok) {
      setAddError(result.error ?? "Credential validation failed. Please check your credentials.");
      return;
    }
    reset();
    onClose();
  };

  const toggleService = (s: string) => {
    setForm(f => ({
      ...f,
      services: f.services.includes(s) ? f.services.filter(x => x !== s) : [...f.services, s],
    }));
  };

  return (
    <Modal open={open} onClose={handleClose} title="Connect Cloud Account" width="max-w-xl">
      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-6">
        {([1, 2, 3] as const).map(s => (
          <div key={s} className="flex items-center gap-2 flex-1">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all
              ${step === s ? "bg-gold-500 text-navy-950" : step > s ? "bg-green-500/20 text-green-400 border border-green-500/30" : "bg-navy-800 text-slate-600 border border-white/8"}`}>
              {step > s ? <CheckCircle size={12} /> : s}
            </div>
            <p className={`text-xs ${step === s ? "text-white font-semibold" : "text-slate-600"}`}>
              {s === 1 ? "Provider" : s === 2 ? "Credentials" : "Services"}
            </p>
            {s < 3 && <div className={`flex-1 h-px ${step > s ? "bg-green-500/30" : "bg-white/6"}`} />}
          </div>
        ))}
      </div>

      {/* Step 1: Choose provider */}
      {step === 1 && (
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-2">Cloud Provider</label>
            <div className="grid grid-cols-3 gap-3">
              {(["aws", "azure", "gcp"] as CloudProvider[]).map(p => {
                const m = PROVIDER_META[p];
                return (
                  <button key={p} onClick={() => setForm(f => ({ ...f, provider: p, credentials: {}, services: [], region: "" }))}
                    className={`p-4 rounded-lg border flex flex-col items-center gap-2 transition-all ${
                      form.provider === p ? `${m.border} ${m.bg}` : "border-white/6 hover:border-white/12"
                    }`}>
                    <div className="w-10 h-10">{PROVIDER_LOGOS[p]}</div>
                    <p className={`text-xs font-bold ${form.provider === p ? m.color : "text-slate-500"}`}>
                      {p === "aws" ? "AWS" : p === "azure" ? "Azure" : "GCP"}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="section-label block mb-1.5">Account Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder={`e.g. ${meta.label} Production`}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">
                {form.provider === "aws" ? "Account ID" : form.provider === "azure" ? "Subscription ID" : "Project ID"}
              </label>
              <input value={form.accountId} onChange={e => setForm(f => ({ ...f, accountId: e.target.value }))}
                placeholder={form.provider === "aws" ? "123456789012" : form.provider === "azure" ? "xxxx-xxxx-xxxx" : "my-gcp-project"}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Primary Region</label>
              <select value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="">Select region…</option>
                {PROVIDER_REGIONS[form.provider].map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <button onClick={() => setStep(2)} className="btn-primary">Next: Credentials</button>
          </div>
        </div>
      )}

      {/* Step 2: Credentials */}
      {step === 2 && (
        <div className="flex flex-col gap-4">
          <div className={`flex items-start gap-3 p-3 rounded-lg border ${meta.border} ${meta.bg}`}>
            <div className="w-6 h-6 shrink-0 mt-0.5">{PROVIDER_LOGOS[form.provider]}</div>
            <div>
              <p className={`text-xs font-bold ${meta.color}`}>{meta.label}</p>
              <p className="text-xs text-slate-600 mt-0.5">Enter read-only or scoped credentials. Keys are stored encrypted.</p>
            </div>
          </div>
          {meta.credFields.map(field => (
            <div key={field.key}>
              <label className="section-label block mb-1.5">{field.label}</label>
              <div className="relative">
                <input
                  value={form.credentials[field.key] ?? ""}
                  onChange={e => setForm(f => ({ ...f, credentials: { ...f.credentials, [field.key]: e.target.value } }))}
                  type={field.secret && !showSecrets[field.key] ? "password" : "text"}
                  placeholder={field.placeholder}
                  className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors font-mono pr-10"
                />
                {field.secret && (
                  <button type="button" onClick={() => setShowSecrets(s => ({ ...s, [field.key]: !s[field.key] }))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-400">
                    {showSecrets[field.key] ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                )}
              </div>
            </div>
          ))}
          <div className="p-3 rounded-lg bg-navy-950 border border-white/5 text-xs text-slate-600 leading-relaxed">
            🔒 Credentials are encrypted at rest using AES-256 and never logged. Use least-privilege IAM roles.
          </div>
          <div className="flex justify-between pt-1">
            <button onClick={() => setStep(1)} className="btn-ghost">Back</button>
            <button onClick={() => setStep(3)} className="btn-primary">Next: Services</button>
          </div>
        </div>
      )}

      {/* Step 3: Services */}
      {step === 3 && (
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-2">Select Services to Monitor</label>
            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {meta.services.map(s => {
                const selected = form.services.includes(s);
                return (
                  <button key={s} onClick={() => toggleService(s)}
                    className={`p-2.5 rounded border text-xs font-medium text-left transition-all ${
                      selected ? `${meta.border} ${meta.bg} ${meta.color}` : "border-white/6 text-slate-600 hover:text-slate-400"
                    }`}>
                    {selected && <CheckCircle size={10} className="inline mr-1.5" />}
                    {s}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-700 mt-2">{form.services.length} services selected (leave empty to import all)</p>
          </div>
          <div className="flex justify-between pt-1">
            <button onClick={() => setStep(2)} className="btn-ghost">Back</button>
            <button onClick={handleSubmit} disabled={loading} className="btn-primary gap-2">
              {loading ? <><Loader size={13} className="animate-spin" /> Connecting…</> : "Connect Account"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ── Main Page ── */
export default function CloudIntegrationsPage() {
  const { accounts, addAccount, updateAccount, removeAccount, syncAccount } = useCloud();
  const [addOpen, setAddOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<CloudAccount | null>(null);
  const [deleteAccount, setDeleteAccount] = useState<CloudAccount | null>(null);
  const [activeProvider, setActiveProvider] = useState<CloudProvider | "all">("all");

  const filtered = activeProvider === "all"
    ? accounts
    : accounts.filter(a => a.provider === activeProvider);

  const totals = {
    accounts: accounts.length,
    connected: accounts.filter(a => a.status === "connected").length,
    compute: accounts.reduce((s, a) => s + a.resources.compute, 0),
    monthlyCost: accounts.reduce((s, a) => {
      const n = parseFloat(a.resources.cost.replace(/[$,/mo]/g, ""));
      return s + (isNaN(n) ? 0 : n);
    }, 0),
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Cloud Accounts", value: totals.accounts.toString(), sub: `${totals.connected} connected` },
          { label: "Total Compute", value: totals.compute.toString(), sub: "instances across all clouds" },
          { label: "Est. Monthly Cost", value: `$${totals.monthlyCost.toLocaleString()}`, sub: "across all providers" },
          { label: "Providers", value: "3", sub: "AWS · Azure · GCP" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Provider breakdown bar */}
      <div className="card rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold text-white">Cost Distribution by Provider</p>
          <p className="text-xs text-slate-600">${totals.monthlyCost.toLocaleString()}/mo total</p>
        </div>
        <div className="flex h-3 rounded-full overflow-hidden gap-px">
          {(["aws", "azure", "gcp"] as CloudProvider[]).map(p => {
            const cost = accounts.filter(a => a.provider === p)
              .reduce((s, a) => s + parseFloat(a.resources.cost.replace(/[$,/mo]/g, "") || "0"), 0);
            const pct = Math.round((cost / totals.monthlyCost) * 100);
            const colors = { aws: "bg-[#FF9900]", azure: "bg-[#0078D4]", gcp: "bg-[#4285F4]" };
            return pct > 0 ? <div key={p} className={`${colors[p]} transition-all`} style={{ width: `${pct}%` }} /> : null;
          })}
        </div>
        <div className="flex items-center gap-4 mt-2">
          {[
            { p: "aws" as CloudProvider, label: "AWS", color: "bg-[#FF9900]" },
            { p: "azure" as CloudProvider, label: "Azure", color: "bg-[#0078D4]" },
            { p: "gcp" as CloudProvider, label: "GCP", color: "bg-[#4285F4]" },
          ].map(({ p, label, color }) => {
            const cost = accounts.filter(a => a.provider === p)
              .reduce((s, a) => s + parseFloat(a.resources.cost.replace(/[$,/mo]/g, "") || "0"), 0);
            return (
              <div key={p} className="flex items-center gap-1.5">
                <div className={`w-2 h-2 rounded-full ${color}`} />
                <span className="text-xs text-slate-500">{label} ${cost.toLocaleString()}/mo</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter tabs + add button */}
      <div className="flex items-center gap-1 border-b border-white/5">
        {([
          { id: "all", label: "All Accounts" },
          { id: "aws", label: "AWS" },
          { id: "azure", label: "Azure" },
          { id: "gcp", label: "GCP" },
        ] as { id: CloudProvider | "all"; label: string }[]).map(tab => (
          <button key={tab.id} onClick={() => setActiveProvider(tab.id)}
            className={`px-4 py-2 text-xs font-semibold transition-colors border-b-2 -mb-px ${
              activeProvider === tab.id ? "text-gold-400 border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"
            }`}>
            {tab.label}
            <span className="ml-1.5 text-xs opacity-50">
              {tab.id === "all" ? accounts.length : accounts.filter(a => a.provider === tab.id).length}
            </span>
          </button>
        ))}
        <button onClick={() => setAddOpen(true)} className="btn-primary ml-auto mb-1">
          <Plus size={12} /> Connect Account
        </button>
      </div>

      {/* Account cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {filtered.map(acc => (
          <AccountCard
            key={acc.id}
            account={acc}
            onEdit={() => setEditAccount({ ...acc })}
            onDelete={() => setDeleteAccount(acc)}
            onSync={() => syncAccount(acc.id)}
          />
        ))}
        {filtered.length === 0 && (
          <div className="col-span-2 py-16 text-center">
            <p className="text-slate-700 text-sm">No accounts for this provider.</p>
            <button onClick={() => setAddOpen(true)} className="btn-outline mt-4 text-xs">
              <Plus size={12} /> Connect your first account
            </button>
          </div>
        )}
      </div>

      {/* Add modal */}
      <AddAccountModal open={addOpen} onClose={() => setAddOpen(false)} onAdd={addAccount} />

      {/* Edit modal */}
      <Modal open={!!editAccount} onClose={() => setEditAccount(null)} title="Edit Cloud Account">
        {editAccount && (
          <div className="flex flex-col gap-4">
            <div>
              <label className="section-label block mb-1.5">Account Name</label>
              <input value={editAccount.name}
                onChange={e => setEditAccount(a => a ? { ...a, name: e.target.value } : a)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Primary Region</label>
              <select value={editAccount.region}
                onChange={e => setEditAccount(a => a ? { ...a, region: e.target.value } : a)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {PROVIDER_REGIONS[editAccount.provider].map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Status</label>
              <select value={editAccount.status}
                onChange={e => setEditAccount(a => a ? { ...a, status: e.target.value as CloudAccount["status"] } : a)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="connected">Connected</option>
                <option value="error">Error</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-1">
              <button onClick={() => setEditAccount(null)} className="btn-ghost">Cancel</button>
              <button onClick={() => { updateAccount(editAccount.id, editAccount); setEditAccount(null); }} className="btn-primary">
                Save Changes
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteAccount} onClose={() => setDeleteAccount(null)}
        onConfirm={() => { removeAccount(deleteAccount!.id); setDeleteAccount(null); }}
        title="Disconnect Account"
        message={`Remove "${deleteAccount?.name}" (${deleteAccount?.accountId}) from Expleo Cloud? Your cloud resources won't be affected.`}
        confirmLabel="Disconnect" danger
      />
    </div>
  );
}
