"use client";
import { INDIAN_STATES, type Plan } from "@/lib/types";
import { inr0 } from "@/lib/format";

export type RestaurantDraft = { name: string; city: string; state: string; phone: string; gstin: string; address: string;
  owner_name: string; owner_phone: string; tables: number; plan_id: string };

export const emptyDraft: RestaurantDraft = { name: "", city: "", state: "", phone: "", gstin: "", address: "",
  owner_name: "", owner_phone: "", tables: 8, plan_id: "growth" };

export function RestaurantFields({ f, set, plans, showOwner = true }: { f: RestaurantDraft; set: (f: RestaurantDraft) => void; plans: Plan[]; showOwner?: boolean }) {
  const t = (k: keyof RestaurantDraft, label: string, opts: { req?: boolean; ph?: string; span?: boolean; type?: string } = {}) => (
    <div className={opts.span ? "sm:col-span-2" : ""}><label className="label">{label}</label>
      <input className="input" required={opts.req} type={opts.type ?? "text"} placeholder={opts.ph} value={f[k] as string | number}
        onChange={(e) => set({ ...f, [k]: opts.type === "number" ? Number(e.target.value) : e.target.value })} /></div>);
  const plan = plans.find((p) => p.id === f.plan_id);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {t("name", "Restaurant name", { req: true, span: true, ph: "e.g. Spice Route Kitchen" })}
      {showOwner && <>{t("owner_name", "Owner name", { req: true })}{t("owner_phone", "Owner mobile", { req: true, ph: "+91 98xxxxxxx", type: "tel" })}</>}
      {t("city", "City", { req: true })}
      <div><label className="label">State</label>
        <select required className="input" value={f.state} onChange={(e) => set({ ...f, state: e.target.value })}>
          <option value="">Select state</option>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
      {t("address", "Address", { span: true })}
      {t("phone", "Restaurant phone", { type: "tel" })}{t("gstin", "GSTIN (optional)", { ph: "09ABCDE1234F1Z5" })}
      <div><label className="label">Plan</label>
        <select className="input" value={f.plan_id} onChange={(e) => set({ ...f, plan_id: e.target.value })}>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}: {inr0(p.price_monthly)}/month</option>)}</select></div>
      <div><label className="label">Number of tables {plan?.max_tables ? `(max ${plan.max_tables})` : ""}</label>
        <input className="input" type="number" min={1} max={plan?.max_tables ?? 200} value={f.tables} onChange={(e) => set({ ...f, tables: Number(e.target.value) })} /></div>
    </div>
  );
}
