"use client";
import { useState } from "react";
import { Server, Plus, Play, Square, RotateCw, Trash2, Cpu, MemoryStick } from "lucide-react";

const instances = [
  { id: "prod-worker-01", type: "expleo.c4x.large", vcpu: 16, ram: "64 GB", region: "ap-south-1", status: "running", ip: "10.0.1.12", uptime: "14d 6h" },
  { id: "prod-worker-02", type: "expleo.c4x.large", vcpu: 16, ram: "64 GB", region: "ap-south-1", status: "running", ip: "10.0.1.13", uptime: "14d 6h" },
  { id: "prod-worker-03", type: "expleo.c4x.large", vcpu: 16, ram: "64 GB", region: "ap-south-1", status: "warning", ip: "10.0.1.14", uptime: "14d 5h" },
  { id: "prod-gpu-01", type: "expleo.g2x.xlarge", vcpu: 32, ram: "128 GB", region: "ap-south-1", status: "running", ip: "10.0.2.10", uptime: "7d 2h" },
  { id: "staging-worker-01", type: "expleo.c2x.medium", vcpu: 8, ram: "32 GB", region: "us-east-1", status: "running", ip: "10.1.1.5", uptime: "3d 14h" },
  { id: "staging-worker-02", type: "expleo.c2x.medium", vcpu: 8, ram: "32 GB", region: "us-east-1", status: "stopped", ip: "10.1.1.6", uptime: "—" },
  { id: "dev-node-01", type: "expleo.c1x.small", vcpu: 4, ram: "16 GB", region: "eu-west-1", status: "running", ip: "10.2.1.3", uptime: "1d 3h" },
];

const instanceTypes = [
  { id: "expleo.c1x.small", vcpu: 4, ram: "16 GB", storage: "100 GB NVMe", price: "$0.08/hr" },
  { id: "expleo.c2x.medium", vcpu: 8, ram: "32 GB", storage: "250 GB NVMe", price: "$0.16/hr" },
  { id: "expleo.c4x.large", vcpu: 16, ram: "64 GB", storage: "500 GB NVMe", price: "$0.32/hr" },
  { id: "expleo.g2x.xlarge", vcpu: 32, ram: "128 GB", storage: "1 TB NVMe + GPU", price: "$1.20/hr" },
];

const statusBadge = (s: string) => {
  if (s === "running") return <span className="badge-green">Running</span>;
  if (s === "stopped") return <span className="badge-red">Stopped</span>;
  return <span className="badge-yellow">Warning</span>;
};

export default function ComputePage() {
  const [showLaunch, setShowLaunch] = useState(false);
  const [selectedType, setSelectedType] = useState("expleo.c2x.medium");

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          {[
            { label: "Total Instances", value: "7" },
            { label: "Running", value: "5" },
            { label: "vCPUs Active", value: "88" },
            { label: "Memory Active", value: "288 GB" },
          ].map(s => (
            <div key={s.label} className="stat-card flex flex-col gap-1 min-w-[110px]">
              <span className="text-xs text-slate-600">{s.label}</span>
              <span className="text-xl font-black text-white">{s.value}</span>
            </div>
          ))}
        </div>
        <button onClick={() => setShowLaunch(!showLaunch)} className="btn-primary">
          <Plus size={13} /> Launch Instance
        </button>
      </div>

      {/* Launch panel */}
      {showLaunch && (
        <div className="card rounded-lg p-5">
          <p className="text-sm font-semibold text-white mb-4">Launch New Instance</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {instanceTypes.map(t => (
              <button
                key={t.id}
                onClick={() => setSelectedType(t.id)}
                className={`p-4 rounded border text-left transition-all ${
                  selectedType === t.id
                    ? "border-gold-500/50 bg-gold-500/5"
                    : "border-white/6 bg-navy-900 hover:border-white/12"
                }`}
              >
                <p className="text-xs font-bold text-white mb-2">{t.id}</p>
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-slate-500"><Cpu size={10} className="inline mr-1" />{t.vcpu} vCPU</span>
                  <span className="text-xs text-slate-500"><MemoryStick size={10} className="inline mr-1" />{t.ram}</span>
                  <span className="text-xs text-gold-400 font-semibold mt-1">{t.price}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <select className="text-xs bg-navy-900 border border-white/8 text-slate-300 rounded px-3 py-2 outline-none">
              <option>ap-south-1 (Mumbai)</option>
              <option>us-east-1 (Virginia)</option>
              <option>eu-west-1 (Ireland)</option>
            </select>
            <select className="text-xs bg-navy-900 border border-white/8 text-slate-300 rounded px-3 py-2 outline-none">
              <option>Ubuntu 22.04 LTS</option>
              <option>Debian 12</option>
              <option>Amazon Linux 2023</option>
            </select>
            <button className="btn-primary ml-auto">
              <Play size={12} /> Launch
            </button>
            <button className="btn-ghost" onClick={() => setShowLaunch(false)}>Cancel</button>
          </div>
        </div>
      )}

      {/* Instances table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">Compute Instances</p>
          <div className="flex items-center gap-2">
            <input placeholder="Filter instances…" className="text-xs bg-navy-900 border border-white/6 text-slate-400 placeholder-slate-700 rounded px-3 py-1.5 outline-none w-40" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Instance ID", "Type", "vCPU / RAM", "Region", "IP", "Uptime", "Status", "Actions"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {instances.map(inst => (
                <tr key={inst.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 text-xs font-mono text-blue-400">{inst.id}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{inst.type}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{inst.vcpu} / {inst.ram}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{inst.region}</td>
                  <td className="px-5 py-3 text-xs font-mono text-slate-500">{inst.ip}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{inst.uptime}</td>
                  <td className="px-5 py-3">{statusBadge(inst.status)}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <button className="p-1.5 text-slate-600 hover:text-green-400 transition-colors" title="Start"><Play size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-yellow-400 transition-colors" title="Stop"><Square size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-blue-400 transition-colors" title="Restart"><RotateCw size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Terminate"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
