// Alert sounds, synthesised in the browser (no audio files to load).
// Each guest action has its own short, soft bell melody so staff can tell them apart by ear.
// Browsers keep audio muted until the person taps or types on the page, so one shared
// AudioContext is created and unlocked on the first interaction, and reused for every sound.

export type SoundKind = "order" | "waiter" | "water" | "bill" | "cleaning" | "ready" | "tap";

// [frequency Hz, start s, length s]
type Note = [number, number, number];
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, B5 = 987.77, C6 = 1046.5, D6 = 1174.66, E6 = 1318.51, G6 = 1567.98;

export const MELODIES: Record<SoundKind, { label: string; notes: Note[] }> = {
  order:    { label: "New order",       notes: [[C5, 0, 0.6], [E5, 0.13, 0.6], [G5, 0.26, 0.6], [C6, 0.39, 1.1]] },
  waiter:   { label: "Waiter called",   notes: [[E6, 0, 1.0], [C6, 0.42, 1.4]] },
  water:    { label: "Water",           notes: [[D6, 0, 0.35], [G6, 0.11, 0.35], [D6, 0.22, 0.35], [G6, 0.33, 0.7]] },
  bill:     { label: "Bill requested",  notes: [[G5, 0, 0.45], [B5, 0.12, 0.45], [D6, 0.24, 0.45], [G6, 0.36, 1.2]] },
  cleaning: { label: "Clean table",     notes: [[G5, 0, 0.8], [D5, 0.3, 0.8], [G5, 0.6, 1.1]] },
  ready:    { label: "Food ready",      notes: [[A5, 0, 0.6], [E6, 0.16, 1.2]] },
  tap:      { label: "Sent",            notes: [[A5, 0, 0.3], [E6, 0.09, 0.5]] },
};

let actx: AudioContext | null = null;
const listeners = new Set<() => void>();

export function audioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!actx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    actx = new C();
    actx.onstatechange = () => listeners.forEach((f) => f());
  }
  return actx;
}
export function onAudioState(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

export function unlockAudio() {
  try {
    const c = audioCtx(); if (!c) return;
    if (c.state !== "running") c.resume().catch(() => {});
    // a silent buffer started inside the gesture unlocks iOS Safari
    const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
  } catch {}
}

// One bell-like note: a fundamental plus two soft overtones with a quick attack and a long, smooth fade.
function bell(c: AudioContext, out: AudioNode, f: number, t: number, len: number, vol: number) {
  ([[1, 1], [2, 0.32], [3.01, 0.1]] as const).forEach(([mult, g0]) => {
    const o = c.createOscillator(); const g = c.createGain();
    o.type = "sine"; o.frequency.value = f * mult;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * g0, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len / (mult === 1 ? 1 : 1.8));
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.05);
  });
}

/** Play the melody for `kind`, `repeat` times. `volume` 0..1 */
export function playSound(kind: SoundKind, repeat = 1, volume = 0.7) {
  try {
    const c = audioCtx(); if (!c) return;
    if (c.state !== "running") c.resume().catch(() => {});
    const m = MELODIES[kind] ?? MELODIES.order;
    const span = Math.max(...m.notes.map(([, s, l]) => s + l * 0.6)) + 0.35;
    const out = c.createGain(); out.gain.value = 1; out.connect(c.destination);
    const t0 = c.currentTime + 0.04;
    for (let r = 0; r < repeat; r++) m.notes.forEach(([f, s, l]) => bell(c, out, f, t0 + r * span + s, l, volume));
  } catch {}
}
