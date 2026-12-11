"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { QR, tableUrl } from "@/components/qr";
import { errMsg } from "@/lib/format";
import type { DiningTable } from "@/lib/types";

const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(9))).map((b) => b.toString(16).padStart(2, "0")).join("");

export default function Tables() {
  const { restaurant } = useStaff();
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [form, setForm] = useState({ label: "", area: "Main Hall", seats: 4 });
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => { const { data } = await sb().from("dining_tables").select("*").order("sort"); setTables(data ?? []); }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await sb().from("dining_tables").insert({ ...form, restaurant_id: restaurant.id, sort: tables.length + 1 });
    setMsg(error ? errMsg(error) : `Table ${form.label} added`); setForm({ ...form, label: "" }); load();
  }
  async function update(t: DiningTable, patch: Partial<DiningTable>) { await sb().from("dining_tables").update(patch).eq("id", t.id); load(); }
  async function regen(t: DiningTable) {
    if (!confirm(`Generate a new QR for ${t.label}? The old printed QR will stop working.`)) return;
    update(t, { qr_token: newToken() });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold">Tables & QR codes</h1>
        <Link href="/print/qr" target="_blank" className="btn-primary">🖨️ Print all QR stickers</Link>
      </div>
      <form onSubmit={add} className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div><label className="label">Table name</label><input required className="input !w-28" placeholder="T9" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></div>
        <div><label className="label">Area</label><input className="input !w-40" list="areas" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
          <datalist id="areas">{Array.from(new Set(tables.map((t) => t.area))).map((a) => <option key={a} value={a} />)}</datalist></div>
        <div><label className="label">Seats</label><input type="number" className="input !w-20" value={form.seats} onChange={(e) => setForm({ ...form, seats: Number(e.target.value) })} /></div>
        <button className="btn-dark">+ Add table</button>
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
      </form>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tables.map((t) => (
          <div key={t.id} className={`card flex gap-3 p-4 ${t.is_active ? "" : "opacity-50"}`}>
            <QR value={tableUrl(t.qr_token)} size={110} />
            <div className="min-w-0 flex-1">
              <div className="text-xl font-black">{t.label}</div>
              <div className="text-xs text-stone-500">{t.area} · {t.seats} seats</div>
              <a href={`/t/${t.qr_token}`} target="_blank" className="mt-1 block truncate text-xs text-brand-700 hover:underline">Open guest menu ↗</a>
              <div className="mt-2 flex flex-wrap gap-1">
                <button onClick={() => update(t, { is_active: !t.is_active })} className="btn-ghost !px-2 !py-1 text-xs">{t.is_active ? "Disable" : "Enable"}</button>
                <button onClick={() => regen(t)} className="btn-ghost !px-2 !py-1 text-xs">New QR</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
