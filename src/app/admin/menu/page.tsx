"use client";
import { useCallback, useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useLive, useStaff } from "@/components/staff";
import { errMsg, inr0 } from "@/lib/format";
import type { Category, InventoryItem, MenuItem } from "@/lib/types";
import { ImagePicker } from "@/components/image-picker";

type Recipe = { inventory_item_id: string; qty: number };
const blank = (rid: string, cat: string | null): Partial<MenuItem> => ({ restaurant_id: rid, category_id: cat, name: "", description: "", price: 0, gst_rate: 5,
  is_veg: true, is_available: true, is_bestseller: false, station: "Kitchen", prep_minutes: 15, sort: 99, image_url: null });

/** Unsplash links carry their size, so ask for a small copy: the list shows 40px photos */
const thumb = (url: string) => (url.startsWith("https://images.unsplash.com/") ? url.replace(/([?&])([wh])=\d+/g, "$1$2=120") : url);

export default function MenuPage() {
  const { restaurant, isAdmin } = useStaff();
  const [cats, setCats] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [inv, setInv] = useState<InventoryItem[]>([]);
  const [edit, setEdit] = useState<Partial<MenuItem> | null>(null);
  const [recipe, setRecipe] = useState<Recipe[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [c, m, i] = await Promise.all([sb().from("categories").select("*").order("sort"), sb().from("menu_items").select("*").order("sort"), sb().from("inventory_items").select("*").order("name")]);
    setCats(c.data ?? []); setItems(m.data ?? []); setInv(i.data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  useLive(["menu_items"], restaurant.id, load);

  async function toggle(m: MenuItem) {
    setItems((xs) => xs.map((x) => (x.id === m.id ? { ...x, is_available: !m.is_available } : x)));
    await sb().from("menu_items").update({ is_available: !m.is_available, auto_disabled: false }).eq("id", m.id);
  }
  async function openEdit(m: Partial<MenuItem>) {
    setErr(null); setEdit(m);
    if (m.id) { const { data } = await sb().from("recipe_lines").select("inventory_item_id, qty").eq("menu_item_id", m.id); setRecipe(data ?? []); }
    else setRecipe([]);
  }
  async function save() {
    if (!edit?.name || Number(edit.price) < 0) { setErr("Name and price are required"); return; }
    const row = { ...edit, price: Number(edit.price), gst_rate: Number(edit.gst_rate), prep_minutes: Number(edit.prep_minutes) };
    const { data, error } = edit.id ? await sb().from("menu_items").update(row).eq("id", edit.id).select().single() : await sb().from("menu_items").insert(row).select().single();
    if (error) { setErr(errMsg(error)); return; }
    await sb().from("recipe_lines").delete().eq("menu_item_id", data.id);
    const lines = recipe.filter((r) => r.inventory_item_id && Number(r.qty) > 0);
    if (lines.length) {
      const { error: e2 } = await sb().from("recipe_lines").insert(lines.map((r) => ({ ...r, qty: Number(r.qty), menu_item_id: data.id, restaurant_id: restaurant.id })));
      if (e2) { setErr(errMsg(e2)); return; }
    }
    setEdit(null); load();
  }
  async function remove() {
    if (!edit?.id || !confirm(`Delete ${edit.name}? Past bills keep their copy of the item.`)) return;
    await sb().from("menu_items").delete().eq("id", edit.id); setEdit(null); load();
  }
  async function addCat() {
    const name = prompt("New category name"); if (!name) return;
    await sb().from("categories").insert({ restaurant_id: restaurant.id, name, sort: cats.length + 1 }); load();
  }

  const shown = items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()));
  const groups = [...cats.map((c) => ({ id: c.id, name: c.name })), { id: null as string | null, name: "Uncategorised" }];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-bold">Menu</h1>
        <input className="input order-last sm:order-none sm:!w-56" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        {isAdmin && <><button onClick={addCat} className="btn-ghost">+ Category</button><button onClick={() => openEdit(blank(restaurant.id, cats[0]?.id ?? null))} className="btn-primary">+ Dish</button></>}
      </div>
      <p className="mb-4 text-sm text-stone-500">Switch a dish off and it disappears from guest ordering at once. Dishes with a recipe switch off automatically when an ingredient runs out and come back on when you restock.</p>
      {groups.map((g) => {
        const list = shown.filter((i) => i.category_id === g.id); if (!list.length) return null;
        return (
          <section key={g.id ?? "none"} className="mb-6">
            <h2 className="mb-2 font-bold">{g.name}</h2>
            <div className="card divide-y divide-stone-100">
              {list.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap">
                  {m.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumb(m.image_url)} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <div className="h-10 w-10 shrink-0 rounded-lg bg-stone-100" />}
                  <span className={m.is_veg ? "veg-dot" : "nonveg-dot"} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{m.name} {m.is_bestseller && <span className="badge bg-amber-100 text-amber-800">★</span>} {m.auto_disabled && <span className="badge bg-red-100 text-red-700">auto-off: out of stock</span>}</div>
                    <div className="text-xs text-stone-500">{m.station} · {m.prep_minutes} min · GST {Number(m.gst_rate)}%</div>
                  </div>
                  <div className="shrink-0 text-right font-semibold sm:w-20">{inr0(m.price)}</div>
                  <div className="flex w-full items-center justify-between gap-3 pl-[52px] sm:w-auto sm:pl-0">
                    <label className="flex cursor-pointer items-center gap-2 py-1 text-xs">
                      <input type="checkbox" className="peer sr-only" checked={m.is_available} onChange={() => toggle(m)} />
                      <span className="relative h-5 w-9 rounded-full bg-stone-300 transition peer-checked:bg-green-500 after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-4" />
                      <span className="w-14">{m.is_available ? "In stock" : "Off"}</span>
                    </label>
                    {isAdmin && <button onClick={() => openEdit(m)} className="btn-ghost !px-3 !py-1 text-xs">Edit</button>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {edit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEdit(null)}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">{edit.id ? "Edit dish" : "New dish"}</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="col-span-2"><label className="label">Name</label><input className="input" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div className="col-span-2"><label className="label">Description</label><textarea className="input" rows={2} value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></div>
              <div><label className="label">Price ₹ (excl. GST)</label><input type="number" className="input" value={edit.price ?? 0} onChange={(e) => setEdit({ ...edit, price: e.target.value as unknown as number })} /></div>
              <div><label className="label">GST %</label><select className="input" value={Number(edit.gst_rate)} onChange={(e) => setEdit({ ...edit, gst_rate: Number(e.target.value) })}>{[0, 5, 12, 18, 28].map((r) => <option key={r} value={r}>{r}%</option>)}</select></div>
              <div><label className="label">Category</label><select className="input" value={edit.category_id ?? ""} onChange={(e) => setEdit({ ...edit, category_id: e.target.value || null })}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div><label className="label">Kitchen station</label><input className="input" list="stations" value={edit.station ?? ""} onChange={(e) => setEdit({ ...edit, station: e.target.value })} />
                <datalist id="stations">{Array.from(new Set(items.map((i) => i.station))).map((s) => <option key={s} value={s} />)}</datalist></div>
              <div><label className="label">Prep time (min)</label><input type="number" className="input" value={edit.prep_minutes ?? 15} onChange={(e) => setEdit({ ...edit, prep_minutes: e.target.value as unknown as number })} /></div>
              <div><label className="label">Display order</label><input type="number" className="input" value={edit.sort ?? 0} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) })} /></div>
              <div className="col-span-2"><ImagePicker label="Dish photo (optional)" kind="dish" restaurantId={restaurant.id} value={edit.image_url} onChange={(url) => setEdit({ ...edit, image_url: url })} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.is_veg} onChange={(e) => setEdit({ ...edit, is_veg: e.target.checked })} /> Vegetarian</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.is_bestseller} onChange={(e) => setEdit({ ...edit, is_bestseller: e.target.checked })} /> Bestseller tag</label>
            </div>
            <div className="mt-5">
              <div className="flex items-center justify-between"><label className="label !mb-0">Recipe (auto stock deduction per plate)</label>
                <button onClick={() => setRecipe([...recipe, { inventory_item_id: "", qty: 0 }])} className="shrink-0 text-xs font-semibold text-brand-700">+ Ingredient</button></div>
              {recipe.map((r, idx) => (
                <div key={idx} className="mt-2 flex gap-2">
                  <select className="input" value={r.inventory_item_id} onChange={(e) => setRecipe(recipe.map((x, i) => (i === idx ? { ...x, inventory_item_id: e.target.value } : x)))}>
                    <option value="">Select ingredient</option>{inv.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select>
                  <input type="number" step="0.001" className="input !w-28" value={r.qty} onChange={(e) => setRecipe(recipe.map((x, i) => (i === idx ? { ...x, qty: e.target.value as unknown as number } : x)))} />
                  <button onClick={() => setRecipe(recipe.filter((_, i) => i !== idx))} className="px-2 text-red-600">✕</button>
                </div>
              ))}
            </div>
            {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
            <div className="mt-5 flex gap-2">
              {edit.id && <button onClick={remove} className="btn-ghost text-red-600">Delete</button>}
              <button onClick={() => setEdit(null)} className="btn-ghost ml-auto">Cancel</button><button onClick={save} className="btn-primary">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
