"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useLive, useStaff } from "@/components/staff";
import { downloadCsv, errMsg, inr, inr0, istDateTime } from "@/lib/format";
import type { InventoryItem } from "@/lib/types";

type Txn = { id: number; inventory_item_id: string; change: number; reason: string; note: string | null; created_at: string };

export default function Inventory() {
  const { restaurant, isAdmin } = useStaff();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [txns, setTxns] = useState<Txn[]>([]);
  const [adj, setAdj] = useState<{ item: InventoryItem; reason: "purchase" | "wastage" | "adjustment" } | null>(null);
  const [qty, setQty] = useState(""); const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [i, t] = await Promise.all([sb().from("inventory_items").select("*").order("name"), sb().from("inventory_txns").select("*").order("created_at", { ascending: false }).limit(40)]);
    setItems(i.data ?? []); setTxns(t.data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  useLive(["menu_items"], restaurant.id, load);

  const name = (id: string) => items.find((i) => i.id === id)?.name ?? "";
  const low = items.filter((i) => Number(i.stock) <= Number(i.reorder_level));
  const value = items.reduce((s, i) => s + Math.max(0, Number(i.stock)) * Number(i.cost_per_unit), 0);
  const suggest = (i: InventoryItem) => Math.max(0, Number(i.reorder_level) * 3 - Number(i.stock));

  async function submit() {
    if (!adj) return;
    const n = Number(qty); if (!n) return;
    const change = adj.reason === "wastage" ? -Math.abs(n) : adj.reason === "purchase" ? Math.abs(n) : n - Number(adj.item.stock);
    const { error } = await sb().rpc("staff_adjust_stock", { p_item: adj.item.id, p_change: change, p_reason: adj.reason, p_note: note || null });
    setMsg(error ? errMsg(error) : `${adj.item.name} updated`); setAdj(null); setQty(""); setNote(""); load();
  }
  async function addItem() {
    const n = prompt("Ingredient name"); if (!n) return;
    const unit = prompt("Unit (kg, L, pcs)", "kg") || "kg";
    const { error } = await sb().from("inventory_items").insert({ restaurant_id: restaurant.id, name: n, unit, stock: 0, reorder_level: 0 });
    setMsg(error ? errMsg(error) : "Added. Use Purchase to add stock."); load();
  }
  async function editField(i: InventoryItem, field: "reorder_level" | "cost_per_unit") {
    const v = prompt(field === "reorder_level" ? `Reorder level for ${i.name} (${i.unit})` : `Cost per ${i.unit} for ${i.name} (₹)`, String(i[field]));
    if (v === null || isNaN(Number(v))) return;
    await sb().from("inventory_items").update({ [field]: Number(v) }).eq("id", i.id); load();
  }
  function purchaseList() {
    downloadCsv(`purchase-list-${new Date().toISOString().slice(0, 10)}.csv`, [["Item", "Unit", "In stock", "Reorder level", "Suggested qty", "Est. cost"],
      ...low.map((i) => [i.name, i.unit, Number(i.stock), Number(i.reorder_level), suggest(i), (suggest(i) * Number(i.cost_per_unit)).toFixed(2)])]);
  }
  const waText = encodeURIComponent(`Purchase list - ${restaurant.name}\n` + low.map((i) => `• ${i.name}: ${suggest(i)} ${i.unit}`).join("\n"));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold">Inventory</h1>
        {isAdmin && <button onClick={addItem} className="btn-ghost">+ Ingredient</button>}
      </div>
      {msg && <div className="mb-3 rounded-lg bg-stone-900 px-3 py-2 text-sm text-white" onClick={() => setMsg(null)}>{msg}</div>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-stone-500">Stock value</div><div className="text-2xl font-black">{inr0(value)}</div></div>
        <div className="card p-4"><div className="text-xs text-stone-500">Items below reorder level</div><div className={`text-2xl font-black ${low.length ? "text-red-600" : ""}`}>{low.length}</div></div>
        <div className="card p-4"><div className="text-xs text-stone-500">Auto purchase list</div>
          <div className="mt-1 flex gap-2"><button disabled={!low.length} onClick={purchaseList} className="btn-ghost !py-1 text-xs">Download CSV</button>
            <a aria-disabled={!low.length} href={`https://wa.me/?text=${waText}`} target="_blank" className="btn-green !py-1 text-xs">Share on WhatsApp</a></div></div>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500"><tr><th className="p-3">Ingredient</th><th>In stock</th><th>Reorder at</th><th>Cost / unit</th><th>Value</th><th>Status</th>{isAdmin && <th className="pr-3 text-right">Actions</th>}</tr></thead>
          <tbody>
            {items.map((i) => { const isLow = Number(i.stock) <= Number(i.reorder_level); return (
              <tr key={i.id} className="border-t border-stone-100">
                <td className="p-3 font-medium">{i.name}</td>
                <td className={isLow ? "font-bold text-red-600" : ""}>{Number(i.stock).toLocaleString("en-IN")} {i.unit}</td>
                <td><button disabled={!isAdmin} onClick={() => editField(i, "reorder_level")} className="hover:underline">{Number(i.reorder_level)} {i.unit}</button></td>
                <td><button disabled={!isAdmin} onClick={() => editField(i, "cost_per_unit")} className="hover:underline">{inr(i.cost_per_unit)}</button></td>
                <td>{inr0(Math.max(0, Number(i.stock)) * Number(i.cost_per_unit))}</td>
                <td>{Number(i.stock) <= 0 ? <span className="badge bg-red-600 text-white">Out</span> : isLow ? <span className="badge bg-red-100 text-red-700">Low</span> : <span className="badge bg-green-100 text-green-800">OK</span>}</td>
                {isAdmin && <td className="space-x-1 whitespace-nowrap pr-3 text-right">
                  <button onClick={() => setAdj({ item: i, reason: "purchase" })} className="btn-ghost !px-2 !py-1 text-xs">+ Purchase</button>
                  <button onClick={() => setAdj({ item: i, reason: "wastage" })} className="btn-ghost !px-2 !py-1 text-xs">− Wastage</button>
                  <button onClick={() => setAdj({ item: i, reason: "adjustment" })} className="btn-ghost !px-2 !py-1 text-xs">Count</button></td>}
              </tr>); })}
          </tbody>
        </table>
      </div>
      <h2 className="mb-2 mt-6 font-bold">Recent stock movements</h2>
      <div className="card divide-y divide-stone-100 text-sm">
        {txns.map((t) => <div key={t.id} className="flex items-center gap-3 px-4 py-2"><span className="w-40 text-xs text-stone-500">{istDateTime(t.created_at)}</span><span className="flex-1">{name(t.inventory_item_id)}</span>
          <span className="badge bg-stone-100 capitalize text-stone-700">{t.reason.replace("_", " ")}</span><span className={`w-20 text-right font-mono ${Number(t.change) < 0 ? "text-red-600" : "text-green-700"}`}>{Number(t.change) > 0 ? "+" : ""}{Number(t.change)}</span></div>)}
        {!txns.length && <p className="p-4 text-stone-500">No movements yet. Stock is deducted automatically as orders come in.</p>}
      </div>

      {adj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setAdj(null)}>
          <div className="w-full max-w-sm rounded-xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-bold capitalize">{adj.reason === "adjustment" ? "Physical count" : adj.reason}: {adj.item.name}</h2>
            <p className="text-xs text-stone-500">Current stock {Number(adj.item.stock)} {adj.item.unit}</p>
            <label className="label mt-4">{adj.reason === "adjustment" ? `Counted stock (${adj.item.unit})` : `Quantity (${adj.item.unit})`}</label>
            <input autoFocus type="number" step="0.001" className="input" value={qty} onChange={(e) => setQty(e.target.value)} />
            <label className="label mt-3">Note</label><input className="input" placeholder={adj.reason === "purchase" ? "Supplier / invoice no." : "Reason"} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="mt-4 flex justify-end gap-2"><button onClick={() => setAdj(null)} className="btn-ghost">Cancel</button><button onClick={submit} className="btn-primary">Save</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
