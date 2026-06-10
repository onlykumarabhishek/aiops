/**
 * lib/tco.ts
 * Shared TCO & FinOps domain engine — types, seed data, and pure calculation
 * helpers used by both the API routes (server) and the page (client).
 */

// ─── Types ────────────────────────────────────────────────────────────────────
export type CatKey = "cloud" | "lic" | "sup" | "ppl" | "onp" | "hid";

export interface TcoProduct {
  id: string;
  name: string;
  bu: string;
  owner: string;
  tier: string;       // Tier-1 | Tier-2 | Tier-3
  host: string;       // AWS | Azure | GCP | Hybrid | SaaS | On-Premise
  stage: string;      // Production | Pilot | Sunset
  users: number;
  txn: number;
  cloud: number;
  lic: number;
  sup: number;
  ppl: number;
  onp: number;
  hid: number;
}

export interface Lever {
  id: string;
  name: string;
  product: string;
  category: string;
  saving: number;
  effort: "L" | "M" | "H";
  conf: number;
}

export interface Kpi {
  name: string;
  desc: string;
  cur: number;
  tgt: number;
  dir: "higher" | "lower";
}

export interface Scenario {
  id: string;
  name: string;
  wacc: number;
  yoy: Record<CatKey, number>;
  committed: string[];
  currency: string;
  createdAt: string;
  summary?: { npvBase: number; npvOpt: number; committedSaving: number };
}

// ─── Cost-pillar metadata ───────────────────────────────────────────────────
export const CATS: { key: CatKey; label: string; color: string }[] = [
  { key: "cloud", label: "Cloud",   color: "#38bdf8" },
  { key: "lic",   label: "License", color: "#818cf8" },
  { key: "sup",   label: "Support", color: "#fbbf24" },
  { key: "ppl",   label: "People",  color: "#34d399" },
  { key: "onp",   label: "On-Prem", color: "#94a3b8" },
  { key: "hid",   label: "Hidden",  color: "#fb7185" },
];

export const YOY_DEFAULTS: Record<CatKey, number> = {
  cloud: 0.12, lic: 0.05, sup: 0.03, ppl: 0.06, onp: -0.08, hid: 0.04,
};

// ─── Seed / demo data (fallback when no products exist) ──────────────────────
export const SEED_PRODUCTS: TcoProduct[] = [
  { id: "PRD-001", name: "Customer Portal",      bu: "Retail",     owner: "Jane Doe",    tier: "Tier-1", host: "AWS",        stage: "Production", users: 250000, txn: 60000000,  cloud: 499000,  lic: 54000,   sup: 783000,  ppl: 1920000, onp: 0,       hid: 222000 },
  { id: "PRD-002", name: "Billing Engine",       bu: "Finance",    owner: "John Smith",  tier: "Tier-1", host: "Azure",      stage: "Production", users: 1200,   txn: 30000000,  cloud: 594000,  lic: 348000,  sup: 1148000, ppl: 1778000, onp: 106000,  hid: 376000 },
  { id: "PRD-003", name: "Analytics Platform",   bu: "Data & AI",  owner: "Priya Patel", tier: "Tier-2", host: "GCP",        stage: "Production", users: 800,    txn: 1800000,   cloud: 678000,  lic: 44000,   sup: 642000,  ppl: 1427000, onp: 0,       hid: 129000 },
  { id: "PRD-004", name: "ERP (SAP S/4HANA)",    bu: "Finance",    owner: "Mark Liu",    tier: "Tier-1", host: "Hybrid",     stage: "Production", users: 3500,   txn: 6000000,   cloud: 843000,  lic: 1550000, sup: 2515000, ppl: 2210000, onp: 1754000, hid: 1640000 },
  { id: "PRD-005", name: "Marketing Automation", bu: "Marketing",  owner: "Sara Khan",   tier: "Tier-2", host: "SaaS",       stage: "Production", users: 450,    txn: 12000000,  cloud: 200000,  lic: 452000,  sup: 148000,  ppl: 215000,  onp: 0,       hid: 36000 },
  { id: "PRD-006", name: "Mobile App",           bu: "Retail",     owner: "Jane Doe",    tier: "Tier-1", host: "AWS",        stage: "Production", users: 800000, txn: 216000000, cloud: 898000,  lic: 60000,   sup: 1225000, ppl: 2250000, onp: 0,       hid: 243000 },
  { id: "PRD-007", name: "Legacy CRM",           bu: "Sales",      owner: "Tom Becker",  tier: "Tier-3", host: "On-Premise", stage: "Sunset",     users: 220,    txn: 960000,    cloud: 15000,   lic: 132000,  sup: 123000,  ppl: 326000,  onp: 588000,  hid: 206000 },
  { id: "PRD-008", name: "GenAI Copilot Pilot",  bu: "Innovation", owner: "Priya Patel", tier: "Tier-3", host: "AWS",        stage: "Pilot",      users: 150,    txn: 600000,    cloud: 107000,  lic: 18000,   sup: 153000,  ppl: 552000,  onp: 0,       hid: 105000 },
];

export const SEED_LEVERS: Lever[] = [
  { id: "OPT-05", name: "Decommission Legacy CRM",                product: "Legacy CRM",      category: "All",             saving: 620000, effort: "M", conf: 0.75 },
  { id: "OPT-04", name: "Oracle BYOL → PostgreSQL",               product: "Billing Engine",  category: "License",         saving: 145000, effort: "H", conf: 0.55 },
  { id: "OPT-09", name: "Containerise ERP non-core modules",      product: "ERP S/4HANA",     category: "Cloud / Compute", saving: 180000, effort: "H", conf: 0.40 },
  { id: "OPT-02", name: "3-yr Savings Plans on baseline compute", product: "Billing Engine",  category: "Cloud / Compute", saving: 82000,  effort: "L", conf: 0.90 },
  { id: "OPT-06", name: "Consolidate SaaS — marketing stack",     product: "Marketing Auto.", category: "License",         saving: 85000,  effort: "M", conf: 0.70 },
  { id: "OPT-08", name: "Move analytics warehouse to flex-slots", product: "Analytics Plat.", category: "Cloud / DB",      saving: 55000,  effort: "M", conf: 0.65 },
  { id: "OPT-07", name: "Egress reduction via VPC endpoints",     product: "Mobile App",      category: "Cloud / Network", saving: 42000,  effort: "M", conf: 0.80 },
  { id: "OPT-01", name: "Right-size EC2 across stable workloads", product: "Customer Portal", category: "Cloud / Compute", saving: 38000,  effort: "L", conf: 0.85 },
  { id: "OPT-10", name: "GenAI Copilot — model routing",          product: "GenAI Copilot",   category: "Cloud / AI",      saving: 32000,  effort: "L", conf: 0.85 },
  { id: "OPT-03", name: "S3 lifecycle to IA / Glacier",           product: "Customer Portal", category: "Cloud / Storage", saving: 18000,  effort: "L", conf: 0.95 },
];

export const SEED_KPIS: Kpi[] = [
  { name: "Cost Allocation Coverage", desc: "% of cloud spend tagged to a product", cur: 0.78,  tgt: 0.95, dir: "higher" },
  { name: "Forecast Accuracy",        desc: "Actual vs forecast, last 3 months",    cur: 0.88,  tgt: 0.95, dir: "higher" },
  { name: "Reserved Coverage",        desc: "% eligible compute on RIs / SP / CUDs", cur: 0.42,  tgt: 0.75, dir: "higher" },
  { name: "Showback / Chargeback",    desc: "% products with monthly statement",     cur: 0.62,  tgt: 1.0,  dir: "higher" },
  { name: "Engineer FinOps Training", desc: "% engineers completed FinOps 101",      cur: 0.35,  tgt: 0.90, dir: "higher" },
  { name: "Idle Resource Rate",       desc: "% compute below 5% utilisation",        cur: 0.18,  tgt: 0.05, dir: "lower" },
  { name: "Unit-Cost Trend",          desc: "Cost per txn, YoY change",              cur: -0.04, tgt: -0.10, dir: "lower" },
];
export const MATURITY_TARGET = 8;

export const EFFORT_WEIGHT = { L: 1, M: 2, H: 3 } as const;

// Carbon intensity: estimated kg CO2e per $ of cloud spend, by host provider.
export const CARBON_INTENSITY: Record<string, number> = {
  AWS: 0.32, Azure: 0.28, GCP: 0.18, Hybrid: 0.55, "On-Premise": 0.80, SaaS: 0.22,
};

// ─── Pure calculation helpers ───────────────────────────────────────────────
export const tco = (p: TcoProduct) => p.cloud + p.lic + p.sup + p.ppl + p.onp + p.hid;
export const totalTco = (ps: TcoProduct[]) => ps.reduce((s, p) => s + tco(p), 0);
export const catTotal = (ps: TcoProduct[], k: CatKey) => ps.reduce((s, p) => s + p[k], 0);

export const leverScore = (l: Lever) => (l.saving * l.conf) / EFFORT_WEIGHT[l.effort];
export const leverPriority = (l: Lever): "P1" | "P2" | "P3" => {
  const s = leverScore(l);
  return s > 100000 ? "P1" : s > 30000 ? "P2" : "P3";
};

export function maturityOnTarget(kpis: Kpi[]): number {
  return kpis.filter(k => (k.dir === "higher" ? k.cur >= k.tgt * 0.92 : k.cur <= k.tgt * 1.15)).length;
}

export interface ProjectionResult {
  years: number[];
  yearsOpt: number[];
  nomBase: number;
  npvBase: number;
  nomOpt: number;
  npvOpt: number;
  commitTotal: number;
}

export function project(
  products: TcoProduct[],
  yoy: Record<CatKey, number>,
  wacc: number,
  committedSavings: number,
): ProjectionResult {
  const years = [0, 0, 0];
  let nomBase = 0, npvBase = 0;
  CATS.forEach(({ key }) => {
    const y1 = catTotal(products, key);
    const y2 = y1 * (1 + yoy[key]);
    const y3 = y2 * (1 + yoy[key]);
    years[0] += y1; years[1] += y2; years[2] += y3;
    nomBase += y1 + y2 + y3;
    npvBase += y1 + y2 / (1 + wacc) + y3 / (1 + wacc) ** 2;
  });
  const yearsOpt = [years[0], years[1] - committedSavings, years[2] - committedSavings];
  const nomOpt = yearsOpt[0] + yearsOpt[1] + yearsOpt[2];
  const npvOpt = yearsOpt[0] + yearsOpt[1] / (1 + wacc) + yearsOpt[2] / (1 + wacc) ** 2;
  return { years, yearsOpt, nomBase, npvBase, nomOpt, npvOpt, commitTotal: committedSavings };
}

/** Estimated annual tonnes CO2e from cloud + on-prem spend, weighted by host. */
export function carbonEstimate(products: TcoProduct[]): number {
  let kg = 0;
  for (const p of products) {
    const intensity = CARBON_INTENSITY[p.host] ?? 0.3;
    kg += (p.cloud + p.onp) * intensity;
  }
  return kg / 1000; // tonnes
}

/** Industry benchmark ratios (share of TCO) for a healthy cloud-native portfolio. */
export const BENCHMARKS: { key: CatKey; label: string; target: number }[] = [
  { key: "cloud", label: "Cloud",   target: 0.30 },
  { key: "lic",   label: "License", target: 0.12 },
  { key: "sup",   label: "Support", target: 0.18 },
  { key: "ppl",   label: "People",  target: 0.30 },
  { key: "onp",   label: "On-Prem", target: 0.05 },
  { key: "hid",   label: "Hidden",  target: 0.05 },
];

// ─── Budget vs Actual + anomaly detection ───────────────────────────────────
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface MonthPoint {
  month: string;
  budget: number;
  actual: number;
  variance: number;   // actual - budget
  z: number;          // z-score of actual vs series
  anomaly: boolean;
}

// Deterministic pseudo-random in [0,1) from an integer seed (mulberry32).
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Derive a deterministic 12-month budget-vs-actual series for the cloud-spend
 * portion of the portfolio, with statistical anomaly flags (|z| ≥ 2 or
 * actual ≥ 20% over budget). Stable across renders for a given product set.
 */
export function monthlySeries(products: TcoProduct[]): { points: MonthPoint[]; anomalies: number } {
  const annualCloud = catTotal(products, "cloud");
  const monthlyBudget = annualCloud / 12;
  const seed = hash(products.map(p => p.id).join("|")) || 1;
  const rand = rng(seed);

  // raw actuals with seasonality + noise + a couple of injected spikes
  const raw = MONTHS.map((_, i) => {
    const seasonal = 1 + 0.06 * Math.sin((i / 12) * Math.PI * 2);
    const noise = 0.9 + rand() * 0.22;
    let v = monthlyBudget * seasonal * noise;
    if (rand() > 0.86) v *= 1.25 + rand() * 0.25; // occasional spike
    return v;
  });
  const mean = raw.reduce((s, v) => s + v, 0) / raw.length;
  const sd = Math.sqrt(raw.reduce((s, v) => s + (v - mean) ** 2, 0) / raw.length) || 1;

  const points: MonthPoint[] = raw.map((actual, i) => {
    const z = (actual - mean) / sd;
    const variance = actual - monthlyBudget;
    const anomaly = Math.abs(z) >= 2 || actual >= monthlyBudget * 1.2;
    return { month: MONTHS[i], budget: Math.round(monthlyBudget), actual: Math.round(actual), variance: Math.round(variance), z: +z.toFixed(2), anomaly };
  });
  return { points, anomalies: points.filter(p => p.anomaly).length };
}

export interface TreeNode { name: string; size: number; bu: string; host: string; }
export function treemapData(products: TcoProduct[]): TreeNode[] {
  return products.map(p => ({ name: p.name, size: tco(p), bu: p.bu, host: p.host }));
}

/**
 * Build a compact, model-friendly snapshot of the portfolio for AI prompts.
 */
export function buildAiSnapshot(products: TcoProduct[], kpis: Kpi[], levers: Lever[]) {
  const total = totalTco(products);
  return {
    annualTco: total,
    products: products.map(p => ({
      name: p.name, bu: p.bu, host: p.host, stage: p.stage, tier: p.tier,
      tco: tco(p), costPerUser: p.users ? tco(p) / p.users : 0,
      pillars: { cloud: p.cloud, license: p.lic, support: p.sup, people: p.ppl, onprem: p.onp, hidden: p.hid },
    })),
    pillarShares: CATS.map(c => ({ pillar: c.label, share: total ? catTotal(products, c.key) / total : 0 })),
    maturity: { onTarget: maturityOnTarget(kpis), of: MATURITY_TARGET, kpis: kpis.map(k => ({ name: k.name, current: k.cur, target: k.tgt })) },
    levers: levers.map(l => ({ name: l.name, product: l.product, saving: l.saving, effort: l.effort, confidence: l.conf, priority: leverPriority(l) })),
    totalRecoverable: levers.reduce((s, l) => s + l.saving, 0),
    carbonTonnes: carbonEstimate(products),
  };
}
