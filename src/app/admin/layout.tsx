"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { StaffProvider, useStaff } from "@/components/staff";
import { sb } from "@/lib/supabase";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: "📊", roles: ["owner", "manager", "cashier"] },
  { href: "/admin/floor", label: "Floor & Billing", icon: "🪑", roles: ["owner", "manager", "cashier", "waiter"] },
  { href: "/admin/kitchen", label: "Kitchen Display", icon: "👨‍🍳", roles: ["owner", "manager", "kitchen", "waiter"] },
  { href: "/admin/menu", label: "Menu", icon: "📋", roles: ["owner", "manager", "kitchen"] },
  { href: "/admin/inventory", label: "Inventory", icon: "📦", roles: ["owner", "manager", "kitchen"] },
  { href: "/admin/reports", label: "Reports & GST", icon: "📈", roles: ["owner", "manager"] },
  { href: "/admin/tables", label: "Tables & QR", icon: "🔳", roles: ["owner", "manager"] },
  { href: "/admin/settings", label: "Settings", icon: "⚙️", roles: ["owner", "manager"] },
];

function Shell({ children }: { children: ReactNode }) {
  const { staff, restaurant } = useStaff();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => n.roles.includes(staff.role));
  const nav = (
    <nav className="flex flex-col gap-1 p-3">
      {items.map((n) => {
        const active = n.href === "/admin" ? path === "/admin" : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-brand-600 text-white" : "text-stone-300 hover:bg-stone-800"}`}>
            <span>{n.icon}</span>{n.label}
          </Link>
        );
      })}
    </nav>
  );
  return (
    <div className="flex min-h-screen">
      <aside className="no-print hidden w-60 shrink-0 flex-col bg-stone-900 lg:flex">
        <div className="border-b border-stone-800 p-4">
          <div className="text-xl font-black text-brand-500">Arnvix<span className="text-white"> Dinein</span></div>
          <div className="mt-1 truncate text-xs text-stone-400">{restaurant.name}</div>
        </div>
        <div className="flex-1">{nav}</div>
        <div className="border-t border-stone-800 p-4 text-xs text-stone-400">
          <div className="font-semibold text-stone-200">{staff.name}</div><div className="capitalize">{staff.role}</div>
          <button onClick={() => sb().auth.signOut()} className="mt-2 text-brand-500 hover:underline">Sign out</button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between bg-stone-900 px-4 py-3 text-white lg:hidden">
          <button onClick={() => setOpen(!open)} className="text-xl">☰</button>
          <span className="font-bold">{restaurant.name}</span>
          <button onClick={() => sb().auth.signOut()} className="text-xs text-brand-500">Sign out</button>
        </header>
        {open && <div className="no-print bg-stone-900 lg:hidden">{nav}</div>}
        {restaurant.demo_mode && <div className="no-print bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">Demo mode: sample data, and guests can simulate UPI payments. Turn it off in Settings before going live.</div>}
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <StaffProvider><Shell>{children}</Shell></StaffProvider>;
}
