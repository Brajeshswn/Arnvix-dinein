import { LegalPage, getPublicData } from "@/components/site";
import { inr0 } from "@/lib/format";
import { hasYearly } from "@/lib/pricing";

export const revalidate = 300;
export const metadata = { title: "Terms of Service · Arnvix Dinein" };

export default async function Page() {
  const { co, plans } = await getPublicData();
  const perTable = plans.find((p) => p.per_table);
  return (
    <LegalPage title="Terms of Service" co={co}>
        <p>These terms are an agreement between {co?.legal_name ?? "Arnvix Technology"} (&quot;we&quot;, &quot;Arnvix Dinein&quot;) and the restaurant or business that signs up (&quot;you&quot;). By creating an account or using the service you accept them.</p>
        <h2>1. The service</h2><p>Arnvix Dinein is software for restaurants: QR menus and ordering, kitchen display, billing and GST invoices, inventory, reports and staff logins, provided online on a subscription.</p>
        <h2>2. Accounts</h2><ul><li>You must give accurate business details, including GSTIN where you have one.</li><li>You are responsible for your staff logins and for keeping passwords private.</li><li>You must be at least 18 and authorised to act for the business.</li></ul>
        <h2>3. Free trial and subscription</h2><ul><li>New accounts get a free trial of {co?.trial_days ?? 14} days. No payment details are needed for the trial.</li><li>After the trial, a paid plan is needed to keep taking orders. Plans are billed monthly{plans.some(hasYearly) ? " or yearly" : ""} in advance, plus GST.</li>{perTable && <li>The price is {inr0(perTable.price_monthly)} per table per month. We bill for the active tables in your account on the day you pay, and for at least {perTable.min_tables} tables.</li>}<li>If a renewal is not paid, we give a grace period of {co?.grace_days ?? 3} days, then QR ordering stops until payment. Your data is kept.</li><li>We may change prices with 30 days&apos; notice. Changes apply from your next renewal.</li></ul>
        <h2>4. Your data</h2><p>Your menu, orders, bills, customers and reports belong to you. We process them only to run the service, as described in our <a className="underline" href="/privacy">Privacy Policy</a>. You can ask for an export at any time.</p>
        <h2>5. Your responsibilities</h2><ul><li>Prices, taxes, GST registration and filings, FSSAI licences and the food you serve are your responsibility. The software calculates tax from the rates you configure.</li><li>Payments from your guests go to your own payment gateway or UPI account. We do not hold your guests&apos; money.</li><li>Do not misuse the service, attempt to break its security or resell it without our written permission.</li></ul>
        <h2>6. Availability and support</h2><p>We aim for high availability but do not guarantee uninterrupted service. We provide support by email{co?.phone ? " and phone" : ""} on working days.</p>
        <h2>7. Liability</h2><p>To the extent allowed by law, our total liability for any claim is limited to the subscription fees you paid in the 3 months before the claim. We are not liable for indirect losses such as lost profit.</p>
        <h2>8. Suspension and termination</h2><p>You can cancel at any time from your account or by writing to us. We may suspend accounts for non-payment, misuse or legal reasons. Refunds follow our <a className="underline" href="/refund">Refund Policy</a>.</p>
        <h2>9. Governing law</h2><p>These terms are governed by the laws of India. Courts at the location of our registered office have jurisdiction.</p>
        <h2>10. Contact</h2><p>{co?.legal_name ?? co?.company_name}, {co?.address}. Email: {co?.email}{co?.phone ? `, phone: ${co.phone}` : ""}.</p>
    </LegalPage>
  );
}
