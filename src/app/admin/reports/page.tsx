"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { downloadCsv, errMsg, inr, inr0, istDateTime, istToday } from "@/lib/format";

type Inv = { id: string; invoice_no: string; paid_at: string; customer_name: string | null; customer_gstin: string | null; taxable: number; cgst: number; sgst: number; round_off: number; total: number; payment_method: string };
type Report = { summary: Record<string, number>; by_method: { method: string; bills: number; amount: number }[]; by_day: { day: string; bills: number; amount: number }[];
  by_hour: { hour: number; bills: number; amount: number }[]; top_items: { name: string; qty: number; amount: number }[]; invoices: Inv[] };

const shift = (d: string, n: number) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("en-CA"); };

export default function Reports() {
  const t = istToday();
  const [from, setFrom] = useState(shift(t, -6));
  const [to, setTo] = useState(t);
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("sales_report", { p_from: from, p_to: to });
    if (error) setErr(errMsg(error)); else { setErr(null); setR(data); }
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const monthStart = t.slice(0, 8) + "01";
  const lastMonthEnd = shift(monthStart, -1);
  const presets: [string, string, string][] = [["Today", t, t], ["Yesterday", shift(t, -1), shift(t, -1)], ["Last 7 days", shift(t, -6), t],
    ["This month", monthStart, t], ["Last month", lastMonthEnd.slice(0, 8) + "01", lastMonthEnd]];
  const s = r?.summary ?? {};
  const maxHour = Math.max(1, ...(r?.by_hour ?? []).map((h) => Number(h.amount)));
  const b2b = (r?.invoices ?? []).filter((i) => i.customer_gstin);

  const exportInvoices = () => downloadCsv(`invoice-register-${from}-to-${to}.csv`, [
    ["Invoice No", "Date", "Customer", "Customer GSTIN", "Taxable value", "CGST", "SGST", "Round off", "Invoice total", "Payment"],
    ...(r?.invoices ?? []).map((i) => [i.invoice_no, istDateTime(i.paid_at), i.customer_name, i.customer_gstin, i.taxable, i.cgst, i.sgst, i.round_off, i.total, i.payment_method])]);
  const exportItems = () => downloadCsv(`item-sales-${from}-to-${to}.csv`, [["Item", "Qty", "Amount"], ...(r?.top_items ?? []).map((i) => [i.name, i.qty, i.amount])]);
  const exportGst = () => downloadCsv(`gst-summary-${from}-to-${to}.csv`, [
    ["Section", "Description", "SAC", "Rate", "Invoices", "Taxable value", "CGST", "SGST", "Total tax"],
    ["B2C (Table 7)", "Restaurant service", "996331", "5%", (r?.invoices.length ?? 0) - b2b.length, sum(r?.invoices.filter((i) => !i.customer_gstin), "taxable"), sum(r?.invoices.filter((i) => !i.customer_gstin), "cgst"), sum(r?.invoices.filter((i) => !i.customer_gstin), "sgst"), ""],
    ["B2B (Table 4)", "Restaurant service", "996331", "5%", b2b.length, sum(b2b, "taxable"), sum(b2b, "cgst"), sum(b2b, "sgst"), ""],
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-2">
        <h1 className="mr-auto text-2xl font-bold">Reports & GST</h1>
        {presets.map(([l, f, tt]) => <button key={l} onClick={() => { setFrom(f); setTo(tt); }} className={from === f && to === tt ? "btn-dark !py-1.5" : "btn-ghost !py-1.5"}>{l}</button>)}
        <input type="date" className="input !w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className="input !w-40" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {err && <p className="text-red-600">{err}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {[["Net sales", inr0(s.net)], ["Bills", String(s.bills ?? 0)], ["Avg. bill", inr0(s.avg_bill)], ["Gross (items)", inr0(s.gross)],
          ["Discounts", inr0(s.discount)], ["Taxable value", inr0(s.taxable)], ["GST collected", inr((s.cgst ?? 0) + (s.sgst ?? 0))]].map(([k, v]) => (
          <div key={k} className="card p-3"><div className="text-xs text-stone-500">{k}</div><div className="text-xl font-black">{v}</div></div>))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <div className="flex items-center justify-between"><h2 className="font-bold">GST summary (for GSTR-1 / GSTR-3B)</h2><button onClick={exportGst} className="btn-ghost !py-1 text-xs">CSV</button></div>
          <table className="mt-3 w-full text-sm"><tbody>
            <tr className="border-b"><td className="py-1.5">SAC</td><td className="text-right">996331 (Restaurant service)</td></tr>
            <tr className="border-b"><td className="py-1.5">Taxable value</td><td className="text-right">{inr(s.taxable)}</td></tr>
            <tr className="border-b"><td className="py-1.5">CGST @ 2.5%</td><td className="text-right">{inr(s.cgst)}</td></tr>
            <tr className="border-b"><td className="py-1.5">SGST @ 2.5%</td><td className="text-right">{inr(s.sgst)}</td></tr>
            <tr className="border-b"><td className="py-1.5">B2B invoices (with customer GSTIN)</td><td className="text-right">{b2b.length}</td></tr>
            <tr><td className="py-1.5 font-bold">Total tax liability</td><td className="text-right font-bold">{inr((s.cgst ?? 0) + (s.sgst ?? 0))}</td></tr>
          </tbody></table>
          <p className="mt-2 text-xs text-stone-500">Restaurant service at 5% without input tax credit. Check with your CA before filing.</p>
        </div>
        <div className="card p-4">
          <h2 className="font-bold">Payment modes</h2>
          <table className="mt-3 w-full text-sm"><tbody>
            {(r?.by_method ?? []).map((m) => <tr key={m.method} className="border-b border-stone-100"><td className="py-1.5">{m.method}</td><td className="text-right">{m.bills} bills</td><td className="text-right font-semibold">{inr(m.amount)}</td></tr>)}
          </tbody></table>
        </div>
        <div className="card p-4">
          <h2 className="font-bold">Busy hours</h2>
          <div className="mt-3 space-y-1">
            {(r?.by_hour ?? []).map((h) => <div key={h.hour} className="flex items-center gap-2 text-xs"><span className="w-12 text-stone-500">{String(h.hour).padStart(2, "0")}:00</span>
              <div className="h-4 rounded bg-brand-500" style={{ width: `${(Number(h.amount) / maxHour) * 70}%` }} /><span>{inr0(h.amount)} · {h.bills}</span></div>)}
          </div>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between"><h2 className="font-bold">Item-wise sales</h2><button onClick={exportItems} className="btn-ghost !py-1 text-xs">CSV</button></div>
          <table className="mt-3 w-full text-sm"><tbody>
            {(r?.top_items ?? []).map((i) => <tr key={i.name} className="border-b border-stone-100"><td className="py-1.5">{i.name}</td><td className="text-right">{i.qty}</td><td className="text-right font-semibold">{inr0(i.amount)}</td></tr>)}
          </tbody></table>
        </div>
      </div>

      <div className="card overflow-x-auto p-4">
        <div className="flex items-center justify-between"><h2 className="font-bold">Invoice register ({r?.invoices.length ?? 0})</h2><button onClick={exportInvoices} className="btn-primary !py-1.5 text-xs">Export CSV (Excel/Tally)</button></div>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="py-2">Invoice</th><th>Date</th><th>Customer</th><th className="text-right">Taxable</th><th className="text-right">CGST</th><th className="text-right">SGST</th><th className="text-right">Total</th><th>Mode</th><th></th></tr></thead>
          <tbody>
            {(r?.invoices ?? []).slice().reverse().slice(0, 200).map((i) => (
              <tr key={i.id} className="border-t border-stone-100"><td className="py-1.5 font-mono text-xs">{i.invoice_no}</td><td className="text-xs">{istDateTime(i.paid_at)}</td><td>{i.customer_name ?? "—"}{i.customer_gstin && <span className="ml-1 badge bg-blue-100 text-blue-800">B2B</span>}</td>
                <td className="text-right">{inr(i.taxable)}</td><td className="text-right">{inr(i.cgst)}</td><td className="text-right">{inr(i.sgst)}</td><td className="text-right font-semibold">{inr(i.total)}</td><td>{i.payment_method}</td>
                <td><a href={`/print/bill/${i.id}`} target="_blank" className="text-xs text-brand-700">View</a></td></tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function sum(xs: Inv[] | undefined, k: "taxable" | "cgst" | "sgst") { return (xs ?? []).reduce((s, x) => s + Number(x[k]), 0).toFixed(2); }
