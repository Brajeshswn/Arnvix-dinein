import type { MetadataRoute } from "next";

// Keep search engines and polite scrapers away from private and per-table pages.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/$", "/demo", "/signup", "/login", "/privacy", "/terms", "/refund", "/shipping", "/contact"],
      disallow: ["/t/", "/admin", "/platform", "/print", "/invoice", "/api", "/setup-admin", "/onboard"] }],
  };
}
