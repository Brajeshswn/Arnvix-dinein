"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { errMsg } from "@/lib/format";
import type { Staff } from "@/lib/types";

const ROLES = [
  { id: "manager", label: "Manager", help: "Full access, like the owner" },
  { id: "cashier", label: "Cashier", help: "Dashboard, floor and billing" },
  { id: "waiter", label: "Waiter / Captain", help: "Floor, orders and kitchen view" },
  { id: "kitchen", label: "Kitchen", help: "Kitchen display, menu and stock" },
];

export default function StaffPage() {
  const { staff: me, access, reloadRestaurant } = useStaff();
  const [list, setList] = useState<Staff[]>([]);
  const [f, setF] = useState({ name: "", email: "", password: "", role: "waiter" });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { const { data } = await sb().from("staff").select("*").order("created_at"); setList(data ?? []); }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const { error } = await sb().rpc("owner_add_staff", { p_email: f.email, p_password: f.password, p_name: f.name, p_role: f.role });
    setBusy(false);
    setMsg(error ? errMsg(error) : `${f.name} can now sign in with ${f.email}. Share the password with them privately.`);
    if (!error) { setF({ name: "", email: "", password: "", role: f.role }); load(); reloadRestaurant(); }
  }
  async function resetPw(s: Staff) {
    const pw = prompt(`New password for ${s.name} (at least 8 characters)`);
    if (!pw) return;
    const { error } = await sb().rpc("owner_set_staff_password", { p_user: s.user_id, p_password: pw });
    setMsg(error ? errMsg(error) : `Password changed for ${s.name}.`);
  }
  async function remove(s: Staff) {
    if (!confirm(`Remove ${s.name}'s login? They will no longer be able to sign in.`)) return;
    const { error } = await sb().rpc("owner_remove_staff", { p_user: s.user_id });
    setMsg(error ? (error.message.includes("Could not find the function") ? "Removing logins is being enabled. Until then, change their password to lock them out." : errMsg(error)) : `${s.name} removed.`);
    load(); reloadRestaurant();
  }
  async function changeMine() {
    const pw = prompt("Your new password (at least 8 characters)");
    if (!pw) return;
    if (pw.length < 8) { setMsg("Password must be at least 8 characters."); return; }
    const { error } = await sb().auth.updateUser({ password: pw });
    setMsg(error ? errMsg(error) : "Your password has been changed.");
  }

  const full = access.plan.max_staff !== null && list.length >= access.plan.max_staff;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3"><h1 className="mr-auto text-2xl font-bold">Staff logins</h1>
        <span className="text-sm text-stone-500">{list.length} / {access.plan.max_staff ?? "Unlimited"} on {access.plan.name}</span>
        <button onClick={changeMine} className="btn-ghost">Change my password</button></div>
      {msg && <div className="rounded-lg bg-stone-900 px-4 py-3 text-sm text-white">{msg}</div>}

      <form onSubmit={add} className="card grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="font-bold sm:col-span-2">Add a staff member</h2>
        <div><label className="label">Name</label><input required className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">Role</label>
          <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {ROLES.filter((r) => me.role === "owner" || r.id !== "manager").map((r) => <option key={r.id} value={r.id}>{r.label}: {r.help}</option>)}
          </select></div>
        <div><label className="label">Login email</label><input required type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label className="label">Password</label><input required minLength={8} className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="At least 8 characters" /></div>
        <div className="sm:col-span-2">
          <button disabled={busy || full} className="btn-primary">{busy ? "Adding…" : "Add staff login"}</button>
          {full && <span className="ml-3 text-sm text-red-600">Staff limit reached. Upgrade in Plan & Billing.</span>}
        </div>
      </form>

      <section className="card p-5">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-1">Name</th><th>Role</th><th /></tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.user_id} className="border-t border-stone-100">
              <td className="py-2">{s.name}{s.user_id === me.user_id && <span className="ml-2 text-xs text-stone-400">(you)</span>}</td>
              <td className="capitalize">{s.role}</td>
              <td className="space-x-3 text-right">
                {s.user_id !== me.user_id && (me.role === "owner" || !["owner", "manager"].includes(s.role)) && <>
                  <button onClick={() => resetPw(s)} className="text-brand-700 underline">Reset password</button>
                  <button onClick={() => remove(s)} className="text-red-600 underline">Remove</button></>}
              </td>
            </tr>))}</tbody>
        </table>
      </section>
    </div>
  );
}
