import { LegalPage, getPublicData } from "@/components/site";

export const revalidate = 300;
export const metadata = { title: "Privacy Policy · Arnvix Dinein" };

export default async function Page() {
  const { co } = await getPublicData();
  return (
    <LegalPage title="Privacy Policy" co={co}>
        <p>This policy explains how {co?.legal_name ?? "Arnvix Technology"} collects and uses personal data in Arnvix Dinein, in line with India&apos;s Digital Personal Data Protection Act, 2023 and the IT Act, 2000.</p>
        <h2>What we collect</h2><ul><li><b>Restaurant accounts:</b> owner and staff names, email, phone, business address, GSTIN and billing details.</li><li><b>Guests:</b> when a guest orders by QR, the order, table, optional name and payment status. Guests do not need an account.</li><li><b>Payments:</b> processed by our payment partner (Razorpay). We receive payment IDs and status, never full card or UPI PINs.</li><li><b>Technical data:</b> logs, device and browser information needed for security and troubleshooting.</li></ul>
        <h2>Why we use it</h2><ul><li>To provide the service, process orders and generate bills and invoices.</li><li>To bill subscriptions and meet tax and legal obligations.</li><li>To give support, keep the service secure and improve it.</li></ul>
        <h2>Roles</h2><p>For guest data inside a restaurant&apos;s account, the restaurant decides how it is used and we process it on the restaurant&apos;s behalf. For restaurant account and billing data, we are responsible.</p>
        <h2>Sharing</h2><p>We share data only with service providers that run the service (cloud hosting and database, payment gateway, email), under confidentiality obligations, or when required by law. We do not sell personal data.</p>
        <h2>Storage and security</h2><p>Data is stored with reputable cloud providers, encrypted in transit, with access controls that keep each restaurant&apos;s data separate. We keep data while the account is active and as required for tax records (usually 8 years for invoices), then delete or anonymise it.</p>
        <h2>Your rights</h2><p>You can ask to access, correct or delete your personal data, withdraw consent, or raise a grievance. Write to our Grievance Officer at {co?.email}. We respond within 30 days.</p>
        <h2>Contact</h2><p>{co?.legal_name ?? co?.company_name}, {co?.address}. Email: {co?.email}.</p>
    </LegalPage>
  );
}
