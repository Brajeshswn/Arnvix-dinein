import { serverSb } from "@/lib/server-supabase";
import { verifyWebhookSignature } from "@/lib/razorpay";

// Razorpay webhook: subscribe to payment.captured and order.paid. Handles guest bills and restaurant subscriptions.
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return new Response("invalid signature", { status: 400 });
  const evt = JSON.parse(raw);
  const pay = evt?.payload?.payment?.entity;
  if ((evt.event === "payment.captured" || evt.event === "order.paid") && pay?.order_id) {
    const secret = process.env.GATEWAY_SECRET!;
    // Subscription invoice first (returns null when the order is not a subscription), then guest bills.
    const { data: sub } = await serverSb().rpc("gateway_sub_mark_paid", { p_secret: secret, p_order: pay.order_id, p_payment: pay.id });
    if (!sub) {
      const method = pay.method ? `Razorpay (${String(pay.method).toUpperCase()})` : "Razorpay";
      await serverSb().rpc("gateway_mark_paid", {
        p_secret: secret, p_provider_order: pay.order_id, p_payment_id: pay.id, p_method: method,
      });
    }
  }
  return new Response("ok");
}
