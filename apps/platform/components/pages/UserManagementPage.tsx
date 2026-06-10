"use client";
import { useState, useEffect, useCallback } from "react";
import { Users, Shield, Edit2, Trash2, Loader, CheckCircle, Plus } from "lucide-react";
import { safeFetch } from "@/lib/safeFetch";
import { useSession } from "next-auth/react";
import Modal, { ConfirmDialog } from "@/components/Modal";

interface User {
  id: string;
  name: string;
  email: string;
  role: "admin" | "developer" | "viewer";
  org: string;
  createdAt: string;
}

const ROLE_CONFIG = {
  admin:     { label: "Admin",     color: "text-red-400",    bg: "bg-red-400/10",    desc: "Full access — manage users, accounts, and all resources" },
  developer: { label: "Developer", color: "text-blue-400",   bg: "bg-blue-400/10",   desc: "Can deploy, manage resources, view billing. Cannot manage users." },
  viewer:    { label: "Viewer",    color: "text-slate-400",  bg: "bg-slate-400/10",  desc: "Read-only access to dashboards and monitoring." },
};

export default function UserManagementPage() {
  const { data: session } = useSession();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editRole, setEditRole] = useState<User["role"]>("viewer");
  const [saving, setSaving] = useState(false);
  const [deleteUser, setDeleteUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  const currentUserId = (session?.user as { id?: string })?.id;
  const currentRole   = (session?.user as { role?: string })?.role ?? "viewer";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await safeFetch<{ ok: boolean; users: User[] }>("/api/users");
      if (data.ok) setUsers(data.users);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveRole() {
    if (!editUser) return;
    setSaving(true);
    try {
      const data = await safeFetch<{ ok: boolean; user: User }>("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: editUser.id, role: editRole }),
      });
      if (data.ok) {
        setUsers(u => u.map(usr => usr.id === editUser.id ? { ...usr, role: editRole } : usr));
        setEditUser(null);
      }
    } catch (_e) { /* silently ignore */ }
    setSaving(false);
  }

  async function confirmDelete() {
    if (!deleteUser) return;
    await fetch("/api/users", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: deleteUser.id }),
    });
    setUsers(u => u.filter(usr => usr.id !== deleteUser.id));
    setDeleteUser(null);
  }

  if (currentRole !== "admin") {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <div className="text-center">
          <Shield size={40} className="text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-500">Admin access required</p>
          <p className="text-xs text-slate-700 mt-1">Contact your administrator to manage users.</p>
        </div>
      </div>
    );
  }

  const roleBreakdown = Object.keys(ROLE_CONFIG).map(r => ({
    role: r as User["role"],
    count: users.filter(u => u.role === r).length,
  }));

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users size={18} className="text-gold-500" /> User Management
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">Manage team members and role-based access control</p>
        </div>
      </div>

      {/* Role breakdown */}
      <div className="grid grid-cols-3 gap-4">
        {roleBreakdown.map(({ role, count }) => {
          const cfg = ROLE_CONFIG[role];
          return (
            <div key={role} className="stat-card">
              <p className="text-xs text-slate-600 mb-1 capitalize">{cfg.label}s</p>
              <p className={`text-xl font-black ${cfg.color}`}>{count}</p>
              <p className="text-xs text-slate-700 mt-1 leading-relaxed">{cfg.desc}</p>
            </div>
          );
        })}
      </div>

      {/* Role definitions */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5">
          <p className="text-sm font-semibold text-white">Role Permissions Matrix</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                <th className="text-left text-xs text-slate-600 font-semibold px-5 py-3">Permission</th>
                {(["admin", "developer", "viewer"] as const).map(r => (
                  <th key={r} className={`text-center text-xs font-semibold px-4 py-3 ${ROLE_CONFIG[r].color}`}>{ROLE_CONFIG[r].label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ["View dashboards & monitoring", true, true, true],
                ["Manage cloud accounts",        true, true, false],
                ["Deploy & manage resources",    true, true, false],
                ["Manage IaC templates",         true, true, false],
                ["Manage healing rules",         true, true, false],
                ["Manage alert webhooks",        true, true, false],
                ["View billing",                 true, true, true],
                ["Manage budgets",               true, false, false],
                ["Manage users & roles",         true, false, false],
                ["View audit logs",              true, true, false],
                ["Export compliance reports",    true, true, false],
              ].map(([label, admin, dev, viewer]) => (
                <tr key={String(label)} className="border-b border-white/4 last:border-0">
                  <td className="px-5 py-2.5 text-xs text-slate-400">{label as string}</td>
                  {[admin, dev, viewer].map((has, i) => (
                    <td key={i} className="px-4 py-2.5 text-center">
                      {has
                        ? <CheckCircle size={13} className="text-green-400 mx-auto" />
                        : <span className="text-slate-700 text-lg leading-none">—</span>
                      }
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">Team Members</p>
          <span className="text-xs text-slate-600">{users.length} user{users.length !== 1 ? "s" : ""}</span>
        </div>

        {error ? (
          <p className="px-5 py-4 text-xs text-red-400">{error}</p>
        ) : loading ? (
          <div className="flex items-center gap-2 text-slate-600 text-sm px-5 py-4">
            <Loader size={14} className="animate-spin" /> Loading…
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {["Name", "Email", "Role", "Joined", "Actions"].map(h => (
                  <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const cfg = ROLE_CONFIG[u.role];
                const isMe = u.id === currentUserId;
                return (
                  <tr key={u.id} className="border-b border-white/4 last:border-0 hover:bg-white/2 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-gold-500/10 border border-gold-500/20 flex items-center justify-center text-xs font-bold text-gold-400">
                          {u.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-xs font-semibold text-white">{u.name}</span>
                        {isMe && <span className="text-xs text-slate-600">(you)</span>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{u.email}</td>
                    <td className="px-5 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded font-semibold ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{new Date(u.createdAt).toLocaleDateString()}</td>
                    <td className="px-5 py-3">
                      {!isMe && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => { setEditUser(u); setEditRole(u.role); }}
                            className="p-1.5 rounded hover:bg-white/6 text-slate-600 hover:text-blue-400 transition-colors"
                            title="Edit role"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            onClick={() => setDeleteUser(u)}
                            className="p-1.5 rounded hover:bg-white/6 text-slate-600 hover:text-red-400 transition-colors"
                            title="Remove user"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Edit role modal */}
      <Modal open={!!editUser} onClose={() => setEditUser(null)} title={`Edit Role — ${editUser?.name}`}>
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-xs text-slate-500 mb-2">Assign Role</label>
            {(["admin", "developer", "viewer"] as const).map(r => {
              const cfg = ROLE_CONFIG[r];
              return (
                <label key={r} className={`flex items-start gap-3 p-3 rounded cursor-pointer mb-2 border transition-colors ${editRole === r ? `border-${cfg.color.split("-")[1]}-500/40 ${cfg.bg}` : "border-white/6 hover:bg-white/3"}`}>
                  <input type="radio" name="role" value={r} checked={editRole === r} onChange={() => setEditRole(r)} className="mt-0.5 accent-gold-500" />
                  <div>
                    <p className={`text-xs font-semibold ${cfg.color}`}>{cfg.label}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{cfg.desc}</p>
                  </div>
                </label>
              );
            })}
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setEditUser(null)} className="btn-outline text-xs py-1.5 px-4">Cancel</button>
            <button onClick={saveRole} disabled={saving} className="btn-primary text-xs py-1.5 px-4 flex items-center gap-1.5">
              {saving ? <Loader size={11} className="animate-spin" /> : <CheckCircle size={11} />} Save
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteUser}
        onClose={() => setDeleteUser(null)}
        onConfirm={confirmDelete}
        title="Remove User"
        message={`Remove ${deleteUser?.name} from the organisation? This cannot be undone.`}
        confirmLabel="Remove"
        danger
      />
    </div>
  );
}
