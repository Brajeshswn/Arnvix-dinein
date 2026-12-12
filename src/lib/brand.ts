// Per-restaurant brand colour: overrides the --color-brand-* CSS variables used by Tailwind utilities.
const HEX = /^#([0-9a-f]{6})$/i;

function mix(hex: string, target: number, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (target - c) * amount));
  return "#" + ch.map((c) => c.toString(16).padStart(2, "0")).join("");
}

export function brandStyle(color: string | null | undefined): Record<string, string> {
  if (!color || !HEX.test(color)) return {};
  return {
    "--color-brand-50": mix(color, 255, 0.92),
    "--color-brand-100": mix(color, 255, 0.82),
    "--color-brand-500": mix(color, 255, 0.15),
    "--color-brand-600": color,
    "--color-brand-700": mix(color, 0, 0.2),
  };
}

export const isHexColor = (c: string) => HEX.test(c);
