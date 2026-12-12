import { serverSb } from "@/lib/server-supabase";
import { verifyPaymentSignature } from "@/lib/razorpay";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s } = b ?? {};
  if (![o, p, s].every((x) => typeof x === "string")) return Response.json({ error: "Bad request" }, { status: 400 });
  if (!verifyPaymentSignature(o, p, s)) return Response.json({ error: "Signature mismatch" }, { status: 400 });
  const { data, error } = await serverSb().rpc("gateway_sub_mark_paid", { p_secret: process.env.GATEWAY_SECRET!, p_order: o, p_payment: p });
  if (error || !data) return Response.json({ error: "Could not activate the plan. Please contact support with payment ID " + p }, { status: 500 });
  return Response.json(data);
}
