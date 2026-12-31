import Link from "next/link";
import { SiteFooter, SiteHeader, getPublicData } from "@/components/site";
import { inr0 } from "@/lib/format";
import { hasYearly, planAmount } from "@/lib/pricing";
import { InstallApp } from "@/components/install-app";

export const revalidate = 300;

const FEATURES = [
  ["📱", "QR table ordering", "Guests scan the table QR, browse a veg/non-veg marked menu, order and track every dish live. No app download."],
  ["💳", "UPI & online payments", "Razorpay checkout for UPI, cards and netbanking. Bills close and tables free up automatically when payment lands."],
  ["👨‍🍳", "Kitchen Display + KOT", "Orders reach the kitchen in real time with sound alerts, station filters, late-order highlights and 80mm KOT printing."],
  ["🧾", "GST tax invoices", "CGST/SGST split, SAC 996331, FY-wise invoice numbers, B2B GSTIN, amount in words, thermal-printer bill format."],
  ["📦", "Recipe-based inventory", "Stock deducts per plate as orders come in. Dishes switch off when an ingredient runs out; auto purchase list on WhatsApp."],
  ["📈", "Reports for owners", "Live dashboard, item-wise sales, busy hours, payment mix, GST summary and invoice register export for your CA or Tally."],
];

export default async function Home() {
  const { plans, co } = await getPublicData();
  return (
    <main>
      <section className="bg-gradient-to-br from-stone-900 via-stone-900 to-brand-700 text-white">
        <div className="mx-auto max-w-6xl px-6 py-6">
          <SiteHeader dark />
          <div className="grid items-center gap-10 py-16 lg:grid-cols-2">
            <div>
              <h1 className="text-4xl font-black leading-tight md:text-5xl">Scan. Order. Pay.<br /><span className="text-brand-500">Your restaurant runs itself.</span></h1>
              <p className="mt-4 max-w-lg text-lg text-stone-300">Restaurant management built for India: QR ordering, UPI payments, live kitchen display, GST billing, inventory and reports in one place.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="/signup" className="btn-primary !px-6 !py-3 text-base">Start {co?.trial_days ?? 14}-day free trial</a>
                <a href="/demo" className="btn-ghost !px-6 !py-3 text-base">▶ Try live demo, no sign-up</a>
                <InstallApp className="btn-ghost !border-white/30 !bg-white/10 !px-6 !py-3 text-base !text-white" />
              </div>
              <p className="mt-3 text-sm text-stone-400">No card needed · Set up in minutes · Works on any phone, tablet or PC</p>
            </div>
            <div className="hidden rounded-2xl bg-white/5 p-6 ring-1 ring-white/10 lg:block">
              <ol className="space-y-4 text-sm">
                {["Guest scans the QR on table T4", "Orders Paneer Tikka + 2 Butter Naan", "KOT #27 pops up on the kitchen screen with a bell", "Chef marks it ready, waiter serves", "Guest pays ₹462 by UPI from their phone", "GST invoice SRK/26-27/00213 generated, table freed, stock updated"].map((s, i) => (
                  <li key={i} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold">{i + 1}</span><span className="text-stone-200">{s}</span></li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-center text-3xl font-black">Everything a restaurant needs, automated</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([icon, t, d]) => (
            <div key={t} className="card p-6"><div className="text-3xl">{icon}</div><h3 className="mt-3 text-lg font-bold">{t}</h3><p className="mt-2 text-sm text-stone-600">{d}</p></div>
          ))}
        </div>
        <div className="card mt-10 grid gap-6 p-6 md:grid-cols-4">
          {[["Owner", "Dashboard, reports, menu, settings"], ["Captain / Waiter", "Floor plan, add items, guest requests"], ["Kitchen", "KDS, KOT print, 86 dishes, stock"], ["Cashier", "Bills, discounts, Cash/UPI/Card settle"]].map(([r, d]) => (
            <div key={r}><div className="font-bold">{r}</div><div className="text-sm text-stone-600">{d}</div></div>))}
        </div>
      </section>
      <section id="pricing" className="bg-white py-16">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-center text-3xl font-black">Simple pricing for every restaurant</h2>
          <p className="mt-2 text-center text-stone-600">Start free for {co?.trial_days ?? 14} days. {plans.some(hasYearly) ? "Pay monthly or yearly." : "Then pay monthly for the tables you have."} Prices exclude 18% GST.</p>
          <div className={`mt-10 grid gap-5 ${plans.length === 1 ? "mx-auto max-w-md" : "md:grid-cols-3"}`}>
            {plans.map((p) => (
              <div key={p.id} className={`card flex flex-col p-6 ${p.is_popular ? "ring-2 ring-brand-500" : ""}`}>
                <div className="flex items-center justify-between"><h3 className="text-xl font-bold">{p.name}</h3>{p.is_popular && plans.length > 1 && <span className="badge bg-brand-600 text-white">Most popular</span>}</div>
                <p className="text-sm text-stone-500">{p.tagline}</p>
                <div className="mt-4 text-4xl font-black">{inr0(p.price_monthly)}<span className="text-base font-medium text-stone-500">{p.per_table ? "/table/month" : "/month"}</span></div>
                {hasYearly(p) && <div className="text-xs text-stone-500">or {inr0(p.price_yearly)}{p.per_table ? "/table" : ""}/year</div>}
                {p.per_table && <>
                  <p className="mt-1 text-sm font-semibold text-stone-700">Minimum {p.min_tables} tables, so from {inr0(planAmount(p, "monthly", 0))}/month</p>
                  <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                    {[1, 2, 3].map((k) => k * (p.min_tables ?? 10)).map((n) => (
                      <div key={n} className="rounded-lg bg-stone-100 p-2"><dt className="text-xs text-stone-500">{n} tables</dt><dd className="font-bold">{inr0(planAmount(p, "monthly", n))}</dd></div>))}
                  </dl></>}
                <ul className="mt-4 flex-1 space-y-2 text-sm">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
                <Link href={`/signup?plan=${p.id}`} className={`${p.is_popular ? "btn-primary" : "btn-dark"} mt-6 w-full`}>Start free trial</Link>
              </div>))}
          </div>
          <p className="mt-6 text-center text-sm text-stone-500">Need a chain or custom setup? <Link href="/contact" className="underline">Talk to us</Link>.</p>
        </div>
      </section>
      <section className="mx-auto max-w-4xl px-6 py-16">
        <h2 className="text-center text-2xl font-black">Questions</h2>
        <div className="mt-6 space-y-3">
          {[["Do guests need to download an app?", "No. They scan the QR on the table and the menu opens in their phone's browser."],
            ["Which printers work?", "Any 80mm thermal printer connected to the kitchen or billing PC, or a Bluetooth printer through the browser's print dialog."],
            ["Does it handle GST?", "Yes. Bills show CGST and SGST, invoice numbers restart every financial year, and the GST summary exports for your CA."],
            ["Where does guest payment money go?", "Straight to your own Razorpay or UPI account. We never hold your money."],
            ["Can I cancel anytime?", "Yes. There's no lock-in. See the refund policy for details."]].map(([q, a]) => (
            <details key={q} className="card p-4"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-sm text-stone-600">{a}</p></details>))}
        </div>
      </section>
      <SiteFooter co={co} />
    </main>
  );
}
