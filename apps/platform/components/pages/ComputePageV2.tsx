"use client";
import { useState } from "react";
import { Server, Plus, Play, Square, RotateCw, Trash2, Edit2, Cpu } from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";

type InstanceStatus = "running" | "stopped" | "warning";

interface Instance {
  id: string;
  name: string;
  type: string;
  vcpu: number;
  ram: string;
  region: string;
  status: InstanceStatus;
  ip: string;
  uptime: string;
  os: string;
}

const INSTANCE_TYPES = [
  { id: "expleo.c1x.small", vcpu: 4, ram: "16 GB", price: "$0.08/hr" },
  { id: "expleo.c2x.medium", vcpu: 8, ram: "32 GB", price: "$0.16/hr" },
  { id: "expleo.c4x.large", vcpu: 16, ram: "64 GB", price: "$0.32/hr" },
  { id: "expleo.g2x.xlarge", vcpu: 32, ram: "128 GB", price: "$1.20/hr" },
];

const REGIONS = ["ap-south-1 (Mumbai)", "us-east-1 (Virginia)", "eu-west-1 (Ireland)", "ap-east-1 (Singapore)"];
const OS_OPTIONS = ["Ubuntu 22.04 LTS", "Debian 12", "Amazon Linux 2023", "Rocky Linux 9"];

const INIT: Instance[] = [
  { id: "i1", name: "prod-worker-01", type: "expleo.c4x.large", vcpu: 16, ram: "64 GB", region: "ap-south-1 (Mumbai)", status: "running", ip: "10.0.1.12", uptime: "14d 6h", os: "Ubuntu 22.04 LTS" },
  { id: "i2", name: "prod-worker-02", type: "expleo.c4x.large", vcpu: 16, ram: "64 GB", region: "ap-south-1 (Mumbai)", status: "running", ip: "10.0.1.13", uptime: "14d 6h", os: "Ubuntu 22.04 LTS" },
  { id: "i3", name: "prod-worker-03", type: "expleo.c4x.large", vcpu: 16, ram: "64 GB", region: "ap-south-1 (Mumbai)", status: "warning", ip: "10.0.1.14", uptime: "14d 5h", os: "Ubuntu 22.04 LTS" },
  { id: "i4", name: "prod-gpu-01", type: "expleo.g2x.xlarge", vcpu: 32, ram: "128 GB", region: "ap-south-1 (Mumbai)", status: "running", ip: "10.0.2.10", uptime: "7d 2h", os: "Ubuntu 22.04 LTS" },
  { id: "i5", name: "staging-worker-01", type: "expleo.c2x.medium", vcpu: 8, ram: "32 GB", region: "us-east-1 (Virginia)", status: "running", ip: "10.1.1.5", uptime: "3d 14h", os: "Debian 12" },
  { id: "i6", name: "staging-worker-02", type: "expleo.c2x.medium", vcpu: 8, ram: "32 GB", region: "us-east-1 (Virginia)", status: "stopped", ip: "10.1.1.6", uptime: "—", os: "Debian 12" },
  { id: "i7", name: "dev-node-01", type: "expleo.c1x.small", vcpu: 4, ram: "16 GB", region: "eu-west-1 (Ireland)", status: "running", ip: "10.2.1.3", uptime: "1d 3h", os: "Rocky Linux 9" },
];

const statusBadge = (s: InstanceStatus) => {
  if (s === "running") return <span className="badge-green">Running</span>;
  if (s === "stopped") return <span className="badge-red">Stopped</span>;
  return <span className="badge-yellow">Warning</span>;
};

const EMPTY_FORM = { name: "", type: "expleo.c2x.medium", region: REGIONS[0], os: OS_OPTIONS[0] };

export default function ComputePageV2() {
  const [instances, setInstances] = useState<Instance[]>(INIT);
  const [addOpen, setAddOpen] = useState(false);
  const [editInst, setEditInst] = useState<Instance | null>(null);
  const [deleteInst, setDeleteInst] = useState<Instance | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [filter, setFilter] = useState("");

  const handleAdd = () => {
    if (!form.name) return;
    const t = INSTANCE_TYPES.find(x => x.id === form.type) ?? INSTANCE_TYPES[1];
    const newInst: Instance = {
      id: `i${Date.now()}`, name: form.name, type: form.type,
      vcpu: t.vcpu, ram: t.ram, region: form.region,
      status: "running", ip: `10.${Math.floor(Math.random()*255)}.1.${Math.floor(Math.random()*255)}`,
      uptime: "0m", os: form.os,
    };
    setInstances(prev => [newInst, ...prev]);
    setForm(EMPTY_FORM);
    setAddOpen(false);
  };

  const handleEdit = () => {
    if (!editInst) return;
    setInstances(prev => prev.map(i => i.id === editInst.id ? editInst : i));
    setEditInst(null);
  };

  const toggleStatus = (id: string) => {
    setInstances(prev => prev.map(i => i.id === id
      ? { ...i, status: i.status === "running" ? "stopped" : "running" }
      : i));
  };

  const filtered = instances.filter(i =>
    filter === "" || i.name.includes(filter) || i.type.includes(filter) || i.region.includes(filter)
  );

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Instances", value: instances.length.toString() },
          { label: "Running", value: instances.filter(i => i.status === "running").length.toString() },
          { label: "vCPUs Active", value: instances.filter(i => i.status === "running").reduce((s, i) => s + i.vcpu, 0).toString() },
          { label: "Stopped", value: instances.filter(i => i.status === "stopped").length.toString() },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center gap-3">
          <p className="text-sm font-semibold text-white flex-1">Compute Instances</p>
          <input value={filter} onChange={e => setFilter(e.target.value)}
            placeholder="Filter…" className="text-xs bg-navy-950 border border-white/6 text-slate-300 placeholder-slate-700 rounded px-3 py-1.5 outline-none w-40" />
          <button onClick={() => { setForm(EMPTY_FORM); setAddOpen(true); }} className="btn-primary">
            <Plus size={12} /> Launch Instance
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Name", "Type", "vCPU / RAM", "Region", "IP", "OS", "Status", "Actions"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(inst => (
                <tr key={inst.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 text-xs font-mono text-blue-400">{inst.name}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{inst.type}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{inst.vcpu} / {inst.ram}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{inst.region.split(" ")[0]}</td>
                  <td className="px-5 py-3 text-xs font-mono text-slate-500">{inst.ip}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{inst.os}</td>
                  <td className="px-5 py-3">{statusBadge(inst.status)}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => toggleStatus(inst.id)} title={inst.status === "running" ? "Stop" : "Start"}
                        className={`p-1.5 transition-colors ${inst.status === "running" ? "text-slate-600 hover:text-yellow-400" : "text-slate-600 hover:text-green-400"}`}>
                        {inst.status === "running" ? <Square size={12} /> : <Play size={12} />}
                      </button>
                      <button onClick={() => setInstances(prev => prev.map(i => i.id === inst.id ? { ...i, uptime: "0m", status: "running" } : i))}
                        className="p-1.5 text-slate-600 hover:text-blue-400 transition-colors" title="Restart"><RotateCw size={12} /></button>
                      <button onClick={() => setEditInst({ ...inst })} className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors" title="Edit"><Edit2 size={12} /></button>
                      <button onClick={() => setDeleteInst(inst)} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Terminate"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Launch modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Launch New Instance" width="max-w-xl">
        <div className="flex flex-col gap-5">
          <div>
            <label className="section-label block mb-1.5">Instance Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. prod-api-04"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-2">Instance Type</label>
            <div className="grid grid-cols-2 gap-2">
              {INSTANCE_TYPES.map(t => (
                <button key={t.id} onClick={() => setForm(f => ({ ...f, type: t.id }))}
                  className={`p-3 rounded border text-left transition-all ${form.type === t.id ? "border-gold-500/50 bg-gold-500/5" : "border-white/6 bg-navy-950 hover:border-white/12"}`}>
                  <p className="text-xs font-bold text-white mb-1">{t.id}</p>
                  <p className="text-xs text-slate-600">{t.vcpu} vCPU · {t.ram}</p>
                  <p className="text-xs text-gold-400 font-semibold mt-1">{t.price}</p>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">Region</label>
              <select value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {REGIONS.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Operating System</label>
              <select value={form.os} onChange={e => setForm(f => ({ ...f, os: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {OS_OPTIONS.map(o => <option key={o}>{o}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-1">
            <button onClick={() => setAddOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAdd} className="btn-primary"><Play size={12} /> Launch</button>
          </div>
        </div>
      </Modal>

      {/* Edit modal */}
      <Modal open={!!editInst} onClose={() => setEditInst(null)} title="Edit Instance">
        {editInst && (
          <div className="flex flex-col gap-4">
            <div>
              <label className="section-label block mb-1.5">Instance Name</label>
              <input value={editInst.name} onChange={e => setEditInst(i => i ? { ...i, name: e.target.value } : i)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Status</label>
              <select value={editInst.status} onChange={e => setEditInst(i => i ? { ...i, status: e.target.value as InstanceStatus } : i)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="running">Running</option>
                <option value="stopped">Stopped</option>
                <option value="warning">Warning</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button onClick={() => setEditInst(null)} className="btn-ghost">Cancel</button>
              <button onClick={handleEdit} className="btn-primary">Save Changes</button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteInst} onClose={() => setDeleteInst(null)}
        onConfirm={() => { setInstances(prev => prev.filter(i => i.id !== deleteInst?.id)); setDeleteInst(null); }}
        title="Terminate Instance"
        message={`Permanently terminate "${deleteInst?.name}"? All data on this instance will be lost.`}
        confirmLabel="Terminate" danger
      />
    </div>
  );
}
