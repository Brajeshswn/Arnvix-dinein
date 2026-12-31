export type Restaurant = {
  id: string; name: string; legal_name: string | null; address: string | null; phone: string | null; email: string | null;
  gstin: string | null; fssai: string | null; upi_vpa: string | null; upi_payee: string | null;
  service_charge_pct: number; default_gst_rate: number; auto_accept_orders: boolean; auto_print_kot: boolean;
  demo_mode: boolean; invoice_prefix: string; bill_footer: string | null;
  slug: string | null; status: "trial" | "active" | "suspended" | "cancelled"; plan_id: string; billing_cycle: "monthly" | "yearly";
  trial_ends_at: string | null; paid_until: string | null; suspended_reason: string | null; owner_name: string | null;
  owner_phone: string | null; city: string | null; state: string | null; logo_url: string | null; brand_color: string | null;
  signup_source: string; created_at: string;
};
export type Plan = { id: string; name: string; tagline: string | null; price_monthly: number; price_yearly: number;
  max_tables: number | null; max_staff: number | null; features: string[]; is_active: boolean; is_popular: boolean; sort: number;
  per_table?: boolean; min_tables?: number };
export type Access = { access: "ok" | "trial_expired" | "expired" | "suspended" | "cancelled"; status: Restaurant["status"]; plan: Plan;
  billing_cycle: "monthly" | "yearly"; trial_ends_at: string | null; paid_until: string | null; suspended_reason: string | null;
  tables: number; staff: number };
export type SubInvoice = { id: string; restaurant_id: string; invoice_no: string | null; plan_id: string; cycle: string; months: number; tables?: number | null;
  period_start: string | null; period_end: string | null; taxable: number; cgst: number; sgst: number; igst: number; total: number;
  status: "pending" | "paid" | "failed" | "void"; provider: string; provider_order_id: string | null; provider_payment_id: string | null;
  note: string | null; bill_to: Record<string, string | null> | null; paid_at: string | null; created_at: string };
export type PlatformSettings = { id: number; company_name: string; legal_name: string | null; gstin: string | null; address: string | null;
  state: string | null; email: string | null; phone: string | null; website: string | null; invoice_prefix: string; sac: string;
  gst_rate: number; trial_days: number; grace_days: number; demo_payments: boolean; updated_at?: string };
export const INDIAN_STATES = ["Andaman and Nicobar Islands","Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chandigarh","Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jammu and Kashmir","Jharkhand","Karnataka",
  "Kerala","Ladakh","Lakshadweep","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Puducherry","Punjab",
  "Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal"];
export type DiningTable = { id: string; restaurant_id: string; label: string; area: string; seats: number; qr_token: string;
  status: "free" | "occupied" | "bill_requested"; is_active: boolean; sort: number };
export type Category = { id: string; restaurant_id: string; name: string; sort: number; is_active: boolean };
export type MenuItem = { id: string; restaurant_id: string; category_id: string | null; name: string; description: string | null;
  price: number; gst_rate: number; is_veg: boolean; is_available: boolean; is_bestseller: boolean; auto_disabled: boolean;
  image_url: string | null; station: string; prep_minutes: number; sort: number };
export type OrderItem = { id: string; order_id: string; menu_item_id: string | null; name: string; price: number; gst_rate: number;
  qty: number; is_veg: boolean; note: string | null };
export type OrderStatus = "placed" | "accepted" | "preparing" | "ready" | "served" | "cancelled";
export type Order = { id: string; restaurant_id: string; bill_id: string; table_id: string | null; kot_no: number; status: OrderStatus;
  source: "qr" | "staff"; note: string | null; customer_name: string | null; created_at: string; updated_at: string; ready_at: string | null;
  order_items?: OrderItem[] };
export type Bill = { id: string; restaurant_id: string; table_id: string | null; status: "open" | "paid" | "cancelled"; invoice_no: string | null;
  customer_name: string | null; customer_phone: string | null; customer_gstin: string | null; subtotal: number; discount: number;
  service_charge: number; taxable: number; cgst: number; sgst: number; round_off: number; total: number;
  payment_method: string | null; payment_ref: string | null; opened_at: string; paid_at: string | null; paid_amount?: number };
export type ServiceRequest = { id: string; restaurant_id: string; table_id: string; kind: "waiter" | "water" | "bill" | "cleaning";
  status: "open" | "done"; created_at: string };
export type InventoryItem = { id: string; restaurant_id: string; name: string; unit: string; stock: number; reorder_level: number;
  cost_per_unit: number; updated_at: string };
export type Staff = { user_id: string; restaurant_id: string; name: string; role: "owner" | "manager" | "cashier" | "kitchen" | "waiter" };
