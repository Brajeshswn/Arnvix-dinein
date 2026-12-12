"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { sb } from "@/lib/supabase";
import { errMsg, inr, inr0, istDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import type { Plan, Restaurant, SubInvoice } from "@/lib/types";

type Detail = { restaurant: Restaurant & { access: string }; invoices: SubInvoice[];
  staff: { user_id: string; name: string; role: string; email: string; last_sign_in_at: string | null }[];
  stats: { tables: number; menu_items: number; orders_total: number; orders_30d: number; gmv_30d: number; last_order_at: string | null } };

const d = (x: string | null) => (x ? new Date(x).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");

export default function RestaurantDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [pay, setPay] = useState({ plan: "growth", months: 1, amount: 0, ref: "", note: "" });

  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("platform_restaurant", { p_id: id });
    if (error) { setMsg(errMsg(error)); return; }
    setData(data);
  }, [id]);
  useEffect(() => { load(); sb().from("plans").select("*").order("sort").then(({ data }) => setPlans(data ?? [])); }, [load]);
  useEffect(() => {
    if (!data) return;
    const p = plans.find((x) => x.id === data.restaurant.plan_id);
    if (p) setPay((s) => ({ ...s, plan: p.id, amount: p.price_monthly }));
  }, [data?.restaurant.plan_id, plans]); // eslint-disable-line react-hooks/exhaustive-deps

  async function update(patch: Record<string, unknown>, ok: string) {
    const { error } = await sb().rpc("platform_update_restaurant", { p_id: id, p: patch });
    setMsg(error ? errMsg(error) : ok); load();
  }
  async function suspend() {
    const reason = prompt("Reason for suspending (shown to the restaurant)", "Payment overdue");
    if (reason === null) return;
    update({ status: "suspended", reason }, "Restaurant suspended. Guests can no longer place orders.");
  }
  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!confirm(`Record ${inr(pay.amount)} + GST for ${pay.months} month(s) of ${pay.plan}? This issues a tax invoice.`)) return;
    const { data: res, error } = await sb().rpc("platform_record_payment", { p_id: id, p_plan: pay.plan, p_months: pay.months, p_amount: pay.amount, p_ref: pay.ref, p_note: pay.note });
    setMsg(error ? errMsg(error) : `Payment recorded. Invoice ${res.invoice_no}, active until ${d(res.paid_until)}.`); load();
  }
  async function resetPw(uid: string, name: string) {
    const pw = prompt(`New password for ${name} (at least 8 characters)`);
    if (!pw) return;
    const { error } = await sb().rpc("platform_reset_owner_password", { p_user: uid, p_password: pw });
    setMsg(error ? errMsg(error) : `Password reset for ${name}. Share it with them privately.`);
  }

  if (!data) return <p className="text-stone-500">{msg ?? "Loading…"}</p>;
  const r = data.restaurant; const s = data.stats;
  return (
    <div className="max-w-5xl space-y-5">
      <Link href="/platform/restaurants" className="text-sm text-stone-500">← All restaurants</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{r.name}</h1><StatusBadge s={r.status} />{r.access !== "ok" && <StatusBadge s={r.access} />}
        <span className="text-sm capitalize text-stone-500">{r.plan_id} · {r.billing_cycle}</span>
      </div>
      {msg && <div className="rounded-lg bg-stone-900 px-4 py-3 text-sm text-white">{msg}</div>}

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[["Tables", s.tables], ["Dishes", s.menu_items], ["Orders (all)", s.orders_total], ["Orders 30d", s.orders_30d], ["GMV 30d", inr0(s.gmv_30d)], ["Last order", d(s.last_order_at)]].map(([k, v]) => (
          <div key={k as string} className="card p-3"><div className="label">{k}</div><div className="font-bold">{v}</div></div>))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-2 p-5 text-sm">
          <h2 className="font-bold">Account</h2>
          <div>Owner: <b>{r.owner_name ?? "—"}</b> {r.owner_phone && <a className="text-brand-700 underline" href={`tel:${r.owner_phone}`}>{r.owner_phone}</a>}</div>
          <div>Email: {r.email ?? "—"}</div>
          <div>Location: {[r.address, r.city, r.state].filter(Boolean).join(", ") || "—"}</div>
          <div>GSTIN: {r.gstin ?? "—"}</div>
          <div>Signed up: {d(r.created_at)} ({r.signup_source === "self" ? "self signup" : "added by admin"})</div>
          <div>Trial ends: {d(r.trial_ends_at)} · Paid until: {d(r.paid_until)}</div>
          {r.suspended_reason && <div className="text-red-600">Suspended: {r.suspended_reason}</div>}
          <div>Demo payments for guests: {r.demo_mode ? "on" : "off"}</div>
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="font-bold">Actions</h2>
          <div className="flex flex-wrap gap-2">
            {r.status !== "suspended" ? <button onClick={suspend} className="btn-ghost !text-red-600">Suspend</button>
              : <button onClick={() => update({ status: r.paid_until ? "active" : "trial" }, "Restaurant reactivated.")} className="btn-green">Reactivate</button>}
            {r.status !== "cancelled" && <button onClick={() => confirm("Mark this account cancelled? Guests can no longer order.") && update({ status: "cancelled", reason: "Cancelled" }, "Account cancelled.")} className="btn-ghost">Cancel account</button>}
            <button onClick={() => update({ extend_trial_days: 7, status: r.status === "active" ? "active" : "trial" }, "Trial extended by 7 days.")} className="btn-ghost">Extend trial +7 days</button>
            <button onClick={() => update({ demo_mode: !r.demo_mode }, `Demo payments ${r.demo_mode ? "off" : "on"}.`)} className="btn-ghost">Turn demo payments {r.demo_mode ? "off" : "on"}</button>
          </div>
          <div className="flex items-end gap-2">
            <div><label className="label">Change plan</label>
              <select className="input" value={r.plan_id} onChange={(e) => update({ plan_id: e.target.value }, "Plan changed.")}>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          </div>
        </section>
      </div>

      <form onSubmit={recordPayment} className="card grid gap-3 p-5 sm:grid-cols-5">
        <h2 className="font-bold sm:col-span-5">Record an offline payment (bank transfer, UPI, cash, cheque)</h2>
        <div><label className="label">Plan</label><select className="input" value={pay.plan} onChange={(e) => { const p = plans.find((x) => x.id === e.target.value); setPay({ ...pay, plan: e.target.value, amount: p ? (pay.months === 12 ? p.price_yearly : p.price_monthly * pay.months) : pay.amount }); }}>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label className="label">Months</label><input type="number" min={1} max={36} className="input" value={pay.months} onChange={(e) => { const m = Number(e.target.value); const p = plans.find((x) => x.id === pay.plan); setPay({ ...pay, months: m, amount: p ? (m === 12 ? p.price_yearly : p.price_monthly * m) : pay.amount }); }} /></div>
        <div><label className="label">Amount before GST</label><input type="number" min={0} step="0.01" className="input" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: Number(e.target.value) })} /></div>
        <div><label className="label">Payment ref / UTR</label><input className="input" value={pay.ref} onChange={(e) => setPay({ ...pay, ref: e.target.value })} /></div>
        <div className="flex items-end"><button className="btn-primary w-full">Record & invoice</button></div>
      </form>

      <section className="card p-5">
        <h2 className="mb-3 font-bold">Staff logins</h2>
        <table className="w-full text-sm"><tbody>{data.staff.map((u) => (
          <tr key={u.user_id} className="border-t border-stone-100"><td className="py-2">{u.name}</td><td className="capitalize">{u.role}</td><td>{u.email}</td>
            <td className="text-xs text-stone-500">{u.last_sign_in_at ? `Last sign-in ${istDateTime(u.last_sign_in_at)}` : "Never signed in"}</td>
            <td className="text-right"><button onClick={() => resetPw(u.user_id, u.name)} className="text-brand-700 underline">Reset password</button></td></tr>))}</tbody></table>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-bold">Subscription invoices</h2>
        {data.invoices.length === 0 ? <p className="text-sm text-stone-500">None yet.</p> : (
          <table className="w-full text-sm"><tbody>{data.invoices.map((i) => (
            <tr key={i.id} className="border-t border-stone-100"><td className="py-2 font-mono text-xs">{i.invoice_no ?? "—"}</td><td><StatusBadge s={i.status} /></td>
              <td className="capitalize">{i.plan_id} · {i.months} mo · {i.provider}</td><td>{d(i.period_start)} to {d(i.period_end)}</td>
              <td className="text-right font-semibold">{inr(i.total)}</td>
              <td className="text-right">{i.status === "paid" && <Link className="text-brand-700 underline" target="_blank" href={`/invoice/${i.id}`}>View</Link>}</td></tr>))}</tbody></table>)}
      </section>
    </div>
  );
}
