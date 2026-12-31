"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { errMsg, inr, inr0, istDateTime } from "@/lib/format";
import type { Plan, SubInvoice } from "@/lib/types";
import { DEMO_RESTAURANT_ID } from "@/lib/brand";
import { billedTables, hasYearly, planAmount, planRate } from "@/lib/pricing";

declare global { interface Window { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } } }

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");

export default function Billing() {
  const { access, restaurant, reloadRestaurant } = useStaff();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [invoices, setInvoices] = useState<SubInvoice[]>([]);
  const [cycle, setCycle] = useState<"monthly" | "yearly">(access.billing_cycle);
  const [rzp, setRzp] = useState(false);
  const [demo, setDemo] = useState(false);
  const [gstRate, setGstRate] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: p }, { data: i }, { data: s }] = await Promise.all([
      sb().from("plans").select("*").eq("is_active", true).order("sort"),
      sb().from("subscription_invoices").select("*").eq("status", "paid").order("created_at", { ascending: false }),
      sb().from("platform_settings").select("demo_payments, gstin, gst_rate").single(),
    ]);
    setPlans(p ?? []); setInvoices(i ?? []); setDemo(!!s?.demo_payments);
    // Same rule as the invoice: GST is added only once the company GSTIN is set.
    setGstRate(s?.gstin?.trim() ? Number(s.gst_rate) : 0);
  }, []);
  useEffect(() => {
    load();
    fetch("/api/pay/config").then((r) => r.json()).then((j) => setRzp(!!j.razorpay)).catch(() => {});
  }, [load]);

  async function done(text: string) { setMsg(text); await reloadRestaurant(); load(); }

  const isDemo = restaurant.id === DEMO_RESTAURANT_ID;
  const yearly = plans.some(hasYearly);

  async function buy(plan: Plan) {
    if (isDemo) { setMsg("This is the shared demo, so plans can't be bought here. Start your own free trial to see real billing."); return; }
    setBusy(plan.id); setMsg(null);
    try {
      const { data: inv, error } = await sb().rpc("owner_start_subscription", { p_plan: plan.id, p_cycle: hasYearly(plan) ? cycle : "monthly" });
      if (error) throw error;
      if (rzp) {
        const { data: { session } } = await sb().auth.getSession();
        const r = await fetch("/api/billing/create", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({ invoice_id: inv.invoice_id }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not start payment");
        if (!window.Razorpay) throw new Error("Payment window failed to load. Check your connection.");
        new window.Razorpay({
          key: j.key, order_id: j.order_id, amount: j.amount, currency: "INR", name: "Arnvix Dinein",
          description: `${plan.name} plan (${hasYearly(plan) ? cycle : "monthly"})`, prefill: { email: j.email, contact: j.phone }, theme: { color: "#ea580c" },
          handler: async (resp: Record<string, string>) => {
            const v = await fetch("/api/billing/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(resp) });
            const vj = await v.json();
            await done(v.ok ? `Payment received. Invoice ${vj.invoice_no}. Your plan is active until ${fmtDate(vj.paid_until)}.` : vj.error || "Payment verification failed");
            setBusy(null);
          },
          modal: { ondismiss: () => setBusy(null) },
        }).open();
        return;
      }
      if (!demo) throw new Error("Online payment is not set up yet. Please contact Arnvix Dinein support to pay by bank transfer.");
      const { data: paid, error: e2 } = await sb().rpc("owner_demo_pay_subscription", { p_invoice: inv.invoice_id });
      if (e2) throw e2;
      await done(`Demo payment recorded. Invoice ${paid.invoice_no}. Your plan is active until ${fmtDate(paid.paid_until)}.`);
    } catch (e) { setMsg(errMsg(e)); }
    setBusy(null);
  }

  const statusText = {
    trial: `Free trial until ${fmtDate(access.trial_ends_at)}`,
    active: access.paid_until ? `Active, paid until ${fmtDate(access.paid_until)}` : "Active",
    suspended: "Suspended",
    cancelled: "Cancelled",
  }[access.status];

  return (
    <div className="max-w-5xl space-y-6">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />
      <h1 className="text-2xl font-bold">Plan & Billing</h1>

      <section className="card grid gap-4 p-5 sm:grid-cols-4">
        <div><div className="label">Current plan</div><div className="text-lg font-bold">{access.plan.name}</div><div className="text-xs capitalize text-stone-500">{access.billing_cycle}</div></div>
        <div><div className="label">Status</div><div className={`font-semibold ${access.access === "ok" ? "text-green-700" : "text-red-600"}`}>{statusText}</div></div>
        <div><div className="label">Tables used</div><div className="font-semibold">{access.tables} / {access.plan.max_tables ?? "Unlimited"}</div></div>
        <div><div className="label">Staff logins</div><div className="font-semibold">{access.staff} / {access.plan.max_staff ?? "Unlimited"}</div></div>
      </section>

      {msg && <div className="rounded-lg bg-stone-900 px-4 py-3 text-sm text-white">{msg}</div>}
      {isDemo && <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">This is the shared demo, so buying a plan is switched off. <Link href="/signup" className="font-semibold underline">Start your own free trial</Link> to use billing for real.</div>}

      <section>
        <div className="mb-3 flex items-center gap-3">
          <h2 className="mr-auto text-lg font-bold">{access.status === "trial" || access.access !== "ok" ? (plans.length > 1 ? "Choose a plan" : "Start your subscription") : plans.length > 1 ? "Renew or change plan" : "Renew"}</h2>
          {yearly && <div className="flex rounded-lg border border-stone-300 bg-white p-0.5 text-sm">
            {(["monthly", "yearly"] as const).map((c) => (
              <button key={c} onClick={() => setCycle(c)} className={`rounded-md px-3 py-1 font-semibold capitalize ${cycle === c ? "bg-brand-600 text-white" : "text-stone-600"}`}>
                {c}
              </button>))}
          </div>}
        </div>
        <div className={`grid gap-4 ${plans.length === 1 ? "max-w-md" : "md:grid-cols-3"}`}>
          {plans.map((p) => {
            const c = hasYearly(p) ? cycle : "monthly";
            const price = planAmount(p, c, access.tables);
            const total = price * (1 + gstRate / 100);
            const current = p.id === access.plan.id && access.status === "active";
            return (
              <div key={p.id} className={`card flex flex-col p-5 ${p.is_popular ? "ring-2 ring-brand-500" : ""}`}>
                <div className="flex items-center justify-between"><h3 className="text-lg font-bold">{p.name}</h3>{p.is_popular && plans.length > 1 && <span className="badge bg-brand-600 text-white">Popular</span>}</div>
                <p className="text-xs text-stone-500">{p.tagline}</p>
                <div className="mt-3 text-3xl font-black">{inr0(price)}<span className="text-sm font-medium text-stone-500">/{c === "yearly" ? "year" : "month"}{gstRate > 0 && " + GST"}</span></div>
                {p.per_table && <p className="mt-1 text-sm text-stone-600">{billedTables(p, access.tables)} tables × {inr0(planRate(p, c))} per table.{access.tables < (p.min_tables ?? 1) && ` You have ${access.tables} active, and the minimum bill is for ${p.min_tables} tables.`}</p>}
                <ul className="mt-3 flex-1 space-y-1 text-sm text-stone-700">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
                <button disabled={!!busy || isDemo} onClick={() => buy(p)} className={`${p.is_popular ? "btn-primary" : "btn-dark"} mt-4 w-full`}>
                  {busy === p.id ? "Processing…" : `${current ? "Renew: pay" : "Pay"} ${gstRate > 0 ? `${inr(total)} incl. GST` : inr0(total)}`}
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-stone-500">
          {rzp ? "Pay securely by UPI, card or netbanking through Razorpay." : demo ? "Demo mode: payments are simulated and no money is charged." : "Online payment is coming soon. To pay now by bank transfer or UPI, contact Arnvix Dinein support and we will activate your plan."}
          {" "}{plans.some((p) => p.per_table) && "Tables you add during a paid period are counted from your next payment. "}A renewal adds time after your current period ends. See the <Link href="/refund" className="underline">refund policy</Link>.
        </p>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-bold">Invoices</h2>
        {invoices.length === 0 ? <p className="text-sm text-stone-500">No invoices yet.</p> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-1">Invoice</th><th>Date</th><th>Plan</th><th>Period</th><th className="text-right">Amount</th><th /></tr></thead>
            <tbody>{invoices.map((i) => (
              <tr key={i.id} className="border-t border-stone-100">
                <td className="py-2 font-mono text-xs">{i.invoice_no}</td><td>{i.paid_at && istDateTime(i.paid_at)}</td>
                <td className="capitalize">{i.plan_id} · {i.cycle}{i.tables ? ` · ${i.tables} tables` : ""}</td><td className="text-xs">{fmtDate(i.period_start)} to {fmtDate(i.period_end)}</td>
                <td className="text-right font-semibold">{inr(i.total)}</td>
                <td className="text-right"><Link className="text-brand-700 underline" target="_blank" href={`/invoice/${i.id}`}>View</Link></td>
              </tr>))}</tbody>
          </table>)}
        <p className="mt-3 text-xs text-stone-500">Invoices are billed to {restaurant.legal_name || restaurant.name}{restaurant.gstin ? ` (GSTIN ${restaurant.gstin})` : ""}. Add your GSTIN in Settings before paying to claim input tax credit.</p>
      </section>
    </div>
  );
}
