"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { Hr, Receipt } from "@/components/receipt";
import { istDateTime } from "@/lib/format";
import type { Order } from "@/lib/types";

export default function Kot() {
  const { id } = useParams<{ id: string }>();
  const { restaurant } = useStaff();
  const [o, setO] = useState<(Order & { dining_tables: { label: string; area: string } | null }) | null>(null);
  useEffect(() => { sb().from("orders").select("*, order_items(*), dining_tables(label, area)").eq("id", id).single().then(({ data }) => setO(data)); }, [id]);
  if (!o) return <p className="text-center">Loading…</p>;
  return (
    <Receipt ready>
      <div className="text-center"><div className="font-bold">{restaurant.name}</div><div className="text-[16px] font-black">KOT #{o.kot_no}</div></div>
      <Hr />
      <div className="flex justify-between text-[15px] font-black"><span>Table {o.dining_tables?.label}</span><span>{o.source === "qr" ? "QR" : "Staff"}</span></div>
      <div>{o.dining_tables?.area} · {istDateTime(o.created_at)}</div>
      {o.status === "cancelled" && <div className="mt-1 text-center text-[16px] font-black">*** CANCELLED ***</div>}
      <Hr />
      <table className="w-full"><thead><tr><th className="text-left">Qty</th><th className="text-left">Item</th></tr></thead><tbody>
        {o.order_items?.map((i) => <tr key={i.id} className="align-top"><td className="w-10 text-[15px] font-black">{i.qty}</td><td className="text-[14px] font-bold">{i.name}{i.note && <div className="text-[12px] font-normal">** {i.note}</div>}</td></tr>)}
      </tbody></table>
      {o.note && <><Hr /><div className="font-bold">Note: {o.note}</div></>}
      <Hr />
      <div className="text-center">Items: {o.order_items?.reduce((s, i) => s + i.qty, 0)}</div>
    </Receipt>
  );
}
