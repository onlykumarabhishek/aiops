"use client";
import { useState } from "react";
import { HardDrive, Plus, Upload, Trash2, Lock, Eye, FolderOpen, Edit2 } from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";

interface Bucket {
  id: string;
  name: string;
  size: string;
  objects: string;
  region: string;
  access: "private" | "public-read";
  versioning: boolean;
}

interface Volume {
  id: string;
  name: string;
  type: string;
  size: string;
  attached: string;
  iops: string;
  status: "attached" | "available";
}

const REGIONS = ["ap-south-1 (Mumbai)", "us-east-1 (Virginia)", "eu-west-1 (Ireland)", "ap-east-1 (Singapore)"];

const INIT_BUCKETS: Bucket[] = [
  { id: "b1", name: "prod-assets", size: "1.8 TB", objects: "142,819", region: "ap-south-1 (Mumbai)", access: "private", versioning: true },
  { id: "b2", name: "prod-backups", size: "980 GB", objects: "8,204", region: "ap-south-1 (Mumbai)", access: "private", versioning: true },
  { id: "b3", name: "staging-assets", size: "320 GB", objects: "28,411", region: "us-east-1 (Virginia)", access: "private", versioning: false },
  { id: "b4", name: "public-cdn", size: "210 GB", objects: "64,200", region: "ap-south-1 (Mumbai)", access: "public-read", versioning: false },
  { id: "b5", name: "ml-datasets", size: "780 GB", objects: "3,120", region: "ap-south-1 (Mumbai)", access: "private", versioning: true },
];

const INIT_VOLUMES: Volume[] = [
  { id: "v1", name: "prod-db-vol-01", type: "Block (NVMe)", size: "500 GB", attached: "prod-worker-01", iops: "12,000", status: "attached" },
  { id: "v2", name: "prod-db-vol-02", type: "Block (NVMe)", size: "500 GB", attached: "prod-worker-02", iops: "12,000", status: "attached" },
  { id: "v3", name: "gpu-scratch-01", type: "Block (NVMe)", size: "1 TB", attached: "prod-gpu-01", iops: "50,000", status: "attached" },
  { id: "v4", name: "staging-vol-01", type: "Block (SSD)", size: "250 GB", attached: "—", iops: "3,000", status: "available" },
];

const VOLUME_TYPES = ["Block (NVMe)", "Block (SSD)", "Block (HDD)"];
const VOLUME_SIZES = ["100 GB", "250 GB", "500 GB", "1 TB", "2 TB", "5 TB"];

export default function StoragePageV2() {
  const [tab, setTab] = useState<"object" | "block">("object");

  // Buckets state
  const [buckets, setBuckets] = useState<Bucket[]>(INIT_BUCKETS);
  const [addBucketOpen, setAddBucketOpen] = useState(false);
  const [editBucket, setEditBucket] = useState<Bucket | null>(null);
  const [deleteBucket, setDeleteBucket] = useState<Bucket | null>(null);
  const [bucketForm, setBucketForm] = useState({ name: "", region: REGIONS[0], access: "private" as "private" | "public-read", versioning: false });

  // Volumes state
  const [volumes, setVolumes] = useState<Volume[]>(INIT_VOLUMES);
  const [addVolumeOpen, setAddVolumeOpen] = useState(false);
  const [editVolume, setEditVolume] = useState<Volume | null>(null);
  const [deleteVolume, setDeleteVolume] = useState<Volume | null>(null);
  const [volumeForm, setVolumeForm] = useState({ name: "", type: VOLUME_TYPES[0], size: "500 GB", attached: "" });

  const handleAddBucket = () => {
    if (!bucketForm.name) return;
    setBuckets(prev => [{
      id: `b${Date.now()}`, ...bucketForm, size: "0 B", objects: "0"
    }, ...prev]);
    setBucketForm({ name: "", region: REGIONS[0], access: "private", versioning: false });
    setAddBucketOpen(false);
  };

  const handleEditBucket = () => {
    if (!editBucket) return;
    setBuckets(prev => prev.map(b => b.id === editBucket.id ? editBucket : b));
    setEditBucket(null);
  };

  const handleAddVolume = () => {
    if (!volumeForm.name) return;
    setVolumes(prev => [{
      id: `v${Date.now()}`, ...volumeForm,
      status: "available", iops: volumeForm.type.includes("NVMe") ? "12,000" : "3,000",
      attached: volumeForm.attached || "—",
    }, ...prev]);
    setVolumeForm({ name: "", type: VOLUME_TYPES[0], size: "500 GB", attached: "" });
    setAddVolumeOpen(false);
  };

  const handleEditVolume = () => {
    if (!editVolume) return;
    setVolumes(prev => prev.map(v => v.id === editVolume.id ? editVolume : v));
    setEditVolume(null);
  };

  // Compute total used for progress bar (rough)
  const totalGB = buckets.reduce((sum, b) => {
    const n = parseFloat(b.size);
    return sum + (b.size.includes("TB") ? n * 1024 : n);
  }, 0);
  const pct = Math.min(Math.round((totalGB / 10240) * 100), 100);

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Storage", value: "4.2 TB", sub: "of 10 TB provisioned" },
          { label: "Object Buckets", value: buckets.length.toString(), sub: `${buckets.reduce((s, b) => s + parseInt(b.objects.replace(/,/g, "") || "0"), 0).toLocaleString()} objects` },
          { label: "Block Volumes", value: volumes.length.toString(), sub: `${volumes.filter(v => v.status === "attached").length} attached` },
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
          <div className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-400 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-xs text-slate-700 mt-1.5">{pct}% used — upgrade available up to 100 TB</p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/5">
        {(["object", "block"] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-xs font-semibold capitalize transition-colors border-b-2 -mb-px ${
              tab === t ? "text-gold-400 border-gold-500" : "text-slate-600 border-transparent hover:text-slate-400"
            }`}>
            {t === "object" ? "Object Storage (Buckets)" : "Block Storage (Volumes)"}
          </button>
        ))}
        <button onClick={() => tab === "object" ? setAddBucketOpen(true) : setAddVolumeOpen(true)}
          className="btn-primary ml-auto mb-1 text-xs py-1.5 px-3">
          <Plus size={12} /> {tab === "object" ? "New Bucket" : "New Volume"}
        </button>
      </div>

      {/* Object buckets */}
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
                <tr key={b.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 flex items-center gap-2">
                    <FolderOpen size={13} className="text-gold-500/70 shrink-0" />
                    <span className="text-xs font-mono text-blue-400">{b.name}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-400">{b.size}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">{b.objects}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{b.region.split(" ")[0]}</td>
                  <td className="px-5 py-3">
                    <span className={b.access === "private" ? "badge-green" : "badge-yellow"}>{b.access}</span>
                  </td>
                  <td className="px-5 py-3">
                    <span className={b.versioning ? "badge-blue" : "text-xs text-slate-700"}>{b.versioning ? "On" : "Off"}</span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <button className="p-1.5 text-slate-600 hover:text-blue-400 transition-colors" title="View"><Eye size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors" title="Upload"><Upload size={12} /></button>
                      <button onClick={() => setEditBucket({ ...b })} className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors" title="Edit"><Edit2 size={12} /></button>
                      <button className="p-1.5 text-slate-600 hover:text-yellow-400 transition-colors" title="Permissions"><Lock size={12} /></button>
                      <button onClick={() => setDeleteBucket(b)} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Delete"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Block volumes */}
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
                <tr key={v.id} className="border-b border-white/4 table-row">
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
                      <button onClick={() => setEditVolume({ ...v })} className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors" title="Edit"><Edit2 size={12} /></button>
                      <button onClick={() => setDeleteVolume(v)} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors" title="Delete"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Bucket modals ── */}
      <Modal open={addBucketOpen} onClose={() => setAddBucketOpen(false)} title="Create Bucket">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Bucket Name</label>
            <input value={bucketForm.name} onChange={e => setBucketForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. my-bucket-01"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Region</label>
            <select value={bucketForm.region} onChange={e => setBucketForm(f => ({ ...f, region: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              {REGIONS.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <label className="section-label block mb-1.5">Access Control</label>
            <select value={bucketForm.access} onChange={e => setBucketForm(f => ({ ...f, access: e.target.value as "private" | "public-read" }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
              <option value="private">Private</option>
              <option value="public-read">Public Read</option>
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={bucketForm.versioning} onChange={e => setBucketForm(f => ({ ...f, versioning: e.target.checked }))} className="accent-gold-500" />
            <span className="text-xs text-slate-400">Enable Versioning</span>
          </label>
          <div className="flex items-center justify-end gap-3 pt-1">
            <button onClick={() => setAddBucketOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAddBucket} className="btn-primary">Create Bucket</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!editBucket} onClose={() => setEditBucket(null)} title="Edit Bucket">
        {editBucket && (
          <div className="flex flex-col gap-4">
            <div>
              <label className="section-label block mb-1.5">Bucket Name</label>
              <input value={editBucket.name} onChange={e => setEditBucket(b => b ? { ...b, name: e.target.value } : b)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Access Control</label>
              <select value={editBucket.access} onChange={e => setEditBucket(b => b ? { ...b, access: e.target.value as "private" | "public-read" } : b)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="private">Private</option>
                <option value="public-read">Public Read</option>
              </select>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={editBucket.versioning} onChange={e => setEditBucket(b => b ? { ...b, versioning: e.target.checked } : b)} className="accent-gold-500" />
              <span className="text-xs text-slate-400">Enable Versioning</span>
            </label>
            <div className="flex items-center justify-end gap-3 pt-1">
              <button onClick={() => setEditBucket(null)} className="btn-ghost">Cancel</button>
              <button onClick={handleEditBucket} className="btn-primary">Save Changes</button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!deleteBucket} onClose={() => setDeleteBucket(null)}
        onConfirm={() => { setBuckets(prev => prev.filter(b => b.id !== deleteBucket?.id)); setDeleteBucket(null); }}
        title="Delete Bucket"
        message={`Permanently delete bucket "${deleteBucket?.name}" and all ${deleteBucket?.objects} objects? This cannot be undone.`}
        confirmLabel="Delete Bucket" danger />

      {/* ── Volume modals ── */}
      <Modal open={addVolumeOpen} onClose={() => setAddVolumeOpen(false)} title="Create Volume">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Volume Name</label>
            <input value={volumeForm.name} onChange={e => setVolumeForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. prod-vol-05"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="section-label block mb-1.5">Volume Type</label>
              <select value={volumeForm.type} onChange={e => setVolumeForm(f => ({ ...f, type: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {VOLUME_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Size</label>
              <select value={volumeForm.size} onChange={e => setVolumeForm(f => ({ ...f, size: e.target.value }))}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {VOLUME_SIZES.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="section-label block mb-1.5">Attach to Instance (optional)</label>
            <input value={volumeForm.attached} onChange={e => setVolumeForm(f => ({ ...f, attached: e.target.value }))}
              placeholder="e.g. prod-worker-01"
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div className="flex items-center justify-end gap-3 pt-1">
            <button onClick={() => setAddVolumeOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAddVolume} className="btn-primary">Create Volume</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!editVolume} onClose={() => setEditVolume(null)} title="Edit Volume">
        {editVolume && (
          <div className="flex flex-col gap-4">
            <div>
              <label className="section-label block mb-1.5">Volume Name</label>
              <input value={editVolume.name} onChange={e => setEditVolume(v => v ? { ...v, name: e.target.value } : v)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Attached To</label>
              <input value={editVolume.attached} onChange={e => setEditVolume(v => v ? { ...v, attached: e.target.value } : v)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Status</label>
              <select value={editVolume.status} onChange={e => setEditVolume(v => v ? { ...v, status: e.target.value as "attached" | "available" } : v)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="attached">Attached</option>
                <option value="available">Available</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-3 pt-1">
              <button onClick={() => setEditVolume(null)} className="btn-ghost">Cancel</button>
              <button onClick={handleEditVolume} className="btn-primary">Save Changes</button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!deleteVolume} onClose={() => setDeleteVolume(null)}
        onConfirm={() => { setVolumes(prev => prev.filter(v => v.id !== deleteVolume?.id)); setDeleteVolume(null); }}
        title="Delete Volume"
        message={`Permanently delete volume "${deleteVolume?.name}"? All data will be lost.`}
        confirmLabel="Delete Volume" danger />
    </div>
  );
}
