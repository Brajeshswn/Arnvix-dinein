import { rzpConfigured } from "@/lib/razorpay";
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ razorpay: rzpConfigured() });
}
