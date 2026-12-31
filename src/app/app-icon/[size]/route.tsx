import { ImageResponse } from "next/og";

// App icon for phone and PC installs: orange tile with "AD".
export async function GET(req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const px = [180, 192, 512].includes(Number(size)) ? Number(size) : 512;
  const maskable = new URL(req.url).searchParams.has("maskable");
  const pad = maskable ? 0 : Math.round(px * 0.06);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: maskable ? "#ea580c" : "transparent" }}>
        <div style={{ width: px - pad * 2, height: px - pad * 2, borderRadius: maskable ? 0 : px * 0.22, background: "linear-gradient(135deg, #f97316, #c2410c)",
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "white" }}>
          <div style={{ fontSize: px * 0.36, fontWeight: 900, letterSpacing: -px * 0.01, lineHeight: 1 }}>AD</div>
          <div style={{ fontSize: px * 0.09, fontWeight: 700, marginTop: px * 0.03, opacity: 0.9 }}>DINEIN</div>
        </div>
      </div>
    ),
    { width: px, height: px, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
