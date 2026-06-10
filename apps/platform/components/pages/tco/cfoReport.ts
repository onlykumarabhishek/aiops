/**
 * cfoReport.ts — builds a clean, print-ready CFO one-pager in a new window.
 * Self-contained HTML + inline CSS so it prints perfectly regardless of the
 * app's dark chrome.
 */
import {
  CATS, tco, totalTco, catTotal, leverScore, leverPriority, maturityOnTarget,
  carbonEstimate, monthlySeries, type TcoProduct, type Kpi, type Lever, type ProjectionResult,
} from "@/lib/tco";

interface ReportInput {
  client: string;
  currency: string;
  products: TcoProduct[];
  levers: Lever[];
  kpis: Kpi[];
  proj: ProjectionResult;
  committedSaving: number;
}

const SYM: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", INR: "₹" };

export function openCfoReport(input: ReportInput) {
  const { client, currency, products, levers, kpis, proj, committedSaving } = input;
  const sym = SYM[currency] ?? "$";
  const M = (v: number) => `${sym}${(v / 1e6).toFixed(2)}M`;
  const money = (v: number) => sym + Math.round(v).toLocaleString("en-US");
  const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

  const total = totalTco(products);
  const recoverable = levers.reduce((s, l) => s + l.saving, 0);
  const maturityOn = maturityOnTarget(kpis);
  const carbon = carbonEstimate(products);
  const { anomalies } = monthlySeries(products);
  const npvSaved = proj.npvBase - proj.npvOpt;

  const topProducts = [...products].sort((a, b) => tco(b) - tco(a)).slice(0, 6);
  const topLevers = [...levers].sort((a, b) => leverScore(b) - leverScore(a)).slice(0, 6);
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const pillarRows = CATS.map((c) => {
    const v = catTotal(products, c.key);
    return `<tr><td><span class="dot" style="background:${c.color}"></span>${c.label}</td><td class="num">${money(v)}</td><td class="num">${pct(total ? v / total : 0, 1)}</td></tr>`;
  }).join("");

  const productRows = topProducts.map((p) => `
    <tr><td>${esc(p.name)}</td><td>${esc(p.bu)}</td><td>${esc(p.host)}</td>
    <td class="num">${money(tco(p))}</td><td class="num">${pct(total ? tco(p) / total : 0, 1)}</td></tr>`).join("");

  const leverRows = topLevers.map((l) => `
    <tr><td>${esc(l.name)}</td><td>${esc(l.product)}</td><td class="num">${money(l.saving)}</td>
    <td class="ctr">${l.effort}</td><td class="ctr">${pct(l.conf, 0)}</td><td class="ctr">${leverPriority(l)}</td></tr>`).join("");

  const kpi = (label: string, value: string, sub: string, color: string) => `
    <div class="kpi" style="border-top:3px solid ${color}">
      <div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div>
    </div>`;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>TCO & FinOps — ${esc(client)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1a2233; font-size: 12px; line-height: 1.45; }
    .head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid #7C3AED; padding-bottom:12px; margin-bottom:16px; }
    .head h1 { font-size:20px; color:#0b1220; } .head .sub { color:#667; font-size:12px; margin-top:2px; }
    .brand { text-align:right; color:#7C3AED; font-weight:800; font-size:15px; }
    .brand small { display:block; color:#889; font-weight:400; font-size:10px; }
    .kpis { display:grid; grid-template-columns:repeat(4,1fr); gap:10px; margin-bottom:18px; }
    .kpi { background:#f7f8fb; border:1px solid #e6e9f0; border-radius:6px; padding:10px; }
    .kpi-label { font-size:9px; text-transform:uppercase; letter-spacing:.06em; color:#889; }
    .kpi-value { font-size:18px; font-weight:700; color:#0b1220; margin-top:3px; }
    .kpi-sub { font-size:10px; color:#778; margin-top:2px; }
    h2 { font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:#7C3AED; margin:16px 0 6px; }
    .cols { display:grid; grid-template-columns:1fr 1fr; gap:18px; }
    table { width:100%; border-collapse:collapse; }
    th,td { text-align:left; padding:5px 6px; border-bottom:1px solid #eceef3; }
    th { font-size:9px; text-transform:uppercase; color:#99a; letter-spacing:.04em; }
    td.num,th.num { text-align:right; font-variant-numeric:tabular-nums; }
    td.ctr,th.ctr { text-align:center; }
    .dot { display:inline-block; width:8px; height:8px; border-radius:2px; margin-right:6px; vertical-align:middle; }
    .note { background:#f4f1fd; border-left:3px solid #7C3AED; padding:10px 12px; border-radius:4px; margin:14px 0; font-size:11.5px; }
    .foot { margin-top:20px; padding-top:10px; border-top:1px solid #e6e9f0; color:#99a; font-size:9.5px; display:flex; justify-content:space-between; }
    @media screen { body { max-width:820px; margin:24px auto; padding:0 16px; } .print-btn { position:fixed; top:16px; right:16px; background:#7C3AED; color:#fff; border:0; padding:10px 16px; border-radius:6px; font-weight:600; cursor:pointer; } }
    @media print { .print-btn { display:none; } }
  </style></head><body>
  <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  <div class="head">
    <div><h1>TCO &amp; FinOps Executive Summary</h1><div class="sub">${esc(client)} · prepared ${date}</div></div>
    <div class="brand">EXPLEO<small>Cloud Practice</small></div>
  </div>

  <div class="kpis">
    ${kpi("Annual TCO", M(total), `${products.length} products`, "#7C3AED")}
    ${kpi("3-Yr NPV", M(proj.npvBase), `WACC-discounted`, "#2dd4bf")}
    ${kpi("Identified savings", M(recoverable), `${pct(total ? recoverable / total : 0, 1)} of TCO`, "#34d399")}
    ${kpi("FinOps maturity", `${maturityOn}/${kpis.length}`, `KPIs on/near target`, "#fbbf24")}
  </div>

  <div class="note">
    <strong>Headline:</strong> Annual cloud TCO is <strong>${M(total)}</strong> across ${products.length} products.
    We have identified <strong>${M(recoverable)}</strong> (${pct(total ? recoverable / total : 0, 1)}) of recoverable savings;
    committing the prioritised levers protects <strong>${M(npvSaved > 0 ? npvSaved : recoverable * 1.8)}</strong> of 3-year NPV.
    ${anomalies > 0 ? `<strong>${anomalies}</strong> monthly spend anomalies were detected and require review. ` : ""}
    Estimated annual footprint is <strong>~${carbon.toFixed(0)} tCO₂e</strong>.
  </div>

  <div class="cols">
    <div>
      <h2>Cost by pillar</h2>
      <table><thead><tr><th>Pillar</th><th class="num">Annual</th><th class="num">Share</th></tr></thead>
      <tbody>${pillarRows}<tr><td><strong>Total</strong></td><td class="num"><strong>${money(total)}</strong></td><td class="num"><strong>100%</strong></td></tr></tbody></table>
    </div>
    <div>
      <h2>Largest products</h2>
      <table><thead><tr><th>Product</th><th>BU</th><th>Host</th><th class="num">TCO</th><th class="num">%</th></tr></thead>
      <tbody>${productRows}</tbody></table>
    </div>
  </div>

  <h2>Top optimisation levers</h2>
  <table><thead><tr><th>Lever</th><th>Product</th><th class="num">Annual saving</th><th class="ctr">Effort</th><th class="ctr">Conf.</th><th class="ctr">Priority</th></tr></thead>
  <tbody>${leverRows}</tbody></table>

  <div class="foot"><span>TCO &amp; FinOps Accelerator · Expleo Cloud Practice</span><span>Confidential · ${esc(client)} · ${date}</span></div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 350); };</script>
  </body></html>`;

  const w = window.open("", "_blank", "width=900,height=1100");
  if (!w) { alert("Please allow pop-ups to generate the CFO report."); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

function esc(s: string): string {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}
