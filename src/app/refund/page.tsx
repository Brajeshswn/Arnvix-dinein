import { LegalPage, getPublicData } from "@/components/site";

export const revalidate = 300;
export const metadata = { title: "Refund & Cancellation Policy · Arnvix Dinein" };

export default async function Page() {
  const { co } = await getPublicData();
  return (
    <LegalPage title="Refund & Cancellation Policy" co={co}>
        <h2>Free trial</h2><p>Every new restaurant gets a {co?.trial_days ?? 14}-day free trial. Nothing is charged during the trial, so try every feature before you pay.</p>
        <h2>Cancellation</h2><ul><li>You can cancel at any time by writing to {co?.email} or from your account. Your plan stays active until the end of the period you paid for, and it does not renew.</li><li>You can export your reports before cancelling. We keep your data for 90 days after cancellation in case you return, then delete it, except invoices we must keep by law.</li></ul>
        <h2>Refunds</h2><ul><li><b>Monthly plans:</b> fees for the current month are not refundable once the month has started.</li><li><b>Yearly plans:</b> if you cancel within 7 days of paying, we refund the full amount. After that, we refund the unused full months, minus a 10% processing fee.</li><li><b>Duplicate or failed payments:</b> refunded in full.</li><li>Approved refunds go back to the original payment method within 5 to 7 working days.</li></ul>
        <h2>Guest payments</h2><p>Payments that diners make for their food go to the restaurant&apos;s own account. For refunds of a meal, please contact the restaurant directly.</p>
        <h2>Contact</h2><p>Email {co?.email}{co?.phone ? ` or call ${co.phone}` : ""} with your restaurant name and invoice number.</p>
    </LegalPage>
  );
}
