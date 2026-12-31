"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { sb } from "@/lib/supabase";
import { amountInWords, inr } from "@/lib/format";
import type { PlatformSettings, SubInvoice } from "@/lib/types";

const d = (x: string | null) => (x ? new Date(x).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");

// GST tax invoice issued by the platform to a restaurant for its subscription (A4).
export default function SubscriptionInvoice() {
  const { id } = useParams<{ id: string }>();
  const [inv, setInv] = useState<SubInvoice | null>(null);
  const [co, setCo] = useState<PlatformSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    sb().from("subscription_invoices").select("*").eq("id", id).maybeSingle().then(({ data }) => (data ? setInv(data) : setErr("Invoice not found, or you are not signed in with access to it.")));
    sb().from("platform_settings").select("*").single().then(({ data }) => setCo(data));
  }, [id]);
  if (err) return <p className="p-8 text-center">{err}</p>;
  if (!inv || !co) return <p className="p-8 text-center text-stone-500">Loading…</p>;
  const b = inv.bill_to ?? {};
  const rate = Number(co.gst_rate);
  return (
    <div className="min-h-screen bg-stone-200 py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 12mm; }`}</style>
      <div className="no-print mx-auto mb-3 flex max-w-[190mm] justify-end gap-2"><button onClick={() => window.print()} className="btn-dark">🖨️ Print / Save PDF</button></div>
      <div className="mx-auto max-w-[190mm] bg-white p-8 text-sm text-black shadow print:p-0 print:shadow-none">
        <div className="flex justify-between border-b-2 border-black pb-4">
          <div><div className="text-2xl font-black">{co.company_name}</div><div>{co.legal_name}</div><div className="max-w-xs">{co.address}</div><div>{co.state}</div>
            {co.gstin && <div>GSTIN: <b>{co.gstin}</b></div>}<div>{[co.email, co.phone].filter(Boolean).join(" · ")}</div></div>
          <div className="text-right"><div className="text-xl font-black">TAX INVOICE</div><div>Invoice no: <b>{inv.invoice_no ?? "PENDING"}</b></div>
            <div>Date: {d(inv.paid_at ?? inv.created_at)}</div><div>Place of supply: {b.state ?? co.state}</div></div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-6">
          <div><div className="text-xs font-bold uppercase text-stone-500">Bill to</div><div className="font-bold">{b.name}</div><div>{b.address}</div><div>{b.state}</div>
            {b.gstin ? <div>GSTIN: {b.gstin}</div> : <div className="text-stone-500">Unregistered (B2C)</div>}<div>{[b.email, b.phone].filter(Boolean).join(" · ")}</div></div>
          <div className="text-right"><div className="text-xs font-bold uppercase text-stone-500">Payment</div><div className="capitalize">{inv.provider}{inv.provider_payment_id ? ` · ${inv.provider_payment_id}` : ""}</div>
            <div>Status: <b className="uppercase">{inv.status}</b></div></div>
        </div>
        <table className="mt-6 w-full border-collapse">
          <thead><tr className="border-y border-black text-left"><th className="py-2">Description</th><th>SAC</th><th>Period</th><th className="text-right">Amount</th></tr></thead>
          <tbody><tr className="border-b border-stone-300"><td className="py-3">Arnvix Dinein restaurant software subscription, <span className="capitalize">{inv.plan_id}</span> plan ({inv.months} month{inv.months > 1 ? "s" : ""}{inv.tables ? `, ${inv.tables} tables` : ""}){inv.note ? ` · ${inv.note}` : ""}</td>
            <td>{co.sac}</td><td>{d(inv.period_start)} to {d(inv.period_end)}</td><td className="text-right">{inr(inv.taxable)}</td></tr></tbody>
        </table>
        <div className="ml-auto mt-4 w-72 space-y-1">
          <div className="flex justify-between"><span>Taxable value</span><span>{inr(inv.taxable)}</span></div>
          {Number(inv.igst) > 0 ? <div className="flex justify-between"><span>IGST @{rate}%</span><span>{inr(inv.igst)}</span></div> : <>
            <div className="flex justify-between"><span>CGST @{rate / 2}%</span><span>{inr(inv.cgst)}</span></div>
            <div className="flex justify-between"><span>SGST @{rate / 2}%</span><span>{inr(inv.sgst)}</span></div></>}
          <div className="flex justify-between border-t border-black pt-1 text-base font-black"><span>Total</span><span>{inr(inv.total)}</span></div>
        </div>
        <p className="mt-2 text-right text-xs">{amountInWords(Number(inv.total))}</p>
        <p className="mt-10 text-xs text-stone-600">This is a computer-generated invoice and does not need a signature. Tax is not payable on reverse charge basis.</p>
      </div>
    </div>
  );
}
