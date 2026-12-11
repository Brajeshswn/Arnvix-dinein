import Link from "next/link";

const FEATURES = [
  ["📱", "QR table ordering", "Guests scan the table QR, browse a veg/non-veg marked menu, order and track every dish live. No app download."],
  ["💳", "UPI & online payments", "Razorpay checkout for UPI, cards and netbanking. Bills close and tables free up automatically when payment lands."],
  ["👨‍🍳", "Kitchen Display + KOT", "Orders reach the kitchen in real time with sound alerts, station filters, late-order highlights and 80mm KOT printing."],
  ["🧾", "GST tax invoices", "CGST/SGST split, SAC 996331, FY-wise invoice numbers, B2B GSTIN, amount in words, thermal-printer bill format."],
  ["📦", "Recipe-based inventory", "Stock deducts per plate as orders come in. Dishes switch off when an ingredient runs out; auto purchase list on WhatsApp."],
  ["📈", "Reports for owners", "Live dashboard, item-wise sales, busy hours, payment mix, GST summary and invoice register export for your CA or Tally."],
];

export default function Home() {
  const demo = process.env.NEXT_PUBLIC_DEMO_TABLE_TOKEN;
  return (
    <main>
      <section className="bg-gradient-to-br from-stone-900 via-stone-900 to-brand-700 text-white">
        <div className="mx-auto max-w-6xl px-6 py-6">
          <div className="flex items-center justify-between">
            <div className="text-2xl font-black text-brand-500">Arnvix<span className="text-white"> Dinein</span></div>
            <Link href="/login" className="btn-ghost !border-white/30 !bg-white/10 !text-white">Staff login</Link>
          </div>
          <div className="grid items-center gap-10 py-16 lg:grid-cols-2">
            <div>
              <h1 className="text-4xl font-black leading-tight md:text-5xl">Scan. Order. Pay.<br /><span className="text-brand-500">Your restaurant runs itself.</span></h1>
              <p className="mt-4 max-w-lg text-lg text-stone-300">Restaurant management built for India: QR ordering, UPI payments, live kitchen display, GST billing, inventory and reports in one place.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                {demo && <Link href={`/t/${demo}`} className="btn-primary !px-6 !py-3 text-base">Try guest ordering (Table T1)</Link>}
                <Link href="/login" className="btn-ghost !px-6 !py-3 text-base">Open owner dashboard</Link>
              </div>
              <p className="mt-3 text-sm text-stone-400">Demo staff logins on the login page · password <code className="text-white">Demo@1234</code></p>
            </div>
            <div className="hidden rounded-2xl bg-white/5 p-6 ring-1 ring-white/10 lg:block">
              <ol className="space-y-4 text-sm">
                {["Guest scans the QR on table T4", "Orders Paneer Tikka + 2 Butter Naan", "KOT #27 pops up on the kitchen screen with a beep", "Chef marks it ready, waiter serves", "Guest pays ₹462 by UPI from their phone", "GST invoice SRK/26-27/00213 generated, table freed, stock updated"].map((s, i) => (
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
      <footer className="border-t border-stone-200 py-6 text-center text-xs text-stone-500">Arnvix Dinein · demo build · sample data only</footer>
    </main>
  );
}
