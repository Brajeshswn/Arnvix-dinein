# Arnvix Dinein — Restaurant management for India

QR table ordering, UPI/Razorpay payments, live Kitchen Display (KOT), GST tax invoices, recipe-based inventory and owner reports.

Stack: Next.js 16 (App Router) · Supabase (Postgres, Auth, Realtime, RLS) · Razorpay · Vercel.

## How it works
- **Guest** scans the table QR → `/t/<qr_token>` → menu, cart, order, live status, running bill, pay.
- **Orders** are placed through `guest_place_order` (Postgres function): prices come from the DB, KOT numbers are daily, stock is deducted per recipe, dishes auto-switch off when an ingredient runs out.
- **Kitchen** (`/admin/kitchen`): realtime board, sound alert, station filter, late highlighting, auto-print KOT (80mm).
- **Floor & billing** (`/admin/floor`): live table map, add items (captain KOT), discount, customer GSTIN, settle Cash/UPI/Card, print GST invoice.
- **Payments**: `/api/pay/create` creates a Razorpay order, `/api/pay/verify` checks the signature, `/api/pay/webhook` handles `payment.captured`/`order.paid`. Paid → invoice number `PREFIX/YY-YY/00001`, table freed.
- **Reports** (`/admin/reports`): sales, item-wise, busy hours, payment mix, GST summary (SAC 996331), invoice register CSV.

## Setup
1. Apply `supabase/migrations/0001_init.sql`, then (optional) `supabase/seed.sql` for demo data.
2. `insert into private.app_config values ('gateway_secret', '<random>')` and set the same value as `GATEWAY_SECRET`.
3. Copy `.env.example` → `.env.local`, fill values. `npm i && npm run dev`.
4. Razorpay: set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; add webhook `https://<domain>/api/pay/webhook`.
5. Turn off **Demo mode** in Settings before going live.

Demo logins (password `Demo@1234`): owner@ / kitchen@ / waiter@ / cashier@example.com

## Repository status (31 Dec 2026)

Matches the live site (production deployment of 31 Dec, with the table lock) file for file, except these 11 files,
which are still older versions here (the newer copies could not be recovered from Vercel):

- `src/app/admin/settings/page.tsx`, `src/app/admin/staff/page.tsx`, `src/app/signup/page.tsx`, `src/app/contact/page.tsx`
- `src/app/print/bill/[id]/page.tsx`, `src/app/print/kot/[id]/page.tsx`, `src/lib/format.ts`
- missing entirely: `src/app/setup-admin/page.tsx`, `src/components/image-picker.tsx`, `src/components/install-app.tsx`, `src/lib/upload.ts`

Until those are restored, the repository will not build. Do not deploy from it; deploy from the live Vercel file list.
Database: migrations 0001-0004, 0006, 0007 (table lock and bill rules) and 0008 (per-table pricing) are here and applied live.
Migration 0005 (demo protection, photo uploads, setup-admin) was applied live but its SQL was not kept.
