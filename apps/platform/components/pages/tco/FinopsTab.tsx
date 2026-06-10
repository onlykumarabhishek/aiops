"use client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { tco, type TcoProduct, type Kpi } from "@/lib/tco";
import { Card, axisTick, tooltipStyle, type Fmt } from "./ui";

export default function FinopsTab({ products, kpis, fmt }: { products: TcoProduct[]; kpis: Kpi[]; fmt: Fmt }) {
  const sorted = [...products].sort((a, b) => tco(b) - tco(a));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card title="Maturity scorecard" hint="White line = target · bar = current">
        <div>
          {kpis.map((k) => {
            const isPct = Math.abs(k.cur) <= 1.5;
            const curTxt = isPct ? fmt.pct(k.cur, 0) : String(k.cur);
            const tgtTxt = isPct ? fmt.pct(k.tgt, 0) : String(k.tgt);
            let fillW: number, tgtW: number, ok: boolean;
            if (k.dir === "higher") {
              fillW = (k.cur / Math.max(k.tgt, k.cur)) * 100; tgtW = (k.tgt / Math.max(k.tgt, k.cur)) * 100; ok = k.cur >= k.tgt * 0.92;
            } else {
              const scale = Math.max(Math.abs(k.cur), Math.abs(k.tgt)) * 1.2 || 1;
              fillW = (Math.abs(k.cur) / scale) * 100; tgtW = (Math.abs(k.tgt) / scale) * 100; ok = k.cur <= k.tgt * 1.15;
            }
            const near = !ok && (k.dir === "higher" ? k.cur >= k.tgt * 0.75 : k.cur <= k.tgt * 1.5);
            const col = ok ? "#34d399" : near ? "#fbbf24" : "#f87171";
            const lbl = ok ? "On Track" : near ? "At Risk" : "Off Track";
            return (
              <div key={k.name} className="grid items-center gap-3 py-3 border-b border-white/5" style={{ gridTemplateColumns: "1.4fr 2.2fr auto" }}>
                <div className="text-slate-200 text-xs font-medium">{k.name}<small className="block text-slate-600 font-normal">{k.desc}</small></div>
                <div>
                  <div className="h-2 rounded-full bg-white/6 relative overflow-hidden">
                    <div className="absolute inset-y-0 left-0 rounded-full transition-all duration-500" style={{ width: `${Math.min(fillW, 100)}%`, background: col }} />
                    <div className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-white/60" style={{ left: `${Math.min(tgtW, 100)}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-600 mt-1"><span>current {curTxt}</span><span>target {tgtTxt}</span></div>
                </div>
                <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full text-center min-w-[74px]" style={{ background: `${col}22`, color: col }}>{lbl}</span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Unit economics" hint="Cost per user and per transaction, annual">
        <div className="overflow-x-auto mb-3">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-600">
                <th className="text-left font-semibold px-2 py-2">Product</th>
                <th className="text-right font-semibold px-2 py-2">Users</th>
                <th className="text-right font-semibold px-2 py-2">Txns/yr</th>
                <th className="text-right font-semibold px-2 py-2">Cost/user</th>
                <th className="text-right font-semibold px-2 py-2">Cost/txn</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <tr key={p.id} className="border-b border-white/5">
                  <td className="px-2 py-2 text-slate-200">{p.name}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{p.users.toLocaleString()}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{(p.txn / 1e6).toFixed(1)}M</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{p.users ? fmt.money(tco(p) / p.users, 2) : "—"}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{p.txn ? `${(tco(p) / p.txn * 100).toFixed(2)}¢` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={sorted.filter((p) => p.txn).map((p) => ({ name: p.name, v: +(tco(p) / p.txn * 100).toFixed(2) }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" vertical={false} />
            <XAxis dataKey="name" tick={{ ...axisTick, fontSize: 8 }} angle={-40} textAnchor="end" height={60} interval={0} />
            <YAxis tick={axisTick} />
            <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v}¢ / txn`, ""]} />
            <Bar dataKey="v" fill="#fbbf24" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
}
