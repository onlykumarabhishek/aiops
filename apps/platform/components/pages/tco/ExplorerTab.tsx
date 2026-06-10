"use client";
import { Plus, Pencil, Trash2, Download, Sparkles, CloudCog } from "lucide-react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Treemap } from "recharts";
import { tco, totalTco, treemapData, type TcoProduct } from "@/lib/tco";
import { Card, axisTick, tooltipStyle, tierStyle, downloadCsv, type Fmt } from "./ui";

const ROLL_PALETTE = ["#7C3AED", "#2dd4bf", "#38bdf8", "#34d399", "#fbbf24", "#818cf8", "#fb7185", "#94a3b8"];

export default function ExplorerTab({
  products, fmt, group, setGroup, seeded, onDrill, onAdd, onEdit, onDelete, onSeed, onDerive, busy,
}: {
  products: TcoProduct[]; fmt: Fmt; group: "bu" | "host"; setGroup: (g: "bu" | "host") => void;
  seeded: boolean; onDrill: (p: TcoProduct) => void; onAdd: () => void; onEdit: (p: TcoProduct) => void;
  onDelete: (p: TcoProduct) => void; onSeed: () => void; onDerive: () => void; busy: boolean;
}) {
  const total = totalTco(products);
  const sorted = [...products].sort((a, b) => tco(b) - tco(a));

  const rollMap: Record<string, number> = {};
  products.forEach((p) => { rollMap[p[group]] = (rollMap[p[group]] ?? 0) + tco(p); });
  const roll = Object.entries(rollMap).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

  // Treemap: area = TCO, colour by the active grouping
  const nodes = treemapData(products);
  const groupVals = Array.from(new Set(products.map((p) => p[group])));
  const groupColors: Record<string, string> = {};
  groupVals.forEach((g, i) => { groupColors[g] = ROLL_PALETTE[i % ROLL_PALETTE.length]; });
  const colorByName: Record<string, string> = {};
  products.forEach((p) => { colorByName[p.name] = groupColors[p[group]]; });

  const exportCsv = () => {
    const header = ["Product", "BU", "Host", "Stage", "Tier", "Cloud", "License", "Support", "People", "On-Prem", "Hidden", "TCO"];
    const rows = sorted.map((p) => [p.name, p.bu, p.host, p.stage, p.tier, p.cloud, p.lic, p.sup, p.ppl, p.onp, p.hid, tco(p)]);
    downloadCsv("tco-products.csv", [header, ...rows]);
  };

  return (
    <div className="flex flex-col gap-4">
      {seeded && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-expleo-red/20 bg-expleo-red/5 px-4 py-3 flex-wrap">
          <p className="text-xs text-slate-300">
            <Sparkles size={13} className="inline mr-1.5 text-expleo-red" />
            Showing demo data. Save it as your own portfolio, or derive products from your connected cloud accounts.
          </p>
          <div className="flex gap-2">
            <button onClick={onSeed} disabled={busy} className="text-xs font-semibold text-white rounded-lg px-3 py-1.5 disabled:opacity-50" style={{ background: "#7C3AED" }}>Save demo portfolio</button>
            <button onClick={onDerive} disabled={busy} className="flex items-center gap-1.5 text-xs text-slate-200 border border-white/10 rounded-lg px-3 py-1.5 hover:border-expleo-red/40 disabled:opacity-50">
              <CloudCog size={13} /> Derive from cloud
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Per-product TCO" hint="Click a row to inspect · edit inline"
          action={
            <div className="flex gap-2">
              <button onClick={exportCsv} title="Export CSV" className="text-slate-400 hover:text-white p-1"><Download size={14} /></button>
              <button onClick={onAdd} className="flex items-center gap-1 text-xs font-semibold text-white rounded-lg px-2.5 py-1" style={{ background: "#7C3AED" }}>
                <Plus size={13} /> Add
              </button>
            </div>
          }>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-600">
                  <th className="text-left font-semibold px-2 py-2">Product</th>
                  <th className="text-left font-semibold px-2 py-2">Host</th>
                  <th className="text-right font-semibold px-2 py-2">TCO</th>
                  <th className="text-right font-semibold px-2 py-2">%</th>
                  <th className="w-14" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.id} className="border-b border-white/5 group hover:bg-white/3 transition-colors">
                    <td className="px-2 py-2 text-slate-200 cursor-pointer" onClick={() => onDrill(p)}>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full mr-1.5" style={tierStyle(p.tier)}>{p.tier}</span>{p.name}
                    </td>
                    <td className="px-2 py-2 text-slate-500">{p.host}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-200">{fmt.money(tco(p))}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-500">{fmt.pct(total ? tco(p) / total : 0, 1)}</td>
                    <td className="px-2 py-2">
                      <div className="flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => onEdit(p)} className="text-slate-400 hover:text-white"><Pencil size={12} /></button>
                        <button onClick={() => onDelete(p)} className="text-slate-400 hover:text-red-400"><Trash2 size={12} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                <tr className="font-semibold text-white border-t border-white/10">
                  <td className="px-2 py-2" colSpan={2}>TOTAL</td>
                  <td className="px-2 py-2 text-right font-mono">{fmt.money(total)}</td>
                  <td className="px-2 py-2 text-right font-mono">100%</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Roll-up"
          hint={
            <button onClick={() => setGroup(group === "bu" ? "host" : "bu")} className="text-xs text-expleo-red hover:underline">
              Group by {group === "bu" ? "Business Unit" : "Hosting Model"} ▾
            </button>
          }>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={roll}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" vertical={false} />
              <XAxis dataKey="name" tick={{ ...axisTick, fontSize: 9 }} />
              <YAxis tick={axisTick} tickFormatter={(v: number) => `${fmt.sym}${(v / 1e6).toFixed(0)}M`} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${fmt.money(v)} · ${fmt.pct(total ? v / total : 0, 1)}`, "TCO"]} />
              <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                {roll.map((_, i) => <Cell key={i} fill={ROLL_PALETTE[i % ROLL_PALETTE.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Portfolio map" hint={`Area = annual TCO · colour by ${group === "bu" ? "business unit" : "hosting model"}`}>
        <ResponsiveContainer width="100%" height={300}>
          <Treemap data={nodes} dataKey="size" nameKey="name" stroke="#0e121c"
            content={<TreemapCell colorBy={colorByName} />} isAnimationActive>
            <Tooltip {...tooltipStyle} formatter={(v: number) => [fmt.money(v), "TCO"]} />
          </Treemap>
        </ResponsiveContainer>
        <div className="flex flex-wrap gap-3 mt-3">
          {Object.entries(groupColors).map(([k, c]) => (
            <span key={k} className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <i className="w-2.5 h-2.5 rounded-sm" style={{ background: c }} /> {k}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}

interface CellProps {
  x?: number; y?: number; width?: number; height?: number; name?: string;
  colorBy: Record<string, string>;
}
function TreemapCell({ x = 0, y = 0, width = 0, height = 0, name = "", colorBy }: CellProps) {
  const color = colorBy[name] ?? "#7C3AED";
  const show = width > 56 && height > 24;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={color} fillOpacity={0.82} stroke="#0e121c" strokeWidth={2} rx={3} />
      {show && (
        <text x={x + 6} y={y + 16} fill="#0b1220" fontSize={10} fontWeight={600} style={{ pointerEvents: "none" }}>
          {name.length > 18 ? `${name.slice(0, 17)}…` : name}
        </text>
      )}
    </g>
  );
}
