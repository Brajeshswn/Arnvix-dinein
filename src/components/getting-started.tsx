"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";

// Setup checklist for new restaurants; hides itself once every step is done.
export function GettingStarted() {
  const { restaurant, access, isAdmin } = useStaff();
  const [counts, setCounts] = useState<{ items: number; staff: number; orders: number } | null>(null);
  useEffect(() => {
    Promise.all([
      sb().from("menu_items").select("id", { count: "exact", head: true }),
      sb().from("staff").select("user_id", { count: "exact", head: true }),
      sb().from("orders").select("id", { count: "exact", head: true }),
    ]).then(([a, b, c]) => setCounts({ items: a.count ?? 0, staff: b.count ?? 0, orders: c.count ?? 0 }));
  }, []);
  if (!isAdmin || !counts) return null;
  const steps = [
    { done: counts.items >= 5, label: "Add your menu (dishes, prices, veg/non-veg)", href: "/admin/menu" },
    { done: !!(restaurant.gstin || restaurant.address) && !!restaurant.state, label: "Fill business details, GSTIN and state for bills", href: "/admin/settings" },
    { done: !!restaurant.upi_vpa, label: "Add your UPI ID so guests can pay", href: "/admin/settings" },
    { done: counts.staff > 1, label: "Add staff logins for kitchen, waiters and cashier", href: "/admin/staff" },
    { done: counts.orders > 0, label: "Print QR stickers and place a test order", href: "/admin/tables" },
    { done: access.status === "active", label: "Choose a plan before your trial ends", href: "/admin/billing" },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (left === 0) return null;
  return (
    <section className="card border-brand-100 bg-brand-50/50 p-5">
      <h2 className="font-bold">Get {restaurant.name} ready ({steps.length - left}/{steps.length} done)</h2>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.label}><Link href={s.href} className={`flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm ${s.done ? "border-green-200 text-stone-400 line-through" : "border-stone-200 hover:border-brand-500"}`}>
            <span>{s.done ? "✅" : "⬜"}</span>{s.label}</Link></li>))}
      </ol>
    </section>
  );
}
