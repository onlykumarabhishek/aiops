import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getOpenAI, isAiEnabled, CHAT_MODEL } from "@/lib/ai";
import {
  buildAiSnapshot, SEED_KPIS, SEED_LEVERS, leverPriority,
  type TcoProduct, type Kpi, type Lever, totalTco, carbonEstimate, CATS, catTotal,
} from "@/lib/tco";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ProductInput = z.object({
  id: z.string(), name: z.string(), bu: z.string(), owner: z.string(), tier: z.string(),
  host: z.string(), stage: z.string(), users: z.number(), txn: z.number(),
  cloud: z.number(), lic: z.number(), sup: z.number(), ppl: z.number(), onp: z.number(), hid: z.number(),
});

const InsightSchema = z.object({
  mode:     z.enum(["summary", "recommendations", "qa"]).default("summary"),
  question: z.string().max(500).optional(),
  currency: z.string().max(8).default("USD"),
  products: z.array(ProductInput).min(1),
  kpis:     z.array(z.object({ name: z.string(), desc: z.string(), cur: z.number(), tgt: z.number(), dir: z.enum(["higher", "lower"]) })).optional(),
  levers:   z.array(z.object({ id: z.string(), name: z.string(), product: z.string(), category: z.string(), saving: z.number(), effort: z.enum(["L", "M", "H"]), conf: z.number() })).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = (session as { user?: { id?: string } } | null)?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const parsed = InsightSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { mode, question, currency } = parsed.data;
  const products = parsed.data.products as TcoProduct[];
  const kpis = (parsed.data.kpis ?? SEED_KPIS) as Kpi[];
  const levers = (parsed.data.levers ?? SEED_LEVERS) as Lever[];

  const snapshot = buildAiSnapshot(products, kpis, levers);

  if (!isAiEnabled()) {
    return NextResponse.json({ ok: true, aiEnabled: false, ...heuristic(mode, products, levers, currency, question) });
  }

  try {
    const openai = getOpenAI();
    const sys =
      "You are a senior FinOps and cloud-economics advisor at Expleo. You analyse a portfolio's " +
      "Total Cost of Ownership (TCO) snapshot and produce sharp, board-ready insight. Be specific, " +
      "quantify in the given currency, and never invent numbers not derivable from the snapshot. " +
      `Currency symbol context: ${currency}.`;

    let userPrompt: string;
    if (mode === "qa") {
      userPrompt =
        `Answer the CFO's question using ONLY this TCO snapshot.\n\nQUESTION: ${question ?? "Summarise the portfolio."}\n\n` +
        `SNAPSHOT:\n${JSON.stringify(snapshot)}`;
    } else if (mode === "recommendations") {
      userPrompt =
        "From this snapshot, return the 5 highest-impact cost actions. For each: a title, the rough annual " +
        "saving, effort (Low/Med/High), confidence, and a one-line rationale. End with a 30-60-90 day sequencing note.\n\n" +
        `SNAPSHOT:\n${JSON.stringify(snapshot)}`;
    } else {
      userPrompt =
        "Write a concise executive summary (max ~180 words) of this cloud TCO portfolio for a CFO: total spend, " +
        "the biggest cost concentrations, maturity gaps, the headline savings opportunity, and the single most " +
        "urgent action. Use short paragraphs, no markdown headings.\n\n" +
        `SNAPSHOT:\n${JSON.stringify(snapshot)}`;
    }

    const res = await openai.chat.completions.create({
      model: CHAT_MODEL,
      messages: [{ role: "system", content: sys }, { role: "user", content: userPrompt }],
      temperature: 0.3,
      max_tokens: 700,
    });
    const text = res.choices[0]?.message?.content?.trim() ?? "";
    return NextResponse.json({ ok: true, aiEnabled: true, mode, text });
  } catch (err) {
    console.error("[tco/insights] LLM failed:", (err as Error).message);
    return NextResponse.json({ ok: true, aiEnabled: false, ...heuristic(mode, products, levers, currency, question) });
  }
}

// ── Deterministic fallback so the feature works without an API key ──
function heuristic(
  mode: string, products: TcoProduct[], levers: Lever[], currency: string, question?: string,
): { mode: string; text: string } {
  const sym = ({ USD: "$", EUR: "€", GBP: "£", INR: "₹" } as Record<string, string>)[currency] ?? "$";
  const m = (v: number) => `${sym}${(v / 1e6).toFixed(2)}M`;
  const total = totalTco(products);
  const recoverable = levers.reduce((s, l) => s + l.saving, 0);
  const sorted = [...products].sort((a, b) => (b.cloud + b.lic + b.sup + b.ppl + b.onp + b.hid) - (a.cloud + a.lic + a.sup + a.ppl + a.onp + a.hid));
  const top = sorted[0];
  const topTco = top ? top.cloud + top.lic + top.sup + top.ppl + top.onp + top.hid : 0;
  const biggestPillar = [...CATS].sort((a, b) => catTotal(products, b.key) - catTotal(products, a.key))[0];
  const carbon = carbonEstimate(products);

  if (mode === "recommendations") {
    const ranked = [...levers].sort((a, b) => b.saving - a.saving).slice(0, 5);
    const lines = ranked.map((l, i) =>
      `${i + 1}. ${l.name} — ~${m(l.saving)}/yr · ${l.effort === "L" ? "Low" : l.effort === "M" ? "Med" : "High"} effort · ${(l.conf * 100).toFixed(0)}% confidence · priority ${leverPriority(l)}`);
    return { mode, text: `Top cost actions (heuristic — set OPENAI_API_KEY for AI-authored analysis):\n\n${lines.join("\n")}\n\nSequencing: land the Low-effort / high-confidence levers in the first 30 days, scope the medium-effort items by day 60, and stage the structural changes (ERP / decommission) for day 90+.` };
  }
  if (mode === "qa") {
    return { mode, text: `AI is not configured, so here is a data answer to "${question ?? ""}":\nAnnual TCO is ${m(total)} across ${products.length} products. The largest is ${top?.name ?? "—"} at ${m(topTco)} (${total ? ((topTco / total) * 100).toFixed(1) : "0"}%). The biggest cost pillar is ${biggestPillar?.label}. Identified recoverable savings total ${m(recoverable)} (${total ? ((recoverable / total) * 100).toFixed(1) : "0"}% of TCO).` };
  }
  return { mode, text: `Annual cloud TCO stands at ${m(total)} across ${products.length} products. Spend concentrates in ${top?.name ?? "the largest product"} (${m(topTco)}, ${total ? ((topTco / total) * 100).toFixed(1) : "0"}% of the portfolio) and in the ${biggestPillar?.label} pillar. Identified savings of ${m(recoverable)} (${total ? ((recoverable / total) * 100).toFixed(1) : "0"}% of TCO) are available across ${levers.length} levers, with the decommissioning and licensing moves carrying the most value. Estimated annual footprint is ~${carbon.toFixed(0)} tCO2e. Most urgent action: commit the high-confidence, low-effort levers now to bend the 3-year curve. (Heuristic summary — configure OPENAI_API_KEY for AI-authored narrative.)` };
}
