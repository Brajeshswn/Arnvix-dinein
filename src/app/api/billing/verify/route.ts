import { serverSb } from "@/lib/server-supabase";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { allow, bad, clientIp, isRzpTriple, readJson, tooMany } from "@/lib/guard";

export async function POST(req: Request) {
  if (!(await allow(`billverify:ip:${clientIp(req.headers)}`, 30, 600))) return tooMany();
  const b = await readJson(req);
  const o = b?.razorpay_order_id, p = b?.razorpay_payment_id, s = b?.razorpay_signature;
  if (!isRzpTriple(o, p, s)) return bad();
  if (!verifyPaymentSignature(o as string, p as string, s as string)) return bad("Signature mismatch");
  const { data, error } = await serverSb().rpc("gateway_sub_mark_paid", { p_secret: process.env.GATEWAY_SECRET!, p_order: o, p_payment: p });
  if (error || !data) return Response.json({ error: "Could not activate the plan. Please contact support with payment ID " + p }, { status: 500 });
  return Response.json(data);
}
