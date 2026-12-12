"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { Hr, Receipt } from "@/components/receipt";
import { QR } from "@/components/qr";
import { amountInWords, istDateTime } from "@/lib/format";
import type { Bill, Order } from "@/lib/types";

const n2 = (x: number | string) => Number(x).toFixed(2);

export default function BillPrint() {
  const { id } = useParams<{ id: string }>();
  const { restaurant: r } = useStaff();
  const [b, setB] = useState<(Bill & { dining_tables: { label: string } | null }) | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    sb().from("bills").select("*, dining_tables(label)").eq("id", id).single().then(({ data }) => setB(data));
    sb().from("orders").select("*, order_items(*)").eq("bill_id", id).neq("status", "cancelled").then(({ data }) => setOrders(data ?? []));
  }, [id]);
  if (!b) return <p className="text-center">Loading…</p>;

  const lines = new Map<string, { name: string; qty: number; rate: number }>();
  orders.flatMap((o) => o.order_items ?? []).forEach((i) => {
    const k = `${i.name}|${i.price}`; const l = lines.get(k);
    if (l) l.qty += i.qty; else lines.set(k, { name: i.name, qty: i.qty, rate: Number(i.price) });
  });
  const paid = b.status === "paid";
  const halfRate = Number(r.default_gst_rate) / 2;
  // Unregistered restaurants (no GSTIN) can't issue a tax invoice or show GST
  const gstOn = !!r.gstin || Number(b.cgst) + Number(b.sgst) > 0;

  return (
    <Receipt ready={orders.length > 0 || paid}>
      <div className="text-center">
        <div className="text-[15px] font-black">{r.name}</div>
        {r.legal_name && <div>{r.legal_name}</div>}
        <div>{r.address}</div>{r.phone && <div>Ph: {r.phone}</div>}
        {r.gstin && <div>GSTIN: {r.gstin}</div>}{r.fssai && <div>FSSAI: {r.fssai}</div>}
      </div>
      <Hr />
      <div className="text-center font-black">{paid ? (gstOn ? "TAX INVOICE" : "BILL") : `PRE-BILL${gstOn ? " (NOT A TAX INVOICE)" : ""}`}</div>
      <Hr />
      {paid && <div className="flex justify-between"><span>Inv No: {b.invoice_no}</span></div>}
      <div className="flex justify-between"><span>Date: {istDateTime(paid ? b.paid_at! : new Date())}</span></div>
      <div className="flex justify-between"><span>Table: {b.dining_tables?.label ?? "-"}</span><span>Dine-in</span></div>
      {b.customer_name && <div>Customer: {b.customer_name}{b.customer_phone ? ` (${b.customer_phone})` : ""}</div>}
      {b.customer_gstin && <div>Cust. GSTIN: {b.customer_gstin}</div>}
      <Hr />
      <table className="w-full">
        <thead><tr><th className="text-left">Item</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amt</th></tr></thead>
        <tbody>{[...lines.values()].map((l) => <tr key={l.name + l.rate} className="align-top"><td>{l.name}</td><td className="text-right">{l.qty}</td><td className="text-right">{n2(l.rate)}</td><td className="text-right">{n2(l.rate * l.qty)}</td></tr>)}</tbody>
      </table>
      <Hr />
      <Line k="Sub Total" v={n2(b.subtotal)} />
      {Number(b.discount) > 0 && <Line k="Discount" v={"-" + n2(b.discount)} />}
      {Number(b.service_charge) > 0 && <Line k={`Service Charge @${Number(r.service_charge_pct)}%`} v={n2(b.service_charge)} />}
      {gstOn && <Line k="Taxable Value" v={n2(b.taxable)} />}
      {gstOn && <Line k={`CGST @${halfRate}%`} v={n2(b.cgst)} />}
      {gstOn && <Line k={`SGST @${halfRate}%`} v={n2(b.sgst)} />}
      {Number(b.round_off) !== 0 && <Line k="Round Off" v={n2(b.round_off)} />}
      <Hr />
      <div className="flex justify-between text-[15px] font-black"><span>GRAND TOTAL</span><span>₹{n2(b.total)}</span></div>
      <div className="text-[11px]">{amountInWords(Number(b.total))}</div>
      <Hr />
      {paid ? <div>Paid by: {b.payment_method}{b.payment_ref ? ` (${b.payment_ref})` : ""}</div> : r.upi_vpa ? (
        <div className="flex flex-col items-center"><div>Scan to pay with any UPI app</div>
          <QR value={`upi://pay?pa=${encodeURIComponent(r.upi_vpa)}&pn=${encodeURIComponent(r.upi_payee || r.name)}&am=${n2(b.total)}&cu=INR&tn=${encodeURIComponent("Table " + (b.dining_tables?.label ?? ""))}`} size={120} />
          <div>{r.upi_vpa}</div></div>) : null}
      {gstOn && <div className="mt-1 text-[11px]">SAC 996331 · Restaurant service · Prices exclusive of GST</div>}
      {Number(b.paid_amount ?? 0) > 0 && !paid && <div>Paid online: {n2(b.paid_amount!)} · Balance: {n2(Math.max(Number(b.total) - Number(b.paid_amount), 0))}</div>}
      <Hr />
      <div className="text-center">{r.bill_footer}</div>
      <div className="text-center text-[10px]">Powered by Arnvix Dinein</div>
    </Receipt>
  );
}
function Line({ k, v }: { k: string; v: string }) { return <div className="flex justify-between"><span>{k}</span><span>{v}</span></div>; }
