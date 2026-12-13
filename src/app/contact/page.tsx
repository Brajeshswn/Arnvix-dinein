import Link from "next/link";
import { SiteFooter, getPublicData } from "@/components/site";

export const revalidate = 300;
export const metadata = { title: "Contact · Arnvix Dinein" };

// Same office details as the Contact section of arnvix.com.
const MAP_QUERY = "Hotel Bliss Jakariyapur Patna";
const MAP_URL = `https://maps.google.com/?q=${encodeURIComponent(MAP_QUERY)}`;
const MAP_EMBED = `https://maps.google.com/maps?q=${encodeURIComponent(MAP_QUERY)}&z=16&output=embed`;
// day 0 = Sunday; [open, close] in minutes after midnight IST
const HOURS: { label: string; days: number[]; open?: [number, number] }[] = [
  { label: "Monday – Friday", days: [1, 2, 3, 4, 5], open: [600, 1140] },
  { label: "Saturday", days: [6], open: [600, 960] },
  { label: "Sunday", days: [0] },
];
const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function nowIST() {
  const d = new Date(Date.now() + 330 * 60_000);
  return { day: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

const icon = "h-5 w-5";
const MailIcon = () => (<svg className={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>);
const PhoneIcon = () => (<svg className={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" /></svg>);
const PinIcon = () => (<svg className={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg>);
const ClockIcon = () => (<svg className={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
const ChatIcon = () => (<svg className={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.4A8.4 8.4 0 1 1 21 11.5Z" /></svg>);

export default async function Page() {
  const { co } = await getPublicData();
  const name = co?.legal_name ?? co?.company_name ?? "ARNVIX Technology";
  const email = co?.email || "info@arnvix.com";
  const phone = co?.phone || "+91 62071 85140";
  const digits = phone.replace(/\D/g, "");
  const address = co?.address || "In front of Hotel Bliss, Jakariyapur, Patna";
  const state = co?.state || "Bihar";

  const { day, min } = nowIST();
  const today = HOURS.find((h) => h.days.includes(day));
  const isOpen = !!today?.open && min >= today.open[0] && min < today.open[1];

  const cards = [
    { icon: <MailIcon />, label: "Email us", value: email, href: `mailto:${email}`, note: "We reply within one working day" },
    { icon: <PhoneIcon />, label: "Call or WhatsApp", value: phone, href: `tel:+${digits}`, note: "Mon – Sat, during office hours" },
    { icon: <PinIcon />, label: "Visit our office", value: address, sub: `${state}, India`, href: MAP_URL, note: "Open in Google Maps →", external: true },
  ];

  return (
    <main className="min-h-screen bg-stone-50">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-stone-950 via-stone-900 to-brand-700 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-brand-600/10 blur-3xl" />
        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-4 sm:px-6 sm:py-5">
          <Link href="/" className="whitespace-nowrap text-lg font-black text-brand-500 sm:text-2xl">Arnvix<span className="text-white"> Dinein</span></Link>
          <nav className="flex items-center gap-1.5 text-sm sm:gap-2">
            <Link href="/#pricing" className="hidden px-2 font-semibold sm:inline">Pricing</Link>
            <a href="/login" className="rounded-lg border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white sm:px-4 sm:py-2 sm:text-sm">Login</a>
            <a href="/signup" className="whitespace-nowrap rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 sm:px-4 sm:py-2 sm:text-sm"><span className="sm:hidden">Free trial</span><span className="hidden sm:inline">Start free trial</span></a>
          </nav>
        </div>
        <div className="relative mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pb-28 sm:pt-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-brand-100">
            Contact us
          </span>
          <h1 className="mt-5 max-w-2xl text-[2rem] font-black sm:text-5xl leading-tight tracking-tight">
            Let&apos;s get your restaurant <span className="text-brand-500">running smarter</span>.
          </h1>
          <p className="mt-4 max-w-xl text-base text-stone-300 sm:text-lg">
            A demo, help setting up, or support for your outlet. Talk to the {name} team in Patna.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:gap-3">
            <a href={`tel:+${digits}`} className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2 rounded-xl bg-white px-2 py-3 sm:px-5 text-sm font-bold text-stone-900 shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-brand-50"><PhoneIcon /> Call now</a>
            <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2 rounded-xl bg-green-600 px-2 py-3 sm:px-5 text-sm font-bold text-white shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-green-700"><ChatIcon /> WhatsApp</a>
            <a href={`mailto:${email}`} className="flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2 rounded-xl border border-white/25 bg-white/10 px-2 py-3 sm:px-5 text-sm font-bold text-white backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/20"><MailIcon /> Email</a>
          </div>
        </div>
      </section>

      {/* Contact cards */}
      <section className="relative mx-auto -mt-14 max-w-6xl px-4 sm:-mt-16 sm:px-6">
        <div className="grid gap-4 sm:gap-5 md:grid-cols-3">
          {cards.map((c) => (
            <a key={c.label} href={c.href} {...(c.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="group rounded-2xl border border-stone-200/80 bg-white p-5 shadow-xl sm:p-6 shadow-stone-900/5 transition hover:-translate-y-1 hover:border-brand-500/40 hover:shadow-2xl">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100 transition group-hover:bg-brand-600 group-hover:text-white">{c.icon}</div>
              <div className="mt-5 text-xs font-semibold uppercase tracking-[0.15em] text-stone-500">{c.label}</div>
              <div className="mt-1.5 break-words text-lg font-bold text-stone-900">{c.value}</div>
              {c.sub && <div className="text-lg font-bold text-stone-900">{c.sub}</div>}
              <div className="mt-3 text-sm text-stone-500 group-hover:text-brand-700">{c.note}</div>
            </a>
          ))}
        </div>
      </section>

      {/* Map + hours */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:col-span-3">
            <iframe title={`${name} office location`} src={MAP_EMBED} className="h-64 w-full sm:h-80 lg:h-full lg:min-h-[22rem]" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7 lg:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-900 text-white"><ClockIcon /></div>
                <h2 className="whitespace-nowrap text-lg font-bold text-stone-900">Office hours</h2>
              </div>
              <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${isOpen ? "bg-green-50 text-green-700 ring-1 ring-green-200" : "bg-stone-100 text-stone-600 ring-1 ring-stone-200"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isOpen ? "bg-green-500" : "bg-stone-400"}`} />
                {isOpen ? "Open now" : "Closed now"}
              </span>
            </div>
            <ul className="mt-6 divide-y divide-stone-100">
              {HOURS.map((h) => {
                const active = h === today;
                return (
                  <li key={h.label} className={`flex items-center justify-between py-3.5 text-[15px] ${active ? "font-semibold text-stone-900" : "text-stone-600"}`}>
                    <span className="flex items-center gap-2">{h.label}{active && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">Today</span>}</span>
                    <span className={h.open ? "tabular-nums" : "text-stone-400"}>{h.open ? `${fmt(h.open[0])} – ${fmt(h.open[1])}` : "Closed"}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-5 text-xs text-stone-500">All times are Indian Standard Time (IST).</p>
            {co?.website && (
              <a href={co.website} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                Visit {co.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} →
              </a>
            )}
            {co?.gstin && <p className="mt-3 text-xs text-stone-500">GSTIN: {co.gstin}</p>}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-stone-900 p-6 text-white sm:p-10 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-black">See Arnvix Dinein in action</h2>
            <p className="mt-1 text-stone-400">Try the live demo in one tap, or start your 14-day free trial.</p>
          </div>
          <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
            <Link href="/demo" className="inline-flex items-center justify-center whitespace-nowrap rounded-xl border border-white/20 bg-white/10 px-3 py-3 sm:px-5 text-sm font-bold transition hover:bg-white/20">Try the demo</Link>
            <Link href="/signup" className="inline-flex items-center justify-center whitespace-nowrap rounded-xl bg-brand-600 px-3 py-3 sm:px-5 text-sm font-bold transition hover:bg-brand-500">Start free trial</Link>
          </div>
        </div>
      </section>

      <SiteFooter co={co} />
    </main>
  );
}
