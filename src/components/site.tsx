import Link from "next/link";
import { serverSb } from "@/lib/server-supabase";
import type { Plan, PlatformSettings } from "@/lib/types";

export async function getPublicData() {
  const db = serverSb();
  const [{ data: plans }, { data: co }] = await Promise.all([
    db.from("plans").select("*").eq("is_active", true).order("sort"),
    db.from("platform_settings").select("*").single(),
  ]);
  return { plans: (plans ?? []) as Plan[], co: co as PlatformSettings | null };
}

export function SiteHeader({ dark = false }: { dark?: boolean }) {
  // Compact on phones so both buttons always fit (360px wide screens and the Android app).
  return (
    <div className={`flex items-center justify-between gap-2 ${dark ? "text-white" : ""}`}>
      <Link href="/" className="shrink-0 whitespace-nowrap text-lg font-black text-brand-500 sm:text-2xl">Arnvix<span className={dark ? "text-white" : "text-stone-900"}> Dinein</span></Link>
      <nav className="flex min-w-0 items-center gap-1.5 text-sm sm:gap-2">
        <Link href="/#pricing" className="hidden px-2 font-semibold sm:inline">Pricing</Link>
        <Link href="/contact" className="hidden px-2 font-semibold sm:inline">Contact</Link>
        <a href="/login" className={`btn-ghost !px-3 !py-1.5 !text-xs sm:!px-4 sm:!py-2 sm:!text-sm ${dark ? "!border-white/30 !bg-white/10 !text-white" : ""}`}>Login</a>
        <a href="/signup" className="btn-primary whitespace-nowrap !px-3 !py-1.5 !text-xs sm:!px-4 sm:!py-2 sm:!text-sm"><span className="sm:hidden">Free trial</span><span className="hidden sm:inline">Start free trial</span></a>
      </nav>
    </div>
  );
}

export function SiteFooter({ co }: { co: PlatformSettings | null }) {
  return (
    <footer className="border-t border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-stone-600">
        <div><div className="font-bold text-stone-900">Arnvix Dinein</div><div>© {new Date().getFullYear()} {co?.legal_name ?? co?.company_name ?? "Arnvix Technology"}</div></div>
        <nav className="flex flex-wrap gap-4">
          <Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/refund">Refunds & cancellation</Link>
          <Link href="/shipping">Service delivery</Link><Link href="/contact">Contact</Link>
        </nav>
      </div>
    </footer>
  );
}

export function LegalPage({ title, co, children }: { title: string; co: PlatformSettings | null; children: React.ReactNode }) {
  return (
    <main>
      <div className="border-b border-stone-200 bg-white"><div className="mx-auto max-w-6xl px-6 py-4"><SiteHeader /></div></div>
      <article className="mx-auto max-w-3xl space-y-4 px-6 py-10 text-[15px] leading-relaxed text-stone-700 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-stone-900 [&_li]:ml-5 [&_li]:list-disc">
        <h1 className="text-3xl font-black text-stone-900">{title}</h1>
        <p className="text-sm text-stone-500">Last updated: {new Date(co?.updated_at ?? Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</p>
        {children}
      </article>
      <SiteFooter co={co} />
    </main>
  );
}
