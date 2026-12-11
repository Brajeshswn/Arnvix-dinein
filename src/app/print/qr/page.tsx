"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useStaff } from "@/components/staff";
import { QR, tableUrl } from "@/components/qr";
import type { DiningTable } from "@/lib/types";

export default function QrSheet() {
  const { restaurant } = useStaff();
  const [tables, setTables] = useState<DiningTable[]>([]);
  useEffect(() => { sb().from("dining_tables").select("*").eq("is_active", true).order("sort").then(({ data }) => setTables(data ?? [])); }, []);
  return (
    <>
      <style>{`@page { size: A4; margin: 10mm; }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[190mm] justify-between"><button onClick={() => window.print()} className="btn-dark">🖨️ Print stickers</button>
        <span className="text-sm text-stone-600">{tables.length} tables · cut along the borders and stick on each table</span></div>
      <div className="mx-auto grid max-w-[190mm] grid-cols-3 gap-3 bg-white p-3 print:p-0">
        {tables.map((t) => (
          <div key={t.id} className="flex break-inside-avoid flex-col items-center rounded-xl border-2 border-dashed border-stone-400 p-3 text-center">
            <div className="text-sm font-black text-brand-700">{restaurant.name}</div>
            <div className="text-xs text-stone-600">Scan to see menu, order & pay</div>
            <div className="my-2"><QR value={tableUrl(t.qr_token)} size={150} /></div>
            <div className="text-2xl font-black">Table {t.label}</div>
            <div className="text-[10px] text-stone-500">UPI · Cards · Cash accepted</div>
            <div className="text-[9px] text-stone-400">Powered by Arnvix Dinein</div>
          </div>
        ))}
      </div>
    </>
  );
}
