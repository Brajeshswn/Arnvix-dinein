"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { sb } from "@/lib/supabase";

const NAV = [
  { href: "/platform", label: "Overview", icon: "📊" },
  { href: "/platform/restaurants", label: "Restaurants", icon: "🏪" },
  { href: "/platform/restaurants/new", label: "Add restaurant", icon: "➕" },
  { href: "/platform/payments", label: "Subscription invoices", icon: "🧾" },
  { href: "/platform/plans", label: "Plans & pricing", icon: "💰" },
  { href: "/platform/settings", label: "Company & admins", icon: "⚙️" },
];

export default function PlatformLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [state, setState] = useState<"loading" | "ok" | "denied">("loading");
  const [email, setEmail] = useState("");
  useEffect(() => {
    (async () => {
      const { data: { session } } = await sb().auth.getSession();
      if (!session) { location.href = "/login?next=" + encodeURIComponent(location.pathname); return; }
      setEmail(session.user.email ?? "");
      const { data } = await sb().rpc("am_platform_admin");
      setState(data ? "ok" : "denied");
    })();
  }, []);
  if (state === "loading") return <div className="flex min-h-screen items-center justify-center text-stone-500">Loading…</div>;
  if (state === "denied") return (
    <div className="flex min-h-screen items-center justify-center p-6"><div className="card p-8 text-center">
      <h1 className="text-lg font-bold">Platform admins only</h1><p className="mt-2 text-sm text-stone-600">{email} is not an Arnvix Dinein admin.</p>
      <div className="mt-4 flex justify-center gap-2"><Link href="/admin" className="btn-ghost">Go to my restaurant</Link>
        <button className="btn-dark" onClick={() => sb().auth.signOut().then(() => (location.href = "/login"))}>Sign out</button></div></div></div>);
  return (
    <div className="flex min-h-screen">
      <aside className="no-print hidden w-60 shrink-0 flex-col bg-stone-950 lg:flex">
        <div className="border-b border-stone-800 p-4">
          <div className="text-xl font-black text-brand-500">Arnvix<span className="text-white"> Dinein</span></div>
          <div className="mt-1 text-[10px] font-bold uppercase tracking-widest text-stone-500">Platform admin</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-3">
          {NAV.map((n) => {
            const active = n.href === "/platform" ? path === n.href : n.href === "/platform/restaurants" ? path.startsWith(n.href) && !path.endsWith("/new") : path.startsWith(n.href);
            return <Link key={n.href} href={n.href} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-brand-600 text-white" : "text-stone-300 hover:bg-stone-800"}`}><span>{n.icon}</span>{n.label}</Link>;
          })}
        </nav>
        <div className="border-t border-stone-800 p-4 text-xs text-stone-400">{email}
          <button onClick={() => sb().auth.signOut().then(() => (location.href = "/login"))} className="mt-2 block text-brand-500 hover:underline">Sign out</button></div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="no-print flex gap-3 overflow-x-auto bg-stone-950 px-4 py-3 text-sm text-white lg:hidden">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="shrink-0">{n.icon} {n.label}</Link>)}
        </header>
        <main className="p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
