"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { downloadCsv, inr, istDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import type { SubInvoice } from "@/lib/types";

type Row = SubInvoice & { restaurants: { name: string } | null };

export default function Payments() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [status, setStatus] = useState("paid");
  useEffect(() => {
    sb().from("subscription_invoices").select("*, restaurants(name)").order("created_at", { ascending: false }).limit(500).then(({ data }) => setRows(data ?? []));
  }, []);
  const shown = useMemo(() => (rows ?? []).filter((r) => status === "all" || r.status === status), [rows, status]);
  const tot = shown.reduce((a, r) => ({ taxable: a.taxable + Number(r.taxable), cgst: a.cgst + Number(r.cgst), sgst: a.sgst + Number(r.sgst), igst: a.igst + Number(r.igst), total: a.total + Number(r.total) }),
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 });
  function exportCsv() {
    downloadCsv("subscription-invoices.csv", [["Invoice", "Date", "Restaurant", "Customer GSTIN", "State", "Plan", "Months", "Taxable", "CGST", "SGST", "IGST", "Total", "Mode", "Payment ref"],
      ...shown.map((r) => [r.invoice_no, r.paid_at ? istDateTime(r.paid_at) : "", r.restaurants?.name, r.bill_to?.gstin, r.bill_to?.state, r.plan_id, r.months, r.taxable, r.cgst, r.sgst, r.igst, r.total, r.provider, r.provider_payment_id])]);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto text-2xl font-bold">Subscription invoices</h1>
        {["paid", "pending", "all"].map((s) => <button key={s} onClick={() => setStatus(s)} className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${status === s ? "border-brand-600 bg-brand-50 text-brand-700" : "border-stone-200 bg-white"}`}>{s}</button>)}
        <button onClick={exportCsv} className="btn-ghost">⬇ GST register CSV</button></div>
      <div className="grid gap-3 sm:grid-cols-5">{Object.entries(tot).map(([k, v]) => <div key={k} className="card p-3"><div className="label">{k}</div><div className="font-bold">{inr(v)}</div></div>)}</div>
      {!rows ? <p className="text-stone-500">Loading…</p> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[800px] text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500"><tr><th className="p-3">Invoice</th><th>Date</th><th>Restaurant</th><th>Plan</th><th>Mode</th><th>Status</th><th className="text-right">Total</th><th /></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className="border-t border-stone-100"><td className="p-3 font-mono text-xs">{r.invoice_no ?? "—"}</td><td className="text-xs">{istDateTime(r.paid_at ?? r.created_at)}</td>
              <td><Link className="text-brand-700 hover:underline" href={`/platform/restaurants/${r.restaurant_id}`}>{r.restaurants?.name}</Link></td>
              <td className="capitalize">{r.plan_id} · {r.months} mo</td><td className="capitalize">{r.provider}</td><td><StatusBadge s={r.status} /></td>
              <td className="text-right font-semibold">{inr(r.total)}</td>
              <td className="pr-3 text-right">{r.status === "paid" && <Link target="_blank" className="text-brand-700 underline" href={`/invoice/${r.id}`}>View</Link>}</td></tr>))}
            {shown.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-stone-500">Nothing here yet.</td></tr>}</tbody></table></div>)}
    </div>
  );
}
