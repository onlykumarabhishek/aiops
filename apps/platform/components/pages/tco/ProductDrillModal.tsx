"use client";
import { X } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { CATS, tco, totalTco, type TcoProduct } from "@/lib/tco";
import { Mini, tooltipStyle, tierStyle, type Fmt } from "./ui";

export default function ProductDrillModal({ product, all, fmt, onClose, onEdit }: {
  product: TcoProduct; all: TcoProduct[]; fmt: Fmt; onClose: () => void; onEdit: () => void;
}) {
  const t = tco(product);
  const total = totalTco(all);
  const mx = Math.max(...CATS.map((c) => product[c.key]));
  const pie = CATS.map((c) => ({ name: c.label, value: product[c.key], color: c.color })).filter((x) => x.value > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-navy-900 border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
          <div>
            <h3 className="text-sm font-semibold text-white" style={{ fontFamily: "Montserrat, sans-serif" }}>{product.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{product.bu} · {product.host} · {product.stage} · {product.tier} · owner {product.owner || "—"}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onEdit} className="text-xs text-slate-300 border border-white/10 rounded-lg px-3 py-1.5 hover:border-expleo-red/40">Edit</button>
            <button onClick={onClose} className="text-slate-500 hover:text-slate-200"><X size={16} /></button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={2} stroke="#0e121c" strokeWidth={2}>
                  {pie.map((p) => <Cell key={p.name} fill={p.color} />)}
                </Pie>
                <Tooltip {...tooltipStyle} formatter={(v: number) => [fmt.money(v), ""]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col justify-center gap-1.5">
            {CATS.map((c) => (
              <div key={c.key} className="flex items-center gap-2 text-xs">
                <span className="w-16 text-slate-500">{c.label}</span>
                <span className="flex-1 h-1.5 rounded-full bg-white/6 overflow-hidden">
                  <i className="block h-full rounded-full" style={{ width: `${mx ? (product[c.key] / mx) * 100 : 0}%`, background: c.color }} />
                </span>
                <span className="w-16 text-right font-mono text-slate-400">{fmt.money(product[c.key])}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-6 px-5 pb-5 flex-wrap">
          <Mini label="Annual TCO" value={fmt.money(t)} />
          <Mini label="% of portfolio" value={fmt.pct(total ? t / total : 0, 1)} />
          <Mini label="Cost / user" value={product.users ? fmt.money(t / product.users, 2) : "—"} />
          <Mini label="Cost / txn" value={product.txn ? `${(t / product.txn * 100).toFixed(2)}¢` : "—"} />
        </div>
      </div>
    </div>
  );
}
