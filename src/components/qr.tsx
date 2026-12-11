"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function tableUrl(token: string) {
  return `${typeof window !== "undefined" ? window.location.origin : ""}/t/${token}`;
}

export function QR({ value, size = 160 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string>("");
  useEffect(() => { QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: "M" }).then(setSrc); }, [value, size]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} width={size} height={size} alt="QR code" /> : <div style={{ width: size, height: size }} className="bg-stone-100" />;
}
