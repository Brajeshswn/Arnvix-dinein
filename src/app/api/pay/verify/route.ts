import { serverSb } from "@/lib/server-supabase";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { allow, bad, clientIp, isRzpTriple, readJson, tooMany } from "@/lib/guard";

export async function POST(req: Request) {
  if (!(await allow(`payverify:ip:${clientIp(req.headers)}`, 30, 600))) return tooMany();
  const b = await readJson(req);
  const o = b?.razorpay_order_id, p = b?.razorpay_payment_id, s = b?.razorpay_signature;
  if (!isRzpTriple(o, p, s)) return bad();
  if (!verifyPaymentSignature(o as string, p as string, s as string)) return bad("Signature mismatch");
  const { data, error } = await serverSb().rpc("gateway_mark_paid", {
    p_secret: process.env.GATEWAY_SECRET!, p_provider_order: o, p_payment_id: p, p_method: "Razorpay",
  });
  if (error) return Response.json({ error: "Could not mark bill paid" }, { status: 500 });
  return Response.json(data);
}
