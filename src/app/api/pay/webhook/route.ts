import { serverSb } from "@/lib/server-supabase";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { RE_RZP_ORDER, RE_RZP_PAYMENT } from "@/lib/guard";

// Razorpay webhook: subscribe to payment.captured and order.paid. Handles guest bills and restaurant subscriptions.
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 256 * 1024) return new Response("too large", { status: 413 });
  const raw = await req.text();
  if (raw.length > 256 * 1024) return new Response("too large", { status: 413 });
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return new Response("invalid signature", { status: 400 });
  let evt: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; method?: string } } } };
  try { evt = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const pay = evt?.payload?.payment?.entity;
  if ((evt.event === "payment.captured" || evt.event === "order.paid") && pay?.order_id && RE_RZP_ORDER.test(pay.order_id) && pay.id && RE_RZP_PAYMENT.test(pay.id)) {
    const secret = process.env.GATEWAY_SECRET!;
    // Subscription invoice first (returns null when the order is not a subscription), then guest bills.
    const { data: sub } = await serverSb().rpc("gateway_sub_mark_paid", { p_secret: secret, p_order: pay.order_id, p_payment: pay.id });
    if (!sub) {
      const method = pay.method && /^[a-z_]{1,20}$/i.test(pay.method) ? `Razorpay (${pay.method.toUpperCase()})` : "Razorpay";
      await serverSb().rpc("gateway_mark_paid", {
        p_secret: secret, p_provider_order: pay.order_id, p_payment_id: pay.id, p_method: method,
      });
    }
  }
  return new Response("ok");
}
