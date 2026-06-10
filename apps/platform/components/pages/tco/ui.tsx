"use client";
import React from "react";

// ─── Currency / number formatting ────────────────────────────────────────────
export const CCY_SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", INR: "₹" };

export interface Fmt {
  sym: string;
  money: (v: number, d?: number) => string;
  M: (v: number) => string;
  pct: (v: number, d?: number) => string;
}

export function makeFmt(currency: string): Fmt {
  const sym = CCY_SYMBOL[currency] ?? "$";
  return {
    sym,
    money: (v, d = 0) =>
      sym + (v < 0 ? "(" : "") +
      Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }) +
      (v < 0 ? ")" : ""),
    M: (v) => sym + (v / 1e6).toFixed(2) + "M",
    pct: (v, d = 0) => (v * 100).toFixed(d) + "%",
  };
}

// ─── Recharts shared style ───────────────────────────────────────────────────
export const axisTick = { fill: "#8b93a7", fontSize: 10 };
export const tooltipStyle = {
  contentStyle: { background: "#121826", border: "1px solid rgba(255,255,255,.12)", borderRadius: 8, fontSize: 12 },
  labelStyle: { color: "#e7eaf2" },
  itemStyle: { color: "#e7eaf2" },
};

// ─── Badge style helpers ─────────────────────────────────────────────────────
export function tierStyle(tier: string): React.CSSProperties {
  const n = tier.slice(5, 6);
  const map: Record<string, [string, string]> = {
    "1": ["rgba(248,113,113,.16)", "#fca5a5"],
    "2": ["rgba(251,191,36,.16)", "#fcd34d"],
    "3": ["rgba(148,163,184,.16)", "#cbd5e1"],
  };
  const [bg, color] = map[n] ?? map["3"];
  return { background: bg, color };
}
export function prioStyle(prio: string): React.CSSProperties {
  const map: Record<string, [string, string]> = {
    P1: ["rgba(248,113,113,.16)", "#fca5a5"],
    P2: ["rgba(251,191,36,.16)", "#fcd34d"],
    P3: ["rgba(148,163,184,.16)", "#cbd5e1"],
  };
  const [bg, color] = map[prio] ?? map.P3;
  return { background: bg, color };
}

// ─── Presentational components ───────────────────────────────────────────────
export function Card({ title, hint, action, children, className = "" }: {
  title?: string; hint?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={`card rounded-xl p-4 ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-2">
          {title && <h3 className="text-sm font-semibold text-white" style={{ fontFamily: "Montserrat, sans-serif" }}>{title}</h3>}
          {action}
        </div>
      )}
      {hint && <div className="text-xs text-slate-500 mb-3">{hint}</div>}
      {children}
    </div>
  );
}

export function KpiCard({ accent, label, value, delta }: {
  accent: string; label: string; value: string; delta: React.ReactNode;
}) {
  return (
    <div className="card rounded-xl p-4 relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-0.5" style={{ background: accent }} />
      <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="font-mono font-semibold text-2xl text-white mt-1.5">{value}</p>
      <p className="text-[11px] text-slate-500 mt-1.5">{delta}</p>
    </div>
  );
}

export function Mini({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="font-mono text-lg mt-0.5" style={{ color: accent ?? "#e7eaf2" }}>{value}</p>
    </div>
  );
}

export function SliderRow({ label, min, max, step, value, onChange, display }: {
  label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; display: string;
}) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="grid items-center gap-3" style={{ gridTemplateColumns: "120px 1fr 52px" }}>
      <label className="text-xs text-slate-500">{label}</label>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 rounded-full appearance-none cursor-pointer accent-expleo-red"
        style={{ background: `linear-gradient(90deg, #7C3AED ${p}%, rgba(255,255,255,.1) ${p}%)` }}
      />
      <span className="font-mono text-xs text-right text-slate-200">{display}</span>
    </div>
  );
}

// ─── CSV export ──────────────────────────────────────────────────────────────
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((r) => r.map((c) => {
      const s = String(c ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}
