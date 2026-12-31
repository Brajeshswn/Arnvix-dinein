import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { StaleGuard } from "@/components/stale-guard";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Arnvix Dinein · Restaurant management",
  description: "QR ordering, kitchen display, GST billing, inventory and reports for Indian restaurants.",
  applicationName: "Arnvix Dinein",
  appleWebApp: { capable: true, title: "Dinein", statusBarStyle: "default" },
  icons: { icon: "/app-icon/192", apple: "/app-icon/180" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ea580c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans"><StaleGuard />{children}</body>
    </html>
  );
}
