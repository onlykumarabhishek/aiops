"use client";
import { useState } from "react";
import { HardDrive, Plus, Upload, Trash2, Lock, Eye, FolderOpen } from "lucide-react";

const buckets = [
  { name: "prod-assets", type: "Object", size: "1.8 TB", objects: "142,819", region: "ap-south-1", access: "private", versioning: true },
  { name: "prod-backups", type: "Object", size: "980 GB", objects: "8,204", region: "ap-south-1", access: "private", versioning: true },
  { name: "staging-assets", type: "Object", size: "320 GB", objects: "28,411", region: "us-east-1", access: "private", versioning: false },
  { name: "public-cdn", type: "Object", size: "210 GB", objects: "64,200", region: "ap-south-1", access: "public-read", versioning: false },
  { name: "ml-datasets", type: "Object", size: "780 GB", objects: "3,120", region: "ap-south-1", access: "private", versioning: true },
];

const volumes = [
  { name: "prod-db-vol-01", type: "Block (NVMe)", size: "500 GB", attached: "prod-worker-01", iops: "12,000", status: "attached" },
  { name: "prod-db-vol-02", type: "Block (NVMe)", size: "500 GB", attached: "prod-worker-02", iops: "12,000", status: "attached" },
  { name: "gpu-scratch-01", type: "Block (NVMe)", size: "1 TB", attached: "prod-gpu-01", iops: "50,000", status: "attached" },
  { name: "staging-vol-01", type: "Block (SSD)", size: "250 GB", attached: "—", iops: "3,000", status: "available" },
];

export default function StoragePage() {
  const [tab, setTab] = useState<"object" | "block">("object");

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Storage", value: "4.2 TB", sub: "of 10 TB provisioned" },
          { label: "Object Buckets", value: "5", sub: "238,754 objects" },
          { label: "Block Volumes", value: "4", sub: "3 attached" },
          { label: "Egress (30d)", value: "1.8 TB", sub: "↓ 12% vs last month" },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
            <p className="text-xs text-slate-700 mt-0.5">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Usage bar */}
      <div className="card rounded-lg p-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-white">Storage Utilisation</p>
          <p className="text-xs text-slate-500">4.2 TB / 10 TB</p>
        </div>
        <div className="h-2 bg-navy-900 rounded-full overflow-hidden">
          <div className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-400" style={{ width: "42%" }} />
        </div>
        <p className="text-xs text-slate-700 mt-1.5">42% used — upgrade available up to 100 TB</p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/5">
        {(["object", "block"] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-xs font-semibold capitalize transition-colors border-b-2 -mb-px ${
              tab === t ? "text-gold-400 border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"
            }`}
          >
            {t === "object" ? "Object Storage (Buckets)" : "Block Storage (Volumes)"}
          </button>
        ))}
        <button className="btn-primary ml-auto mb-1 text-xs py-1.5 px-3">
          <Plus size={12} /> {tab === "object" ? "New Bucket" : "New Volume"}
        </button>
      </div>

      {/* Object storage */}
      {tab === "object" && (
        <div className="card rounded-lg overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Bucket Name", "Size", "Objects", "Region", "Access", "Versioning", "Actions"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {buckets.map(b => (
                <tr key={b.name} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 flex items-center gap-2">
                    <FolderOpen size={13} className="text-gold-500/70 shrink-0" />
                    <span className="text-xs font-mono text-blue-400">{b.name}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400">{b.size}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{b.objects}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{b.region}</td>
                  <td className="px-5 py-3">
                    <span className={b.access === "private" ? "badge-green" : "badge-yellow"}>{b.access}</span>
                  </td>
                  <td className="px-5 py-3">
                    <span className={b.versioning ? "badge-blue" : "text-xs text-slate-700"}>
                      {b.versioning ? "On" : "Off"}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <button className="p-1.5 text-slate-600 hover:text-blue-400 transition-colors" title="View"><Eye size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors" title="Upload"><Upload size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-yellow-400 transition-colors" title="Permissions"><Lock size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Delete"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Block storage */}
      {tab === "block" && (
        <div className="card rounded-lg overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Volume Name", "Type", "Size", "Attached To", "IOPS", "Status", "Actions"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {volumes.map(v => (
                <tr key={v.name} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 flex items-center gap-2">
                    <HardDrive size={13} className="text-blue-400/70 shrink-0" />
                    <span className="text-xs font-mono text-blue-400">{v.name}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400">{v.type}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{v.size}</td>
                  <td className="px-5 py-3 text-xs font-mono text-slate-500">{v.attached}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{v.iops}</td>
                  <td className="px-5 py-3">
                    <span className={v.status === "attached" ? "badge-green" : "badge-blue"}>{v.status}</span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <button className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Detach/Delete"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
