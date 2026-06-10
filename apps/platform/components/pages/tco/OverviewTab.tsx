"use client";
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import {
  CATS, tco, totalTco, catTotal, type TcoProduct, type Lever,
} from "@/lib/tco";
import { Card, KpiCard, axisTick, tooltipStyle, type Fmt } from "./ui";

export default function OverviewTab({ products, levers, fmt, npvBase, nomBase, wacc, recoverable, maturityOn, maturityTarget, onDrill }: {
  products: TcoProduct[]; levers: Lever[]; fmt: Fmt;
  npvBase: number; nomBase: number; wacc: number; recoverable: number;
  maturityOn: number; maturityTarget: number; onDrill: (p: TcoProduct) => void;
}) {
  const total = totalTco(products);
  const businessUnits = new Set(products.map((p) => p.bu)).size;
  const sorted = [...products].sort((a, b) => tco(b) - tco(a));
  const pie = CATS.map((c) => ({ name: c.label, value: catTotal(products, c.key), color: c.color }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard accent="#7C3AED" label="Annual TCO" value={fmt.M(total)}
          delta={<>across <b className="text-white">{products.length}</b> products, {businessUnits} business units</>} />
        <KpiCard accent="#2dd4bf" label="3-Yr TCO · NPV" value={fmt.M(npvBase)}
          delta={<>nominal <b className="text-white">{fmt.M(nomBase)}</b> · WACC {fmt.pct(wacc)}</>} />
        <KpiCard accent="#34d399" label="Identified savings" value={fmt.M(recoverable)}
          delta={<><b className="text-white">{fmt.pct(total ? recoverable / total : 0, 1)}</b> of annual TCO across {levers.length} levers</>} />
        <KpiCard accent="#fbbf24" label="FinOps maturity" value={`${maturityOn}/${maturityTarget}`}
          delta={<><b className="text-white">{maturityOn}</b> KPIs on/near target of {maturityTarget}</>} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="TCO by cost pillar" hint="Where the money goes — annual">
          <div className="flex items-center gap-4">
            <ResponsiveContainer width="55%" height={230}>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2} stroke="#0e121c" strokeWidth={2}>
                  {pie.map((c) => <Cell key={c.name} fill={c.color} />)}
                </Pie>
                <Tooltip {...tooltipStyle} formatter={(v: number) => [`${fmt.money(v)} (${fmt.pct(total ? v / total : 0, 1)})`, ""]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-col gap-2 flex-1">
              {CATS.map((c) => (
                <div key={c.key} className="flex items-center gap-2 text-xs text-slate-400">
                  <i className="w-2.5 h-2.5 rounded-sm" style={{ background: c.color }} />
                  {c.label} · {fmt.pct(total ? catTotal(products, c.key) / total : 0, 0)}
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card title="TCO by product" hint="Stacked by pillar · click a bar to drill in">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart layout="vertical" data={sorted.map((p) => ({ name: p.name, id: p.id, ...catObj(p) }))} margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" horizontal={false} />
              <XAxis type="number" tick={axisTick} tickFormatter={(v: number) => `${fmt.sym}${(v / 1e6).toFixed(0)}M`} />
              <YAxis type="category" dataKey="name" tick={{ ...axisTick, fontSize: 9 }} width={110} />
              <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [fmt.money(v), n]} />
              {CATS.map((c, i) => (
                <Bar key={c.key} dataKey={c.label} stackId="s" fill={c.color}
                  cursor="pointer"
                  onClick={(d: { id?: string }) => { const p = products.find((x) => x.id === d.id); if (p) onDrill(p); }}
                  radius={i === CATS.length - 1 ? [0, 4, 4, 0] : undefined} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
}

function catObj(p: TcoProduct) {
  const o: Record<string, number> = {};
  CATS.forEach((c) => { o[c.label] = p[c.key]; });
  return o;
}
