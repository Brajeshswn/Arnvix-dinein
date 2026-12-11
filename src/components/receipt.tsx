"use client";
import { useEffect, type ReactNode } from "react";

export function Receipt({ children, ready }: { children: ReactNode; ready: boolean }) {
  useEffect(() => {
    if (!ready) return;
    if (new URLSearchParams(location.search).get("auto") === "1") {
      setTimeout(() => { window.print(); }, 300);
      window.onafterprint = () => window.close();
    }
  }, [ready]);
  return (
    <>
      <style>{`@page { size: 80mm auto; margin: 3mm; }`}</style>
      <div className="no-print mx-auto mb-3 flex w-[80mm] justify-between">
        <button onClick={() => window.print()} className="btn-dark !py-1.5">🖨️ Print</button>
        <button onClick={() => window.close()} className="btn-ghost !py-1.5">Close</button>
      </div>
      <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-[12px] leading-snug text-black shadow print:w-full print:p-0 print:shadow-none">{children}</div>
    </>
  );
}
export const Hr = () => <div className="my-1.5 border-t border-dashed border-black" />;
