"use client";
import { useState } from "react";
import { Sparkles, Send, Loader2, FileText, ListChecks, MessageSquare, AlertCircle, type LucideIcon } from "lucide-react";
import type { TcoProduct, Kpi, Lever } from "@/lib/tco";
import { Card } from "./ui";

type Mode = "summary" | "recommendations" | "qa";

export default function InsightsTab({ products, kpis, levers, currency }: {
  products: TcoProduct[]; kpis: Kpi[]; levers: Lever[]; currency: string;
}) {
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>("summary");
  const [text, setText] = useState("");
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");

  const run = async (m: Mode, q?: string) => {
    setLoading(true); setError(""); setMode(m);
    try {
      const res = await fetch("/api/tco/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: m, question: q, currency, products, kpis, levers }),
      });
      const d = await res.json();
      if (!d.ok) { setError(typeof d.error === "string" ? d.error : "Request failed"); return; }
      setText(d.text ?? ""); setAiEnabled(d.aiEnabled);
    } catch {
      setError("Network error contacting insights service.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <ActionCard icon={FileText} title="Executive summary" desc="Board-ready narrative of the portfolio" active={mode === "summary"} onClick={() => run("summary")} />
        <ActionCard icon={ListChecks} title="Prioritised recommendations" desc="Top 5 actions with 30-60-90 sequencing" active={mode === "recommendations"} onClick={() => run("recommendations")} />
        <ActionCard icon={MessageSquare} title="Ask a question" desc="Natural-language Q&A over your TCO data" active={mode === "qa"} onClick={() => setMode("qa")} />
      </div>

      {mode === "qa" && (
        <Card>
          <div className="flex items-center gap-2">
            <input value={question} onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && question.trim()) run("qa", question.trim()); }}
              placeholder="e.g. Which product has the worst cost-per-transaction and why?"
              className="flex-1 bg-navy-800 border border-white/10 text-xs text-slate-200 rounded-lg px-3 py-2.5 outline-none focus:border-expleo-red/40" />
            <button disabled={!question.trim() || loading} onClick={() => run("qa", question.trim())}
              className="flex items-center gap-1.5 text-xs font-semibold text-white rounded-lg px-4 py-2.5 disabled:opacity-50" style={{ background: "#7C3AED" }}>
              {loading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Ask
            </button>
          </div>
        </Card>
      )}

      <Card title="Insight"
        action={<span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider"
          style={{ color: aiEnabled === false ? "#fbbf24" : "#2dd4bf" }}>
          <Sparkles size={11} /> {aiEnabled === false ? "Heuristic" : "AI"}
        </span>}>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-400 py-8 justify-center">
            <Loader2 size={16} className="animate-spin" /> Analysing portfolio…
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 text-sm text-red-400 py-6"><AlertCircle size={15} /> {error}</div>
        ) : text ? (
          <div className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">{text}</div>
        ) : (
          <p className="text-sm text-slate-500 py-6">Choose an action above to generate insight from the live portfolio data.</p>
        )}
        {aiEnabled === false && text && (
          <p className="text-[11px] text-slate-600 mt-4 pt-3 border-t border-white/5">
            Set <span className="font-mono">OPENAI_API_KEY</span> in the environment to enable AI-authored analysis. The above is a deterministic fallback.
          </p>
        )}
      </Card>
    </div>
  );
}

function ActionCard({ icon: Icon, title, desc, active, onClick }: {
  icon: LucideIcon; title: string; desc: string; active: boolean; onClick: () => void;
}) {
  return (
    <button onClick={onClick}
      className={`text-left rounded-xl border p-4 transition-colors ${active ? "border-expleo-red/50 bg-expleo-red/5" : "border-white/8 bg-navy-900 hover:border-white/20"}`}>
      <Icon size={18} className={active ? "text-expleo-red" : "text-slate-400"} />
      <p className="text-sm font-semibold text-white mt-2">{title}</p>
      <p className="text-xs text-slate-500 mt-0.5">{desc}</p>
    </button>
  );
}
