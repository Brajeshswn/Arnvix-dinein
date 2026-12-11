import { createClient } from "@supabase/supabase-js";

// Server-side client with the publishable key. Privileged payment RPCs are
// protected by GATEWAY_SECRET, which never leaves the server.
export function serverSb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
}
