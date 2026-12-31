"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { errMsg } from "@/lib/format";
import type { Plan } from "@/lib/types";

export default function Plans() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => { const { data } = await sb().from("plans").select("*").order("sort"); setPlans(data ?? []); }, []);
  useEffect(() => { load(); }, [load]);
  const set = (i: number, patch: Partial<Plan>) => setPlans(plans.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function save(p: Plan) {
    const { error } = await sb().from("plans").upsert({ ...p, price_monthly: Number(p.price_monthly), price_yearly: Number(p.price_yearly), min_tables: Math.max(1, Number(p.min_tables ?? 1)),
      max_tables: p.max_tables === null || String(p.max_tables) === "" ? null : Number(p.max_tables),
      max_staff: p.max_staff === null || String(p.max_staff) === "" ? null : Number(p.max_staff) });
    setMsg(error ? errMsg(error) : `${p.name} saved. Existing subscribers keep their current period; new prices apply on renewal.`); load();
  }
  function addPlan() {
    const id = prompt("Short ID for the new plan (lowercase, e.g. enterprise)")?.trim().toLowerCase();
    if (!id || !/^[a-z0-9-]+$/.test(id)) return;
    setPlans([...plans, { id, name: id[0].toUpperCase() + id.slice(1), tagline: "", price_monthly: 0, price_yearly: 0, max_tables: null, max_staff: null, features: [], is_active: false, is_popular: false, sort: plans.length + 1, per_table: false, min_tables: 1 }]);
  }
  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex items-center"><h1 className="mr-auto text-2xl font-bold">Plans & pricing</h1><button onClick={addPlan} className="btn-ghost">➕ New plan</button></div>
      <p className="text-sm text-stone-500">Prices are before 18% GST. Leave a limit empty for unlimited, and set the yearly price to 0 to sell monthly only. A per-table plan charges its price for each active table, and never for fewer than the minimum. These plans show on the public pricing page and in each restaurant&apos;s Billing page.</p>
      {msg && <div className="rounded-lg bg-stone-900 px-4 py-3 text-sm text-white">{msg}</div>}
      {plans.map((p, i) => (
        <div key={p.id} className="card grid gap-3 p-5 sm:grid-cols-6">
          <div className="sm:col-span-2"><label className="label">Name ({p.id})</label><input className="input" value={p.name} onChange={(e) => set(i, { name: e.target.value })} /></div>
          <div className="sm:col-span-4"><label className="label">Tagline</label><input className="input" value={p.tagline ?? ""} onChange={(e) => set(i, { tagline: e.target.value })} /></div>
          <div><label className="label">₹ / {p.per_table ? "table / " : ""}month</label><input type="number" className="input" value={p.price_monthly} onChange={(e) => set(i, { price_monthly: Number(e.target.value) })} /></div>
          <div><label className="label">₹ / {p.per_table ? "table / " : ""}year</label><input type="number" className="input" value={p.price_yearly} onChange={(e) => set(i, { price_yearly: Number(e.target.value) })} /></div>
          <div><label className="label">Max tables</label><input type="number" className="input" value={p.max_tables ?? ""} onChange={(e) => set(i, { max_tables: e.target.value === "" ? null : Number(e.target.value) })} /></div>
          <div><label className="label">Max staff</label><input type="number" className="input" value={p.max_staff ?? ""} onChange={(e) => set(i, { max_staff: e.target.value === "" ? null : Number(e.target.value) })} /></div>
          <div><label className="label">Min tables billed</label><input type="number" min={1} disabled={!p.per_table} className="input" value={p.min_tables ?? 1} onChange={(e) => set(i, { min_tables: Number(e.target.value) })} /></div>
          <div><label className="label">Order</label><input type="number" className="input" value={p.sort} onChange={(e) => set(i, { sort: Number(e.target.value) })} /></div>
          <div className="flex flex-col justify-end gap-1 text-sm">
            <label><input type="checkbox" checked={!!p.per_table} onChange={(e) => set(i, { per_table: e.target.checked })} /> Per table</label>
            <label><input type="checkbox" checked={p.is_active} onChange={(e) => set(i, { is_active: e.target.checked })} /> Available</label>
            <label><input type="checkbox" checked={p.is_popular} onChange={(e) => set(i, { is_popular: e.target.checked })} /> Highlight</label></div>
          <div className="sm:col-span-5"><label className="label">Features (one per line)</label>
            <textarea rows={4} className="input" value={p.features.join("\n")} onChange={(e) => set(i, { features: e.target.value.split("\n") })} /></div>
          <div className="flex items-end"><button onClick={() => save({ ...p, features: p.features.map((x) => x.trim()).filter(Boolean) })} className="btn-primary w-full">Save</button></div>
        </div>))}
    </div>
  );
}
