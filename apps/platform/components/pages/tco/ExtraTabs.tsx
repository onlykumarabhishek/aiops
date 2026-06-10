"use client";
import {
  BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  RadarChart, PolarGrid, PolarAngleAxis, Radar, Legend,
} from "recharts";
import { Leaf, TrendingUp, TrendingDown } from "lucide-react";
import {
  CATS, CARBON_INTENSITY, BENCHMARKS, carbonEstimate, tco, totalTco, catTotal, type TcoProduct,
} from "@/lib/tco";
import { Card, KpiCard, axisTick, tooltipStyle, type Fmt } from "./ui";

const HOST_COLORS: Record<string, string> = {
  AWS: "#fbbf24", Azure: "#38bdf8", GCP: "#34d399", Hybrid: "#818cf8", "On-Premise": "#fb7185", SaaS: "#2dd4bf",
};

export function SustainabilityTab({ products, fmt }: { products: TcoProduct[]; fmt: Fmt }) {
  const totalCarbon = carbonEstimate(products);
  const total = totalTco(products);

  const byProduct = [...products]
    .map((p) => ({ name: p.name, host: p.host, tonnes: +((p.cloud + p.onp) * (CARBON_INTENSITY[p.host] ?? 0.3) / 1000).toFixed(1) }))
    .sort((a, b) => b.tonnes - a.tonnes);

  const byHost: Record<string, number> = {};
  products.forEach((p) => {
    const t = (p.cloud + p.onp) * (CARBON_INTENSITY[p.host] ?? 0.3) / 1000;
    byHost[p.host] = (byHost[p.host] ?? 0) + t;
  });
  const hostData = Object.entries(byHost).map(([name, value]) => ({ name, value: +value.toFixed(1) })).sort((a, b) => b.value - a.value);

  // Rough offset cost at ~$20 / tCO2e
  const offsetCost = totalCarbon * 20;
  const intensity = total ? (totalCarbon * 1000) / (total / 1e6) : 0; // kg per $M

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard accent="#34d399" label="Annual footprint" value={`${totalCarbon.toFixed(0)} tCO₂e`} delta="estimated from cloud + on-prem spend" />
        <KpiCard accent="#2dd4bf" label="Carbon intensity" value={`${intensity.toFixed(0)} kg`} delta={<>per {fmt.sym}1M of spend</>} />
        <KpiCard accent="#fbbf24" label="Offset cost" value={fmt.money(offsetCost)} delta="at ~$20 / tCO₂e" />
        <KpiCard accent="#818cf8" label="Greenest host" value={hostData.length ? [...hostData].sort((a, b) => a.value - b.value)[0].name : "—"} delta="lowest absolute emissions" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Emissions by product" hint={<><Leaf size={12} className="inline mr-1 text-green-400" />Estimated tonnes CO₂e / year</>}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart layout="vertical" data={byProduct} margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" horizontal={false} />
              <XAxis type="number" tick={axisTick} />
              <YAxis type="category" dataKey="name" tick={{ ...axisTick, fontSize: 9 }} width={110} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v} tCO₂e`, ""]} />
              <Bar dataKey="tonnes" radius={[0, 4, 4, 0]}>
                {byProduct.map((p, i) => <Cell key={i} fill={HOST_COLORS[p.host] ?? "#34d399"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Emissions by hosting model" hint="Where to focus decarbonisation — On-Prem & Hybrid are carbon-heavy">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={hostData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" vertical={false} />
              <XAxis dataKey="name" tick={{ ...axisTick, fontSize: 9 }} />
              <YAxis tick={axisTick} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v} tCO₂e`, ""]} />
              <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                {hostData.map((h, i) => <Cell key={i} fill={HOST_COLORS[h.name] ?? "#34d399"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  );
}

export function BenchmarkTab({ products, fmt }: { products: TcoProduct[]; fmt: Fmt }) {
  const total = totalTco(products);
  const radar = BENCHMARKS.map((b) => ({
    pillar: b.label,
    Portfolio: +((total ? catTotal(products, b.key) / total : 0) * 100).toFixed(1),
    Benchmark: +(b.target * 100).toFixed(1),
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Cost-mix vs industry benchmark" hint="Your pillar shares against a healthy cloud-native target">
          <ResponsiveContainer width="100%" height={300}>
            <RadarChart data={radar} outerRadius={100}>
              <PolarGrid stroke="rgba(255,255,255,.1)" />
              <PolarAngleAxis dataKey="pillar" tick={{ fill: "#8b93a7", fontSize: 11 }} />
              <Radar name="Portfolio" dataKey="Portfolio" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.35} />
              <Radar name="Benchmark" dataKey="Benchmark" stroke="#2dd4bf" fill="#2dd4bf" fillOpacity={0.12} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v}%`, ""]} />
            </RadarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Variance analysis" hint="Pillars above benchmark are over-weighted — prime savings targets">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-600">
                  <th className="text-left font-semibold px-2 py-2">Pillar</th>
                  <th className="text-right font-semibold px-2 py-2">Your share</th>
                  <th className="text-right font-semibold px-2 py-2">Benchmark</th>
                  <th className="text-right font-semibold px-2 py-2">Variance</th>
                  <th className="text-center font-semibold px-2 py-2">Signal</th>
                </tr>
              </thead>
              <tbody>
                {BENCHMARKS.map((b) => {
                  const share = total ? catTotal(products, b.key) / total : 0;
                  const variance = share - b.target;
                  const over = variance > 0.02;
                  const under = variance < -0.02;
                  const color = CATS.find((c) => c.key === b.key)?.color ?? "#94a3b8";
                  return (
                    <tr key={b.key} className="border-b border-white/5">
                      <td className="px-2 py-2 text-slate-200"><i className="inline-block w-2.5 h-2.5 rounded-sm mr-2 align-middle" style={{ background: color }} />{b.label}</td>
                      <td className="px-2 py-2 text-right font-mono text-slate-200">{fmt.pct(share, 1)}</td>
                      <td className="px-2 py-2 text-right font-mono text-slate-500">{fmt.pct(b.target, 0)}</td>
                      <td className="px-2 py-2 text-right font-mono" style={{ color: over ? "#f87171" : under ? "#34d399" : "#94a3b8" }}>
                        {variance >= 0 ? "+" : ""}{(variance * 100).toFixed(1)}pp
                      </td>
                      <td className="px-2 py-2 text-center">
                        {over ? <span className="inline-flex items-center gap-1 text-[10px] text-red-300"><TrendingUp size={11} /> Over</span>
                          : under ? <span className="inline-flex items-center gap-1 text-[10px] text-green-300"><TrendingDown size={11} /> Lean</span>
                          : <span className="text-[10px] text-slate-500">On target</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
