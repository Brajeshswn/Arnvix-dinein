"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { sb } from "@/lib/supabase";
import { downloadCsv, inr0 } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";

type PRow = { id: string; name: string; slug: string; city: string | null; state: string | null; status: string; access: string;
  plan_id: string; billing_cycle: string; trial_ends_at: string | null; paid_until: string | null; owner_name: string | null; owner_phone: string | null;
  owner_email: string | null; email: string | null; created_at: string; signup_source: string; tables: number; staff: number; orders_30d: number;
  gmv_30d: number; last_order_at: string | null; sub_revenue: number };

const d = (x: string | null) => (x ? new Date(x).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit", timeZone: "Asia/Kolkata" }) : "—");

function List() {
  const q = useSearchParams();
  const [rows, setRows] = useState<PRow[] | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(q.get("f") ?? "all");
  useEffect(() => { sb().rpc("platform_restaurants").then(({ data }) => setRows(data ?? [])); }, []);
  const shown = useMemo(() => (rows ?? []).filter((r) =>
    (filter === "all" || r.status === filter || r.access === filter) &&
    (!search || `${r.name} ${r.city} ${r.owner_name} ${r.owner_email} ${r.owner_phone}`.toLowerCase().includes(search.toLowerCase()))), [rows, search, filter]);

  function exportCsv() {
    downloadCsv("restaurants.csv", [["Name", "City", "State", "Owner", "Email", "Phone", "Plan", "Cycle", "Status", "Access", "Trial ends", "Paid until", "Tables", "Staff", "Orders 30d", "GMV 30d", "Subscription revenue", "Signed up", "Source"],
      ...shown.map((r) => [r.name, r.city, r.state, r.owner_name, r.owner_email, r.owner_phone, r.plan_id, r.billing_cycle, r.status, r.access, d(r.trial_ends_at), d(r.paid_until), r.tables, r.staff, r.orders_30d, r.gmv_30d, r.sub_revenue, d(r.created_at), r.signup_source])]);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto text-2xl font-bold">Restaurants</h1>
        <button onClick={exportCsv} className="btn-ghost">⬇ CSV</button><Link href="/platform/restaurants/new" className="btn-primary">➕ Add restaurant</Link></div>
      <div className="flex flex-wrap gap-2">
        <input className="input !w-72" placeholder="Search name, city, owner, phone…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {["all", "trial", "active", "trial_expired", "expired", "suspended", "cancelled"].map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${filter === f ? "border-brand-600 bg-brand-50 text-brand-700" : "border-stone-200 bg-white"}`}>{f.replace("_", " ")}</button>))}
      </div>
      {!rows ? <p className="text-stone-500">Loading…</p> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase text-stone-500"><tr>
              <th className="p-3">Restaurant</th><th>Owner</th><th>Plan</th><th>Status</th><th>Trial / paid until</th><th className="text-right">Tables</th><th className="text-right">Orders 30d</th><th className="text-right">GMV 30d</th><th className="pr-3 text-right">Last order</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id} className="border-t border-stone-100 hover:bg-stone-50">
                <td className="p-3"><Link href={`/platform/restaurants/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.name}</Link>
                  <div className="text-xs text-stone-500">{[r.city, r.state].filter(Boolean).join(", ")} · {r.signup_source === "self" ? "self signup" : "added by admin"}</div></td>
                <td><div>{r.owner_name}</div><div className="text-xs text-stone-500">{r.owner_email}{r.owner_phone ? ` · ${r.owner_phone}` : ""}</div></td>
                <td className="capitalize">{r.plan_id}<div className="text-xs text-stone-500">{r.billing_cycle}</div></td>
                <td><StatusBadge s={r.status} /> {r.access !== "ok" && r.access !== r.status && <StatusBadge s={r.access} />}</td>
                <td className="text-xs">{r.status === "trial" ? `Trial to ${d(r.trial_ends_at)}` : r.paid_until ? `Paid to ${d(r.paid_until)}` : "—"}</td>
                <td className="text-right">{r.tables}</td><td className="text-right">{r.orders_30d}</td><td className="text-right">{inr0(r.gmv_30d)}</td>
                <td className="pr-3 text-right text-xs">{d(r.last_order_at)}</td>
              </tr>))}
              {shown.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-stone-500">No restaurants match.</td></tr>}</tbody>
          </table>
        </div>)}
    </div>
  );
}
export default function Page() { return <Suspense fallback={null}><List /></Suspense>; }
