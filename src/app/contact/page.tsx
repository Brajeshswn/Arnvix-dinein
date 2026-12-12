import Link from "next/link";
import { LegalPage, getPublicData } from "@/components/site";

export const revalidate = 300;
export const metadata = { title: "Contact · Arnvix Dinein" };

export default async function Page() {
  const { co } = await getPublicData();
  return (
    <LegalPage title="Contact us" co={co}>
      <p>Want a demo, help setting up your restaurant, or support? We usually reply within one working day.</p>
      <div className="card space-y-2 p-5">
        <div><b>{co?.legal_name ?? co?.company_name}</b></div>
        <div>{co?.address}{co?.state ? `, ${co.state}` : ""}</div>
        {co?.email && <div>Email: <a className="underline" href={`mailto:${co.email}`}>{co.email}</a></div>}
        {co?.phone && <div>Phone / WhatsApp: <a className="underline" href={`tel:${co.phone}`}>{co.phone}</a></div>}
        {co?.gstin && <div>GSTIN: {co.gstin}</div>}
      </div>
      <p>Ready to try it? <Link href="/signup" className="font-semibold text-brand-700 underline">Start your free trial</Link>.</p>
    </LegalPage>
  );
}
