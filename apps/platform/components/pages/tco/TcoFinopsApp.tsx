"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Gauge, Layers, ShieldCheck, TrendingDown, DollarSign, Sparkles,
  Leaf, BarChart3, Network, Printer, Loader2, Activity,
} from "lucide-react";
import {
  SEED_LEVERS, SEED_KPIS, YOY_DEFAULTS, MATURITY_TARGET,
  project, totalTco, maturityOnTarget, type TcoProduct, type CatKey, type Scenario,
} from "@/lib/tco";
import { CCY_SYMBOL, makeFmt } from "./ui";
import OverviewTab from "./OverviewTab";
import ExplorerTab from "./ExplorerTab";
import FinopsTab from "./FinopsTab";
import OptimisationTab from "./OptimisationTab";
import ProjectionTab from "./ProjectionTab";
import InsightsTab from "./InsightsTab";
import { SustainabilityTab, BenchmarkTab } from "./ExtraTabs";
import AnomalyTab from "./AnomalyTab";
import ArchitectureTab from "./ArchitectureTab";
import { openCfoReport } from "./cfoReport";
import ProductModal from "./ProductModal";
import ProductDrillModal from "./ProductDrillModal";

const TABS = [
  { id: "overview", label: "Overview",       icon: Gauge },
  { id: "tco",      label: "TCO Explorer",    icon: Layers },
  { id: "finops",   label: "FinOps KPIs",     icon: ShieldCheck },
  { id: "opt",      label: "Optimisation",    icon: TrendingDown },
  { id: "budget",   label: "Budget & Anomaly", icon: Activity },
  { id: "proj",     label: "3-Yr Projection", icon: DollarSign },
  { id: "insights", label: "AI Insights",     icon: Sparkles },
  { id: "green",    label: "Sustainability",  icon: Leaf },
  { id: "bench",    label: "Benchmark",       icon: BarChart3 },
  { id: "arch",     label: "Architecture",    icon: Network },
];

type Draft = Omit<TcoProduct, "id">;

export default function TcoFinopsApp() {
  // data
  const [products, setProducts] = useState<TcoProduct[]>([]);
  const [seeded, setSeeded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [savingScenario, setSavingScenario] = useState(false);

  // controls / scenario state
  const [tab, setTab] = useState("overview");
  const [currency, setCurrency] = useState("USD");
  const [client, setClient] = useState("[Client Name]");
  const [group, setGroup] = useState<"bu" | "host">("bu");
  const [wacc, setWacc] = useState(0.10);
  const [yoy, setYoy] = useState<Record<CatKey, number>>({ ...YOY_DEFAULTS });
  const [committed, setCommitted] = useState<Record<string, boolean>>({});

  // modals
  const [editing, setEditing] = useState<{ product: TcoProduct | null } | null>(null);
  const [drill, setDrill] = useState<TcoProduct | null>(null);

  const levers = SEED_LEVERS;
  const kpis = SEED_KPIS;
  const fmt = useMemo(() => makeFmt(currency), [currency]);

  // ── load ──
  const loadProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/tco/products");
      const d = await res.json();
      if (d.ok) { setProducts(d.products); setSeeded(!!d.seeded); }
    } catch { /* ignore */ } finally { setLoading(false); }
  }, []);

  const loadScenarios = useCallback(async () => {
    try {
      const res = await fetch("/api/tco/scenarios");
      const d = await res.json();
      if (d.ok) setScenarios(d.scenarios);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { loadProducts(); loadScenarios(); }, [loadProducts, loadScenarios]);

  // ── derived figures ──
  const total = totalTco(products);
  const recoverable = levers.reduce((s, l) => s + l.saving, 0);
  const committedSaving = levers.filter((l) => committed[l.id]).reduce((s, l) => s + l.saving, 0);
  const committedCount = levers.filter((l) => committed[l.id]).length;
  const maturityOn = maturityOnTarget(kpis);
  const proj = useMemo(() => project(products, yoy, wacc, committedSaving), [products, yoy, wacc, committedSaving]);

  // ── product CRUD ──
  const saveProduct = async (draft: Draft, id?: string) => {
    if (seeded) {
      // operate locally until the portfolio is persisted
      setProducts((prev) => id
        ? prev.map((p) => (p.id === id ? { ...draft, id } : p))
        : [...prev, { ...draft, id: `local-${Date.now()}` }]);
      setEditing(null);
      return;
    }
    setBusy(true);
    try {
      await fetch("/api/tco/products", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id, ...draft } : draft),
      });
      await loadProducts();
    } finally { setBusy(false); setEditing(null); }
  };

  const deleteProduct = async (p: TcoProduct) => {
    if (!confirm(`Delete "${p.name}"?`)) return;
    if (seeded) { setProducts((prev) => prev.filter((x) => x.id !== p.id)); return; }
    setBusy(true);
    try {
      await fetch("/api/tco/products", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id }) });
      await loadProducts();
    } finally { setBusy(false); }
  };

  // Persist the current (possibly edited) demo portfolio
  const persistPortfolio = async () => {
    setBusy(true);
    try {
      for (const p of products) {
        const { id, ...draft } = p; void id;
        await fetch("/api/tco/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      }
      await loadProducts();
    } finally { setBusy(false); }
  };

  const deriveFromCloud = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/tco/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "derive" }) });
      const d = await res.json();
      if (!d.ok) alert(d.error || "No connected cloud accounts to derive from.");
      else await loadProducts();
    } finally { setBusy(false); }
  };

  // ── scenarios ──
  const saveScenario = async (name: string) => {
    setSavingScenario(true);
    try {
      const any = committedSaving > 0;
      await fetch("/api/tco/scenarios", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, currency, wacc, yoy,
          committed: Object.keys(committed).filter((k) => committed[k]),
          summary: { npvBase: proj.npvBase, npvOpt: any ? proj.npvOpt : proj.npvBase, committedSaving },
        }),
      });
      await loadScenarios();
    } finally { setSavingScenario(false); }
  };
  const deleteScenario = async (id: string) => {
    await fetch("/api/tco/scenarios", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    await loadScenarios();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full text-slate-400 gap-2">
        <Loader2 size={18} className="animate-spin" /> Loading portfolio…
      </div>
    );
  }

  return (
    <div className="p-6 flex flex-col gap-5 overflow-y-auto h-full">
      {/* Header controls */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full"
          style={{ color: "#2dd4bf", border: "1px solid rgba(45,212,191,.3)", background: "rgba(45,212,191,.08)" }}>
          {fmt.money(recoverable)} ({fmt.pct(total ? recoverable / total : 0, 1)}) recoverable
        </span>
        <div className="flex items-end gap-3 flex-wrap">
          <button onClick={() => openCfoReport({ client, currency, products, levers, kpis, proj, committedSaving })}
            className="flex items-center gap-1.5 text-xs text-slate-300 border border-white/10 rounded-lg px-3 py-2 hover:border-expleo-red/40 transition-colors self-end">
            <Printer size={13} /> CFO Report
          </button>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wider text-slate-600">Client</label>
            <input value={client} onChange={(e) => setClient(e.target.value)}
              className="bg-navy-900 border border-white/10 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 w-40 outline-none focus:border-expleo-red/40" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wider text-slate-600">Currency</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}
              className="bg-navy-900 border border-white/10 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-expleo-red/40">
              {Object.keys(CCY_SYMBOL).map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-xl border border-white/8 bg-navy-900 overflow-x-auto">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 whitespace-nowrap text-xs font-medium px-3.5 py-2 rounded-lg transition-colors ${
                tab === t.id ? "bg-navy-800 text-white shadow-inner" : "text-slate-500 hover:text-slate-200"
              }`}>
              <Icon size={13} /> {t.label}
            </button>
          );
        })}
      </div>

      <div key={tab} className="tco-fade">
      {tab === "overview" && (
        <OverviewTab products={products} levers={levers} fmt={fmt}
          npvBase={proj.npvBase} nomBase={proj.nomBase} wacc={wacc} recoverable={recoverable}
          maturityOn={maturityOn} maturityTarget={MATURITY_TARGET} onDrill={setDrill} />
      )}
      {tab === "tco" && (
        <ExplorerTab products={products} fmt={fmt} group={group} setGroup={setGroup} seeded={seeded}
          onDrill={setDrill} onAdd={() => setEditing({ product: null })} onEdit={(p) => setEditing({ product: p })}
          onDelete={deleteProduct} onSeed={persistPortfolio} onDerive={deriveFromCloud} busy={busy} />
      )}
      {tab === "finops" && <FinopsTab products={products} kpis={kpis} fmt={fmt} />}
      {tab === "opt" && (
        <OptimisationTab levers={levers} fmt={fmt} committed={committed}
          onToggle={(id) => setCommitted((c) => ({ ...c, [id]: !c[id] }))} recoverable={recoverable} />
      )}
      {tab === "budget" && <AnomalyTab products={products} fmt={fmt} />}
      {tab === "proj" && (
        <ProjectionTab fmt={fmt} wacc={wacc} setWacc={setWacc} yoy={yoy} setYoy={setYoy}
          committedCount={committedCount} proj={proj} scenarios={scenarios}
          onSave={saveScenario} onDelete={deleteScenario} savingScenario={savingScenario} />
      )}
      {tab === "insights" && <InsightsTab products={products} kpis={kpis} levers={levers} currency={currency} />}
      {tab === "green" && <SustainabilityTab products={products} fmt={fmt} />}
      {tab === "bench" && <BenchmarkTab products={products} fmt={fmt} />}
      {tab === "arch" && <ArchitectureTab />}
      </div>

      <div className="flex justify-between flex-wrap gap-2 pt-4 mt-2 border-t border-white/5 text-[11px] text-slate-600">
        <span>TCO &amp; FinOps Accelerator · {client} · Expleo Cloud Practice</span>
        <span className="font-mono">{products.length} products · {seeded ? "demo data" : "live portfolio"} · figures recompute client-side</span>
      </div>

      {editing && (
        <ProductModal product={editing.product} saving={busy}
          onClose={() => setEditing(null)} onSave={saveProduct} />
      )}
      {drill && (
        <ProductDrillModal product={drill} all={products} fmt={fmt}
          onClose={() => setDrill(null)} onEdit={() => { setEditing({ product: drill }); setDrill(null); }} />
      )}
    </div>
  );
}
