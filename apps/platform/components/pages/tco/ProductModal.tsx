"use client";
import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import type { TcoProduct } from "@/lib/tco";

const TIERS = ["Tier-1", "Tier-2", "Tier-3"];
const HOSTS = ["AWS", "Azure", "GCP", "Hybrid", "SaaS", "On-Premise"];
const STAGES = ["Production", "Pilot", "Sunset"];

type Draft = Omit<TcoProduct, "id">;

const EMPTY: Draft = {
  name: "", bu: "", owner: "", tier: "Tier-2", host: "AWS", stage: "Production",
  users: 0, txn: 0, cloud: 0, lic: 0, sup: 0, ppl: 0, onp: 0, hid: 0,
};

export default function ProductModal({ product, onClose, onSave, saving }: {
  product: TcoProduct | null;
  onClose: () => void;
  onSave: (draft: Draft, id?: string) => void;
  saving: boolean;
}) {
  const [d, setD] = useState<Draft>(product ? { ...product } : { ...EMPTY });

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((prev) => ({ ...prev, [k]: v }));
  const num = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) =>
    set(k, (parseFloat(e.target.value) || 0) as Draft[typeof k]);

  const pillars: [keyof Draft, string][] = [
    ["cloud", "Cloud"], ["lic", "License"], ["sup", "Support"],
    ["ppl", "People"], ["onp", "On-Prem"], ["hid", "Hidden"],
  ];
  const total = pillars.reduce((s, [k]) => s + (d[k] as number), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-navy-900 border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8 sticky top-0 bg-navy-900 z-10">
          <h3 className="text-sm font-semibold text-white" style={{ fontFamily: "Montserrat, sans-serif" }}>
            {product ? "Edit product" : "Add product"}
          </h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200"><X size={16} /></button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className={inp} value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Customer Portal" /></Field>
            <Field label="Business unit"><input className={inp} value={d.bu} onChange={(e) => set("bu", e.target.value)} placeholder="e.g. Retail" /></Field>
            <Field label="Owner"><input className={inp} value={d.owner} onChange={(e) => set("owner", e.target.value)} placeholder="e.g. Jane Doe" /></Field>
            <Field label="Tier"><select className={inp} value={d.tier} onChange={(e) => set("tier", e.target.value)}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Hosting"><select className={inp} value={d.host} onChange={(e) => set("host", e.target.value)}>{HOSTS.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Stage"><select className={inp} value={d.stage} onChange={(e) => set("stage", e.target.value)}>{STAGES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Users / yr"><input type="number" className={inp} value={d.users} onChange={num("users")} /></Field>
            <Field label="Transactions / yr"><input type="number" className={inp} value={d.txn} onChange={num("txn")} /></Field>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-2">Annual cost pillars</p>
            <div className="grid grid-cols-3 gap-3">
              {pillars.map(([k, label]) => (
                <Field key={k} label={label}><input type="number" className={inp} value={d[k] as number} onChange={num(k)} /></Field>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-2">Annual TCO: <span className="font-mono text-slate-200">{total.toLocaleString()}</span></p>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-white/8 sticky bottom-0 bg-navy-900">
          <button onClick={onClose} className="text-xs text-slate-300 border border-white/10 rounded-lg px-3 py-2 hover:border-white/20">Cancel</button>
          <button
            disabled={saving || !d.name.trim()}
            onClick={() => onSave(d, product?.id)}
            className="flex items-center gap-1.5 text-xs font-semibold text-white rounded-lg px-4 py-2 disabled:opacity-50"
            style={{ background: "#7C3AED" }}>
            {saving && <Loader2 size={12} className="animate-spin" />}
            {product ? "Save changes" : "Add product"}
          </button>
        </div>
      </div>
    </div>
  );
}

const inp = "w-full bg-navy-800 border border-white/10 text-xs text-slate-200 rounded-lg px-2.5 py-2 outline-none focus:border-expleo-red/40";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-slate-500">{label}</span>
      {children}
    </label>
  );
}
