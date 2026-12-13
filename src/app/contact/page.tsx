import Link from "next/link";
import { LegalPage, getPublicData } from "@/components/site";

export const revalidate = 300;
export const metadata = { title: "Contact · Arnvix Dinein" };

// Same office details as the Contact section of arnvix.com.
const MAP_URL = "https://maps.google.com/?q=Hotel+Bliss+Jakariyapur+Patna";
const HOURS: [string, string][] = [
  ["Mon – Fri", "10:00 – 19:00"],
  ["Saturday", "10:00 – 16:00"],
  ["Sunday", "Closed"],
];

export default async function Page() {
  const { co } = await getPublicData();
  const email = co?.email || "info@arnvix.com";
  const phone = co?.phone || "+91 9934 38940";
  const address = co?.address || "In front of Hotel Bliss, Jakariyapur, Patna";
  const state = co?.state || "Bihar";
  return (
    <LegalPage title="Contact us" co={co}>
      <p>Want a demo, help setting up your restaurant, or support? We usually reply within one working day.</p>
      <div className="card space-y-3 p-5">
        <div><b>{co?.legal_name ?? co?.company_name ?? "ARNVIX Technology"}</b></div>
        <div>
          <div className="text-sm font-semibold text-stone-500">Email</div>
          <a className="underline" href={`mailto:${email}`}>{email}</a>
        </div>
        <div>
          <div className="text-sm font-semibold text-stone-500">Phone / WhatsApp</div>
          <a className="underline" href={`tel:${phone.replace(/\s+/g, "")}`}>{phone}</a>
        </div>
        <div>
          <div className="text-sm font-semibold text-stone-500">Office</div>
          <div>{address},</div>
          <div>{state}, India</div>
          <a className="font-semibold text-brand-700 underline" href={MAP_URL} target="_blank" rel="noopener noreferrer">Open in Google Maps →</a>
        </div>
        <div>
          <div className="text-sm font-semibold text-stone-500">Office hours</div>
          <table className="text-sm">
            <tbody>
              {HOURS.map(([d, h]) => (
                <tr key={d}><td className="pr-6">{d}</td><td>{h}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {co?.website && <div>Website: <a className="underline" href={co.website} target="_blank" rel="noopener noreferrer">{co.website.replace(/^https?:\/\//, "")}</a></div>}
        {co?.gstin && <div>GSTIN: {co.gstin}</div>}
      </div>
      <p>Ready to try it? <Link href="/signup" className="font-semibold text-brand-700 underline">Start your free trial</Link>.</p>
    </LegalPage>
  );
}
