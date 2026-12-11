"use client";
import type { ReactNode } from "react";
import { StaffProvider } from "@/components/staff";
export default function PrintLayout({ children }: { children: ReactNode }) {
  return <StaffProvider><div className="min-h-screen bg-stone-200 py-6 print:bg-white print:py-0">{children}</div></StaffProvider>;
}
