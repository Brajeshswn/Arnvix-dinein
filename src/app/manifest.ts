import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Arnvix Dinein",
    short_name: "Dinein",
    description: "QR ordering, kitchen display, GST billing and reports for restaurants.",
    start_url: "/login?source=app",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#1c1917",
    theme_color: "#ea580c",
    categories: ["business", "food", "productivity"],
    icons: [
      { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon/512?maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Floor & billing", url: "/admin/floor" },
      { name: "Kitchen display", url: "/admin/kitchen" },
      { name: "Live demo", url: "/demo" },
    ],
  };
}
