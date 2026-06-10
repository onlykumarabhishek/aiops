"use client";
import { useState, useEffect } from "react";

interface Member { id: string; name: string; email: string; role: string; createdAt: string }
interface OrgData {
  org: string; role: string; members: Member[];
  roleCounts?: Record<string, number>;
  resources?: { accounts?: number; openIncidents?: number; stacks?: number; budgets?: number };
  note?: string;
}

const roleBadge = (r: string) => r === "admin" ? "badge-red" : r === "developer" ? "badge-blue" : "badge-green";

export default function OrgPage() {
  const [data, setData] = useState<OrgData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/org").then(r => r.json()).then(d => { if (d.ok) setData(d); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const res = data?.resources ?? {};
  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-black text-white">Organization &amp; Team</h1>
        <p className="text-xs text-slate-500 mt-1">
          Tenancy is org-scoped: members of <span className="text-blue-400 font-mono">{data?.org || "—"}</span> share the organization&apos;s cloud accounts, incidents, stacks and budgets.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Organization", value: loading ? "—" : (data?.org || "Not set") },
          { label: "Members", value: loading ? "—" : String(data?.members.length ?? 0) },
          { label: "Cloud Accounts", value: loading ? "—" : String(res.accounts ?? 0) },
          { label: "Open Incidents", value: loading ? "—" : String(res.openIncidents ?? 0) },
          { label: "IaC Stacks", value: loading ? "—" : String(res.stacks ?? 0) },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white truncate">{s.value}</p>
          </div>
        ))}
      </div>

      {data?.note && <div className="card rounded-lg px-5 py-4 text-xs text-yellow-400/80">{data.note}</div>}

      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">Team Members</p>
          {data?.roleCounts && (
            <div className="flex gap-2">
              {Object.entries(data.roleCounts).map(([r, n]) => (
                <span key={r} className={roleBadge(r)}>{r}: {n}</span>
              ))}
            </div>
          )}
        </div>
        {loading ? (
          <p className="text-xs text-slate-500 px-5 py-6">Loading…</p>
        ) : (data?.members.length ?? 0) === 0 ? (
          <p className="text-xs text-slate-500 px-5 py-6">No members visible. Set an organization on your account to enable team sharing.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Name", "Email", "Role", "Joined"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data!.members.map(m => (
                <tr key={m.id} className="border-b border-white/4 table-row">
                  <td className="px-5 py-3 text-xs font-semibold text-white">{m.name}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{m.email}</td>
                  <td className="px-5 py-3"><span className={roleBadge(m.role)}>{m.role}</span></td>
                  <td className="px-5 py-3 text-xs text-slate-500">{new Date(m.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-slate-600">
        Your role: <span className={roleBadge(data?.role ?? "viewer")}>{data?.role ?? "viewer"}</span>
        {data?.role === "admin" ? " — you can manage members in User Management." : " — contact an org admin to change roles."}
      </p>
    </div>
  );
}
