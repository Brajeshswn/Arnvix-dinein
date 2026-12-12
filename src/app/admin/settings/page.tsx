"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { errMsg } from "@/lib/format";
import Link from "next/link";
import { INDIAN_STATES, type Restaurant } from "@/lib/types";
import { isHexColor } from "@/lib/brand";

export default function Settings() {
  const { restaurant, reloadRestaurant } = useStaff();
  const [f, setF] = useState<Restaurant>(restaurant);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setF(restaurant); }, [restaurant]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (f.brand_color && !isHexColor(f.brand_color)) { setMsg("Brand colour must look like #ea580c"); return; }
    const editable = { name: f.name, legal_name: f.legal_name || null, address: f.address || null, phone: f.phone || null, email: f.email || null,
      fssai: f.fssai || null, bill_footer: f.bill_footer, invoice_prefix: f.invoice_prefix, upi_payee: f.upi_payee || null,
      auto_accept_orders: f.auto_accept_orders, auto_print_kot: f.auto_print_kot, demo_mode: f.demo_mode,
      city: f.city || null, state: f.state || null, logo_url: f.logo_url?.trim() || null, brand_color: f.brand_color || null,
      owner_name: f.owner_name || null, owner_phone: f.owner_phone || null };
    const { error } = await sb().from("restaurants").update({ ...editable, service_charge_pct: Number(f.service_charge_pct), default_gst_rate: Number(f.default_gst_rate),
      gstin: f.gstin?.toUpperCase() || null, upi_vpa: f.upi_vpa?.trim() || null }).eq("id", f.id);
    setMsg(error ? errMsg(error) : "Settings saved"); reloadRestaurant();
  }
  const txt = (k: keyof Restaurant, label: string, ph = "", span = false) => (
    <div className={span ? "sm:col-span-2" : ""}><label className="label">{label}</label>
      <input className="input" placeholder={ph} value={(f[k] as string | number | null) ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>);
  const chk = (k: keyof Restaurant, label: string, help: string) => (
    <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3"><input type="checkbox" className="mt-1" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />
      <span><span className="block text-sm font-semibold">{label}</span><span className="text-xs text-stone-500">{help}</span></span></label>);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>
      <form onSubmit={save} className="space-y-6">
        <section className="card p-5"><h2 className="mb-4 font-bold">Business details (printed on bills)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {txt("name", "Restaurant name")}{txt("legal_name", "Legal name")}{txt("address", "Address", "", true)}
            {txt("phone", "Phone")}{txt("email", "Email")}{txt("gstin", "GSTIN", "09ABCDE1234F1Z5")}{txt("fssai", "FSSAI licence no.")}
            {txt("city", "City")}
            <div><label className="label">State (decides CGST+SGST or IGST)</label>
              <select className="input" value={f.state ?? ""} onChange={(e) => setF({ ...f, state: e.target.value })}>
                <option value="">Select state</option>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
            {txt("owner_name", "Owner name")}{txt("owner_phone", "Owner mobile")}
            {txt("bill_footer", "Bill footer message", "", true)}
          </div></section>
        <section className="card p-5"><h2 className="mb-4 font-bold">Branding (guest menu, staff app and QR stickers)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {txt("logo_url", "Logo image URL", "https://…/logo.png")}
            <div><label className="label">Brand colour</label>
              <div className="flex gap-2"><input type="color" className="h-10 w-14 rounded border border-stone-300" value={f.brand_color && isHexColor(f.brand_color) ? f.brand_color : "#ea580c"}
                onChange={(e) => setF({ ...f, brand_color: e.target.value })} />
                <input className="input" placeholder="#ea580c" value={f.brand_color ?? ""} onChange={(e) => setF({ ...f, brand_color: e.target.value })} /></div></div>
          </div>
          <p className="mt-2 text-xs text-stone-500">Guests see your logo and colour when they scan the table QR.</p></section>
        <section className="card p-5"><h2 className="mb-4 font-bold">Tax & billing</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {txt("default_gst_rate", "GST % on service charge")}{txt("service_charge_pct", "Service charge %", "0 = none")}{txt("invoice_prefix", "Invoice prefix")}
          </div>
          <p className="mt-2 text-xs text-stone-500">Invoices are numbered per financial year, e.g. {f.invoice_prefix}/26-27/00001. Prices are exclusive of GST; CGST and SGST are split equally.</p></section>
        <section className="card p-5"><h2 className="mb-4 font-bold">Payments</h2>
          <div className="grid gap-3 sm:grid-cols-2">{txt("upi_vpa", "UPI ID (VPA) for direct UPI", "yourshop@okhdfcbank")}{txt("upi_payee", "UPI payee name")}</div>
          <p className="mt-2 text-xs text-stone-500">Razorpay keys are set as server environment variables. When they are present, guests pay online and bills close automatically.</p></section>
        <section className="card space-y-3 p-5"><h2 className="font-bold">Automation</h2>
          {chk("auto_accept_orders", "Auto-accept QR orders", "Orders go straight to the kitchen without a captain approving them.")}
          {chk("auto_print_kot", "Auto-print KOT", "The Kitchen Display opens the KOT print dialog for every new order. Keep it open on the kitchen PC with a thermal printer.")}
          {chk("demo_mode", "Demo mode", "Lets guests simulate UPI payment. Turn off before going live.")}
        </section>
        <div className="flex items-center gap-3"><button className="btn-primary">Save settings</button>{msg && <span className="text-sm">{msg}</span>}</div>
      </form>
      <p className="text-sm text-stone-500">Manage logins in <Link href="/admin/staff" className="underline">Staff logins</Link> and your subscription in <Link href="/admin/billing" className="underline">Plan & Billing</Link>.</p>
    </div>
  );
}
