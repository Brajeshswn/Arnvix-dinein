import { serverSb } from "@/lib/server-supabase";
import { verifyWebhookSignature } from "@/lib/razorpay";

// Razorpay webhook: subscribe to payment.captured and order.paid.
// Makes payment confirmation reliable even if the guest closes the browser.
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return new Response("invalid signature", { status: 400 });
  const evt = JSON.parse(raw);
  const pay = evt?.payload?.payment?.entity;
  if ((evt.event === "payment.captured" || evt.event === "order.paid") && pay?.order_id) {
    const method = pay.method ? `Razorpay (${String(pay.method).toUpperCase()})` : "Razorpay";
    await serverSb().rpc("gateway_mark_paid", {
      p_secret: process.env.GATEWAY_SECRET!, p_provider_order: pay.order_id, p_payment_id: pay.id, p_method: method,
    });
  }
  return new Response("ok");
}
