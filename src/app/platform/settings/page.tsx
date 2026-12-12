"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/format";
import { INDIAN_STATES, type PlatformSettings } from "@/lib/types";

export default function PlatformSettingsPage() {
  const [f, setF] = useState<PlatformSettings | null>(null);
  const [admins, setAdmins] = useState<{ user_id: string; name: string; created_at: string }[]>([]);
  const [na, setNa] = useState({ name: "", email: "", password: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => {
    sb().from("platform_settings").select("*").single().then(({ data }) => setF(data));
    sb().from("platform_admins").select("*").order("created_at").then(({ data }) => setAdmins(data ?? []));
  };
  useEffect(load, []);
  if (!f) return <p className="text-stone-500">Loading…</p>;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { id, ...rest } = f!;
    const { error } = await sb().from("platform_settings").update({ ...rest, gstin: rest.gstin?.toUpperCase() || null, gst_rate: Number(rest.gst_rate),
      trial_days: Number(rest.trial_days), grace_days: Number(rest.grace_days), updated_at: new Date().toISOString() }).eq("id", id);
    setMsg(error ? errMsg(error) : "Saved. Legal pages and new invoices now use these details.");
  }
  async function addAdmin(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await sb().rpc("platform_add_admin", { p_email: na.email, p_password: na.password, p_name: na.name });
    setMsg(error ? errMsg(error) : `${na.name} is now a platform admin.`); if (!error) { setNa({ name: "", email: "", password: "" }); load(); }
  }
  async function changeMine() {
    const pw = prompt("Your new password (at least 8 characters)");
    if (!pw) return;
    const { error } = await sb().auth.updateUser({ password: pw });
    setMsg(error ? errMsg(error) : "Your password has been changed.");
  }
  const t = (k: keyof PlatformSettings, label: string, ph = "", type = "text") => (
    <div><label className="label">{label}</label><input type={type} className="input" placeholder={ph} value={(f[k] as string | number | null) ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">Company & admins</h1>
      {msg && <div className="rounded-lg bg-stone-900 px-4 py-3 text-sm text-white">{msg}</div>}
      <form onSubmit={save} className="space-y-5">
        <section className="card grid gap-3 p-5 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Your company (printed on subscription invoices and legal pages)</h2>
          {t("company_name", "Brand / company name")}{t("legal_name", "Legal name")}
          <div className="sm:col-span-2">{t("address", "Registered address")}</div>
          <div><label className="label">State</label><select className="input" value={f.state ?? ""} onChange={(e) => setF({ ...f, state: e.target.value })}>
            {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
          {t("gstin", "GSTIN")}{t("email", "Support email")}{t("phone", "Support phone")}{t("website", "Website")}
        </section>
        <section className="card grid gap-3 p-5 sm:grid-cols-3"><h2 className="font-bold sm:col-span-3">Billing rules</h2>
          {t("invoice_prefix", "Invoice prefix")}{t("sac", "SAC code")}{t("gst_rate", "GST %", "", "number")}
          {t("trial_days", "Free trial days", "", "number")}{t("grace_days", "Grace days after expiry", "", "number")}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.demo_payments} onChange={(e) => setF({ ...f, demo_payments: e.target.checked })} />Allow simulated subscription payments (turn off when Razorpay is live)</label>
        </section>
        <button className="btn-primary">Save</button>
      </form>
      <section className="card p-5">
        <div className="mb-3 flex items-center"><h2 className="mr-auto font-bold">Platform admins</h2><button onClick={changeMine} className="btn-ghost">Change my password</button></div>
        <ul className="mb-4 text-sm">{admins.map((a) => <li key={a.user_id} className="border-t border-stone-100 py-2">{a.name}</li>)}</ul>
        <form onSubmit={addAdmin} className="grid gap-2 sm:grid-cols-4">
          <input required className="input" placeholder="Name" value={na.name} onChange={(e) => setNa({ ...na, name: e.target.value })} />
          <input required type="email" className="input" placeholder="Email" value={na.email} onChange={(e) => setNa({ ...na, email: e.target.value })} />
          <input required minLength={8} className="input" placeholder="Password" value={na.password} onChange={(e) => setNa({ ...na, password: e.target.value })} />
          <button className="btn-dark">Add admin</button></form>
      </section>
    </div>
  );
}
