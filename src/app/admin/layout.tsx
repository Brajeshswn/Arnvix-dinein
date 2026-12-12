"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { StaffProvider, useStaff } from "@/components/staff";
import { sb } from "@/lib/supabase";
import { brandStyle, DEMO_RESTAURANT_ID } from "@/lib/brand";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: "📊", roles: ["owner", "manager", "cashier"] },
  { href: "/admin/floor", label: "Floor & Billing", icon: "🪑", roles: ["owner", "manager", "cashier", "waiter"] },
  { href: "/admin/kitchen", label: "Kitchen Display", icon: "👨‍🍳", roles: ["owner", "manager", "kitchen", "waiter"] },
  { href: "/admin/menu", label: "Menu", icon: "📋", roles: ["owner", "manager", "kitchen"] },
  { href: "/admin/inventory", label: "Inventory", icon: "📦", roles: ["owner", "manager", "kitchen"] },
  { href: "/admin/reports", label: "Reports & GST", icon: "📈", roles: ["owner", "manager"] },
  { href: "/admin/tables", label: "Tables & QR", icon: "🔳", roles: ["owner", "manager"] },
  { href: "/admin/staff", label: "Staff logins", icon: "👥", roles: ["owner", "manager"] },
  { href: "/admin/settings", label: "Settings", icon: "⚙️", roles: ["owner", "manager"] },
  { href: "/admin/billing", label: "Plan & Billing", icon: "💳", roles: ["owner", "manager"] },
];

const daysLeft = (d: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86400000) : null);

function AccessBanner() {
  const { access, isAdmin } = useStaff();
  if (access.access !== "ok") return null;
  if (access.status === "trial") {
    const d = daysLeft(access.trial_ends_at);
    if (d === null) return null;
    return (
      <div className="no-print bg-brand-50 px-4 py-1.5 text-center text-xs text-brand-700">
        Free trial: <b>{d} day{d === 1 ? "" : "s"} left</b> on the {access.plan.name} plan.
        {isAdmin && <> <Link href="/admin/billing" className="font-bold underline">Choose a plan</Link></>}
      </div>
    );
  }
  const d = daysLeft(access.paid_until);
  if (d !== null && d <= 7) return (
    <div className="no-print bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
      {d >= 0 ? <>Your subscription renews in <b>{d} day{d === 1 ? "" : "s"}</b>.</> : <>Your subscription ended {-d} day(s) ago. You are in the grace period.</>}
      {isAdmin && <> <Link href="/admin/billing" className="font-bold underline">Renew now</Link></>}
    </div>
  );
  return null;
}

function Locked() {
  const { access, isAdmin } = useStaff();
  const reason = {
    trial_expired: "Your free trial has ended.",
    expired: "Your subscription has expired.",
    suspended: "This account has been suspended.",
    cancelled: "This account has been cancelled.",
    ok: "",
  }[access.access];
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <div className="card p-8">
        <div className="text-5xl">🔒</div>
        <h1 className="mt-3 text-xl font-bold">{reason}</h1>
        {access.suspended_reason && <p className="mt-2 text-sm text-stone-600">Reason: {access.suspended_reason}</p>}
        <p className="mt-2 text-sm text-stone-600">Guests can&apos;t place QR orders until the subscription is active. Your menu, tables and reports are safe.</p>
        {isAdmin && ["trial_expired", "expired"].includes(access.access)
          ? <Link href="/admin/billing" className="btn-primary mt-5">Choose a plan and pay</Link>
          : <p className="mt-4 text-sm font-semibold">Please contact {isAdmin ? "Arnvix Dinein support" : "your restaurant owner"}.</p>}
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { staff, restaurant, access } = useStaff();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => n.roles.includes(staff.role));
  const locked = access.access !== "ok" && !path.startsWith("/admin/billing");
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
    <div className="flex min-h-screen" style={brandStyle(restaurant.brand_color) as CSSProperties}>
      <aside className="no-print hidden w-60 shrink-0 flex-col bg-stone-900 lg:flex">
        <div className="border-b border-stone-800 p-4">
          <div className="text-xl font-black text-brand-500">Arnvix<span className="text-white"> Dinein</span></div>
          <div className="mt-1 flex items-center gap-2 truncate text-xs text-stone-400">
            {restaurant.logo_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={restaurant.logo_url} alt="" className="h-5 w-5 rounded object-cover" />}
            {restaurant.name}
          </div>
          <div className="mt-1 text-[10px] uppercase tracking-wide text-stone-500">{access.plan.name} plan · {access.status}</div>
        </div>
        <div className="flex-1">{nav}</div>
        <div className="border-t border-stone-800 p-4 text-xs text-stone-400">
          <div className="font-semibold text-stone-200">{staff.name}</div><div className="capitalize">{staff.role}</div>
          <button onClick={() => sb().auth.signOut()} className="mt-2 text-brand-500 hover:underline">Sign out</button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between bg-stone-900 px-4 py-3 text-white lg:hidden">
          <button onClick={() => setOpen(!open)} className="text-xl" aria-label="Menu">☰</button>
          <span className="font-bold">{restaurant.name}</span>
          <button onClick={() => sb().auth.signOut()} className="text-xs text-brand-500">Sign out</button>
        </header>
        {open && <div className="no-print bg-stone-900 lg:hidden">{nav}</div>}
        <AccessBanner />
        {restaurant.id === DEMO_RESTAURANT_ID
          ? <div className="no-print bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
              Live demo: you are the <b className="capitalize">{staff.role}</b>. Changes are wiped every night.{" "}
              <Link href="/demo" className="font-bold underline">Switch role</Link>
            </div>
          : restaurant.demo_mode && <div className="no-print bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">Demo mode: guests can simulate UPI payments. Turn it off in Settings before going live.</div>}
        <main className="flex-1 p-4 lg:p-6">{locked ? <Locked /> : children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <StaffProvider><Shell>{children}</Shell></StaffProvider>;
}
