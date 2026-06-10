"use client";
import { useState } from "react";
import { Plus, Edit2, Trash2, Shield, User, CheckCircle } from "lucide-react";
import Modal, { ConfirmDialog } from "@/components/Modal";

interface IamUser {
  id: string;
  name: string;
  email: string;
  role: string;
  mfa: boolean;
  status: "active" | "inactive";
  lastLogin: string;
}

const ROLES = ["Platform Admin", "Developer", "Security Analyst", "Read Only", "Billing Admin"];

const INIT_USERS: IamUser[] = [
  { id: "u1", name: "John", email: "admin@expleo.cloud", role: "Platform Admin", mfa: true, status: "active", lastLogin: "2m ago" },
  { id: "u2", name: "Priya Nair", email: "priya@expleo.cloud", role: "Developer", mfa: true, status: "active", lastLogin: "1h ago" },
  { id: "u3", name: "Rohan Mehta", email: "rohan@expleo.cloud", role: "Developer", mfa: false, status: "active", lastLogin: "3h ago" },
  { id: "u4", name: "Sarah Chen", email: "sarah@expleo.cloud", role: "Security Analyst", mfa: true, status: "active", lastLogin: "1d ago" },
  { id: "u5", name: "James Okafor", email: "james@expleo.cloud", role: "Read Only", mfa: false, status: "inactive", lastLogin: "7d ago" },
];

const ROLE_PERMS: Record<string, string[]> = {
  "Platform Admin": ["Manage all resources", "Manage users & roles", "Billing access", "Security config"],
  "Developer": ["Deploy workloads", "Manage compute & storage", "View logs", "Read security config"],
  "Security Analyst": ["View all logs", "Manage security groups", "Manage WAF rules", "View compute"],
  "Read Only": ["View all resources", "View logs"],
  "Billing Admin": ["Manage billing", "View usage reports"],
};

export default function IAMPage() {
  const [users, setUsers] = useState<IamUser[]>(INIT_USERS);
  const [addOpen, setAddOpen] = useState(false);
  const [editUser, setEditUser] = useState<IamUser | null>(null);
  const [deleteUser, setDeleteUser] = useState<IamUser | null>(null);
  const [roleDetail, setRoleDetail] = useState<string | null>(null);

  const [form, setForm] = useState({ name: "", email: "", role: "Developer", mfa: false });

  const handleAdd = () => {
    if (!form.name || !form.email) return;
    const u: IamUser = {
      id: `u${Date.now()}`, name: form.name, email: form.email,
      role: form.role, mfa: form.mfa, status: "active", lastLogin: "Never",
    };
    setUsers(prev => [u, ...prev]);
    setForm({ name: "", email: "", role: "Developer", mfa: false });
    setAddOpen(false);
  };

  const handleEdit = () => {
    if (!editUser) return;
    setUsers(prev => prev.map(u => u.id === editUser.id ? editUser : u));
    setEditUser(null);
  };

  const handleDelete = () => {
    if (!deleteUser) return;
    setUsers(prev => prev.filter(u => u.id !== deleteUser.id));
    setDeleteUser(null);
  };

  return (
    <div className="p-6 flex flex-col gap-6 overflow-y-auto h-full">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Users", value: users.length.toString() },
          { label: "Active", value: users.filter(u => u.status === "active").length.toString() },
          { label: "MFA Enrolled", value: users.filter(u => u.mfa).length.toString() },
          { label: "Roles Defined", value: ROLES.length.toString() },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <p className="text-xs text-slate-600 mb-1">{s.label}</p>
            <p className="text-xl font-black text-white">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Users table */}
      <div className="card rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
          <p className="text-sm font-semibold text-white">Users & Access</p>
          <button onClick={() => setAddOpen(true)} className="btn-primary text-xs py-1.5 px-3">
            <Plus size={12} /> Invite User
          </button>
        </div>
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {["User", "Role", "MFA", "Status", "Last Login", "Actions"].map(h => (
                <th key={h} className="text-left text-xs text-slate-600 font-semibold px-5 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} className="border-b border-white/4 table-row">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-gold-600 to-gold-400 flex items-center justify-center text-xs font-black text-navy-950 shrink-0">
                      {u.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">{u.name}</p>
                      <p className="text-xs text-slate-600">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <button onClick={() => setRoleDetail(u.role)} className="badge-blue hover:opacity-80 transition-opacity cursor-pointer">{u.role}</button>
                </td>
                <td className="px-5 py-3">
                  {u.mfa
                    ? <div className="flex items-center gap-1"><CheckCircle size={12} className="text-green-400" /><span className="text-xs text-green-400">On</span></div>
                    : <span className="text-xs text-slate-700">Off</span>}
                </td>
                <td className="px-5 py-3">
                  <span className={u.status === "active" ? "badge-green" : "badge-red"}>{u.status}</span>
                </td>
                <td className="px-5 py-3 text-xs text-slate-600">{u.lastLogin}</td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => setEditUser({ ...u })} className="p-1.5 text-slate-600 hover:text-gold-400 transition-colors"><Edit2 size={12} /></button>
                    <button onClick={() => setDeleteUser(u)} className="p-1.5 text-slate-600 hover:text-red-400 transition-colors"><Trash2 size={12} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Roles overview */}
      <div className="card rounded-lg p-5">
        <p className="text-sm font-semibold text-white mb-4">Role Definitions</p>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {ROLES.map(role => (
            <button key={role} onClick={() => setRoleDetail(role)}
              className="p-4 border border-white/6 rounded-lg bg-navy-950 text-left hover:border-gold-500/30 transition-all">
              <div className="flex items-center gap-2 mb-2">
                <Shield size={12} className="text-gold-500" />
                <p className="text-xs font-semibold text-white">{role}</p>
              </div>
              <p className="text-xs text-slate-700">{ROLE_PERMS[role]?.length ?? 0} permissions</p>
            </button>
          ))}
        </div>
      </div>

      {/* Add user modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Invite New User">
        <div className="flex flex-col gap-4">
          <div>
            <label className="section-label block mb-1.5">Full Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Email</label>
            <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          <div>
            <label className="section-label block mb-1.5">Role</label>
            <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
              className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors">
              {ROLES.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.mfa} onChange={e => setForm(f => ({ ...f, mfa: e.target.checked }))}
              className="accent-gold-500" />
            <span className="text-xs text-slate-400">Require MFA on first login</span>
          </label>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button onClick={() => setAddOpen(false)} className="btn-ghost">Cancel</button>
            <button onClick={handleAdd} className="btn-primary">Send Invite</button>
          </div>
        </div>
      </Modal>

      {/* Edit user modal */}
      <Modal open={!!editUser} onClose={() => setEditUser(null)} title="Edit User">
        {editUser && (
          <div className="flex flex-col gap-4">
            <div>
              <label className="section-label block mb-1.5">Full Name</label>
              <input value={editUser.name} onChange={e => setEditUser(u => u ? { ...u, name: e.target.value } : u)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-gold-500/30 transition-colors" />
            </div>
            <div>
              <label className="section-label block mb-1.5">Role</label>
              <select value={editUser.role} onChange={e => setEditUser(u => u ? { ...u, role: e.target.value } : u)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                {ROLES.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="section-label block mb-1.5">Status</label>
              <select value={editUser.status} onChange={e => setEditUser(u => u ? { ...u, status: e.target.value as "active" | "inactive" } : u)}
                className="w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={editUser.mfa} onChange={e => setEditUser(u => u ? { ...u, mfa: e.target.checked } : u)} className="accent-gold-500" />
              <span className="text-xs text-slate-400">MFA Enabled</span>
            </label>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button onClick={() => setEditUser(null)} className="btn-ghost">Cancel</button>
              <button onClick={handleEdit} className="btn-primary">Save Changes</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteUser}
        onClose={() => setDeleteUser(null)}
        onConfirm={handleDelete}
        title="Remove User"
        message={`Remove ${deleteUser?.name} (${deleteUser?.email}) from the platform? This action cannot be undone.`}
        confirmLabel="Remove User"
        danger
      />

      {/* Role detail modal */}
      <Modal open={!!roleDetail} onClose={() => setRoleDetail(null)} title={`Role: ${roleDetail}`}>
        {roleDetail && (
          <div className="flex flex-col gap-2">
            {(ROLE_PERMS[roleDetail] ?? []).map(perm => (
              <div key={perm} className="flex items-center gap-2 py-2 border-b border-white/5">
                <CheckCircle size={12} className="text-green-400 shrink-0" />
                <span className="text-xs text-slate-300">{perm}</span>
              </div>
            ))}
            <p className="text-xs text-slate-700 mt-2">Users with this role: {users.filter(u => u.role === roleDetail).length}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
