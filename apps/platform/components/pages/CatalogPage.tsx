"use client";
import { useState, useEffect } from "react";

interface Param { name: string; type: string; required?: boolean; options?: string[]; default?: unknown }
interface Template { id: string; name: string; description: string; provider: string; params: Param[] }
interface Score { score: number; grade: string }
interface Entry { id: string; name: string; kind: string; owner: string; tier: string; scoreJson: string }

const gradeColor = (g: string) => g === "A" ? "badge-green" : g === "B" ? "badge-blue" : g === "C" ? "badge-yellow" : "badge-red";

export default function CatalogPage() {
  const [tab, setTab] = useState<"catalog" | "templates">("catalog");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Template | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string>("");

  const load = () => {
    Promise.all([
      fetch("/api/catalog/entities").then(r => r.json()).catch(() => ({})),
      fetch("/api/catalog/templates").then(r => r.json()).catch(() => ({})),
    ]).then(([e, t]) => { if (e.ok) setEntries(e.entries ?? []); if (t.ok) setTemplates(t.templates ?? []); }).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const scaffold = async () => {
    if (!selected) return;
    setResult("Scaffolding…");
    const res = await fetch("/api/catalog/scaffold", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: selected.id, params: form, createStack: true }),
    });
    const d = await res.json();
    setResult(d.ok ? `✓ Generated ${d.files?.length ?? 0} file(s)${d.stackId ? ` — IaC Stack ${d.stackId.slice(0, 8)} created` : ""}` : `✗ ${d.errors?.join(", ") || d.error || "Failed"}`);
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black text-white">Service Catalog &amp; Golden Paths</h1>
          <p className="text-xs text-slate-500 mt-1">Self-service software catalog with maturity scorecards, and golden-path templates that scaffold compliant infrastructure.</p>
        </div>
        <div className="flex gap-1 bg-white/5 rounded-lg p-1">
          {(["catalog", "templates"] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md ${tab === t ? "bg-white/10 text-white" : "text-slate-500"}`}>
              {t === "catalog" ? "Catalog" : "Golden Paths"}
            </button>
          ))}
        </div>
      </div>

      {tab === "catalog" ? (
        <div className="card rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-white/5"><p className="text-sm font-semibold text-white">Registered Services</p></div>
          {loading ? <p className="text-xs text-slate-500 px-5 py-6">Loading…</p>
            : entries.length === 0 ? <p className="text-xs text-slate-500 px-5 py-6">No services registered yet. Register via API <span className="font-mono">POST /api/catalog/entities</span>.</p>
            : (
            <table className="w-full">
              <thead><tr className="border-b border-white/5">{["Service", "Kind", "Owner", "Tier", "Maturity"].map(h => <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>)}</tr></thead>
              <tbody>
                {entries.map(e => {
                  const s: Score = (() => { try { return JSON.parse(e.scoreJson); } catch { return { score: 0, grade: "F" }; } })();
                  return (
                    <tr key={e.id} className="border-b border-white/4 table-row">
                      <td className="px-5 py-3 text-xs font-semibold text-white">{e.name}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{e.kind}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{e.owner || "—"}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">T{e.tier}</td>
                      <td className="px-5 py-3"><span className={gradeColor(s.grade)}>{s.grade} · {s.score}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="flex flex-col gap-3">
            {templates.map(t => (
              <button key={t.id} onClick={() => { setSelected(t); setForm({}); setResult(""); }}
                className={`card rounded-lg px-5 py-4 text-left ${selected?.id === t.id ? "ring-1 ring-purple-500" : ""}`}>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-white">{t.name}</p>
                  <span className="badge-blue">{t.provider}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">{t.description}</p>
              </button>
            ))}
          </div>
          <div className="card rounded-lg px-5 py-4">
            {!selected ? <p className="text-xs text-slate-500">Select a golden path to scaffold.</p> : (
              <div className="flex flex-col gap-3">
                <p className="text-sm font-semibold text-white">{selected.name}</p>
                {selected.params.map(p => (
                  <label key={p.name} className="flex flex-col gap-1">
                    <span className="text-xs text-slate-500">{p.name}{p.required ? " *" : ""}</span>
                    {p.type === "enum" ? (
                      <select className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white"
                        value={form[p.name] ?? String(p.default ?? "")} onChange={e => setForm({ ...form, [p.name]: e.target.value })}>
                        {(p.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input className="bg-navy-900 border border-white/10 rounded px-3 py-2 text-xs text-white"
                        value={form[p.name] ?? ""} onChange={e => setForm({ ...form, [p.name]: e.target.value })} placeholder={p.type} />
                    )}
                  </label>
                ))}
                <button onClick={scaffold} className="mt-2 px-4 py-2 rounded text-xs font-semibold text-white" style={{ background: "#7C3AED" }}>
                  Scaffold &amp; create stack
                </button>
                {result && <p className="text-xs mt-1 text-slate-300">{result}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
