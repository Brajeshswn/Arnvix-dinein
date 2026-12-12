import { LegalPage, getPublicData } from "@/components/site";

export const revalidate = 300;
export const metadata = { title: "Service Delivery Policy · Arnvix Dinein" };

export default async function Page() {
  const { co } = await getPublicData();
  return (
    <LegalPage title="Service Delivery Policy" co={co}>
        <p>Arnvix Dinein is software delivered online. Nothing is shipped physically.</p>
        <ul><li>Your account is active as soon as signup is complete, and you can start using it right away.</li><li>Paid plans activate immediately after successful payment. The tax invoice is available in Plan &amp; Billing.</li><li>QR stickers are printed by you from the Tables &amp; QR page. Optional onboarding help is provided remotely.</li><li>If your plan does not activate within 1 hour of payment, contact {co?.email} with your payment ID.</li></ul>
    </LegalPage>
  );
}
