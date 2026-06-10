"use client";
import { useState, useEffect, useCallback } from "react";
import { Package, RefreshCw, Search, Filter, Download, Server, HardDrive, Database, Cloud, Box, Zap, Network } from "lucide-react";

interface InventoryItem {
  id:           string;
  name:         string;
  type:         string;
  provider:     string;
  accountName:  string;
  accountId:    string;
  region:       string;
  status:       string;
  tags:         Record<string, string>;
  metadata:     Record<string, unknown>;
  discoveredAt: string;
}

interface Summary {
  total:      number;
  byProvider: Record<string, number>;
  byType:     Record<string, number>;
  byStatus:   Record<string, number>;
}

const PROVIDER_COLOR: Record<string, string> = {
  aws:   "text-orange-400",
  azure: "text-blue-400",
  gcp:   "text-green-400",
};

const STATUS_COLOR: Record<string, string> = {
  running:     "badge-green",
  active:      "badge-green",
  available:   "badge-green",
  stopped:     "badge-yellow",
  terminated:  "badge-red",
  unknown:     "badge-gray",
  "in-use":    "badge-blue",
};

const TYPE_ICON: Record<string, typeof Server> = {
  "EC2 Instance":    Server,
  "EBS Volume":      HardDrive,
  "S3 Bucket":       Box,
  "RDS Instance":    Database,
  "Lambda Function": Zap,
  "VPC":             Network,
  "Elastic IP":      Network,
  "Compute Instance":Server,
  "Azure VM":        Server,
};

function badgeForStatus(status: string) {
  const cls = STATUS_COLOR[status.toLowerCase()] ?? "badge-gray";
  return <span className={cls}>{status}</span>;
}

export default function InventoryPage() {
  const [items,    setItems]    = useState<InventoryItem[]>([]);
  const [summary,  setSummary]  = useState<Summary | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState("");
  const [provider, setProvider] = useState("all");
  const [type,     setType]     = useState("all");

  const load = useCallback((refresh = false) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (refresh) params.set("refresh", "true");
    if (provider !== "all") params.set("provider", provider);
    if (type !== "all")     params.set("type", type);
    fetch(`/api/inventory?${params}`)
      .then(r => r.json())
      .then(d => { if (d.ok) { setItems(d.items ?? []); setSummary(d.summary ?? null); } })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [provider, type]);

  useEffect(() => { load(); }, [load]);

  const allTypes     = Array.from(new Set(items.map(i => i.type))).sort();
  const allProviders = Array.from(new Set(items.map(i => i.provider))).sort();

  const filtered = items.filter(i => {
    if (search && !i.name.toLowerCase().includes(search.toLowerCase()) && !i.id.toLowerCase().includes(search.toLowerCase()) && !i.type.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  function exportCSV() {
    const headers = ["id", "name", "type", "provider", "accountName", "region", "status", "discoveredAt"];
    const rows = filtered.map(i => headers.map(h => {
      const v = i[h as keyof InventoryItem];
      const s = typeof v === "string" ? v : JSON.stringify(v);
      return s.includes(",") ? `"${s}"` : s;
    }).join(","));
    const csv  = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Package size={18} className="text-gold-500" /> Asset Inventory
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Unified multi-cloud resource catalogue</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportCSV} className="btn-outline text-xs py-1.5 px-3 flex items-center gap-1.5">
            <Download size={12} /> Export CSV
          </button>
          <button onClick={() => load(true)} disabled={loading} className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5">
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {/* Summary cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="stat-card">
            <p className="text-xs text-slate-600 mb-1">Total Assets</p>
            <p className="text-2xl font-black text-white">{summary.total}</p>
          </div>
          {Object.entries(summary.byProvider).map(([prov, count]) => (
            <div key={prov} className="stat-card">
              <p className="text-xs text-slate-600 mb-1">{prov.toUpperCase()}</p>
              <p className={`text-2xl font-black ${PROVIDER_COLOR[prov] ?? "text-white"}`}>{count}</p>
            </div>
          ))}
        </div>
      )}

      {/* Type breakdown */}
      {summary && Object.keys(summary.byType).length > 0 && (
        <div className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5">
            <p className="text-sm font-semibold text-white">By Resource Type</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-px bg-white/4">
            {Object.entries(summary.byType).sort((a, b) => b[1] - a[1]).map(([t, count]) => {
              const Icon = TYPE_ICON[t] ?? Cloud;
              return (
                <button
                  key={t}
                  onClick={() => setType(type === t ? "all" : t)}
                  className={`bg-navy-950 p-4 flex flex-col items-center gap-2 hover:bg-white/2 transition-colors ${type === t ? "ring-1 ring-gold-500/40" : ""}`}
                >
                  <Icon size={16} className="text-slate-500" />
                  <p className="text-lg font-black text-white">{count}</p>
                  <p className="text-xs text-slate-600 text-center leading-tight">{t}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2 flex-1 min-w-48 card rounded px-3 py-2">
          <Search size={13} className="text-slate-600 shrink-0" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, ID or type…"
            className="bg-transparent text-xs text-white placeholder-slate-600 outline-none flex-1"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={13} className="text-slate-600" />
          <select
            value={provider}
            onChange={e => setProvider(e.target.value)}
            className="bg-navy-900 border border-white/8 text-xs text-white rounded px-2 py-1.5 outline-none"
          >
            <option value="all">All Providers</option>
            {allProviders.map(p => <option key={p} value={p}>{p.toUpperCase()}</option>)}
          </select>
          <select
            value={type}
            onChange={e => setType(e.target.value)}
            className="bg-navy-900 border border-white/8 text-xs text-white rounded px-2 py-1.5 outline-none"
          >
            <option value="all">All Types</option>
            {allTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <p className="text-xs text-slate-600 ml-auto">{filtered.length} of {items.length} assets</p>
      </div>

      {/* Table */}
      <div className="card rounded-lg overflow-hidden">
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6 flex items-center gap-2">
            <RefreshCw size={12} className="animate-spin" /> Loading inventory…
          </p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">No assets found. Connect a cloud account and click Refresh to discover resources.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/5">
                  {["Name / ID", "Type", "Provider", "Account", "Region", "Status", "Tags"].map(h => (
                    <th key={h} className="text-left text-xs text-slate-600 font-semibold px-4 py-3 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 200).map(item => {
                  const Icon = TYPE_ICON[item.type] ?? Cloud;
                  const tagCount = Object.keys(item.tags).length;
                  return (
                    <tr key={item.id} className="border-b border-white/4 hover:bg-white/2 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Icon size={13} className="text-slate-500 shrink-0" />
                          <div>
                            <p className="text-xs font-semibold text-white truncate max-w-36">{item.name}</p>
                            <p className="text-xs text-slate-600 font-mono truncate max-w-36">{item.id !== item.name ? item.id : ""}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">{item.type}</td>
                      <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${PROVIDER_COLOR[item.provider] ?? "text-slate-400"}`}>
                        {item.provider.toUpperCase()}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400 truncate max-w-28">{item.accountName}</td>
                      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">{item.region || "global"}</td>
                      <td className="px-4 py-3">{badgeForStatus(item.status)}</td>
                      <td className="px-4 py-3">
                        {tagCount > 0 ? (
                          <span className="text-xs text-slate-500">{tagCount} tag{tagCount !== 1 ? "s" : ""}</span>
                        ) : (
                          <span className="text-xs text-slate-700">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length > 200 && (
              <p className="text-xs text-slate-600 px-4 py-3">Showing first 200 of {filtered.length} assets.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
