// Light-and-shade keyframes and scroll → progress maths (ported from story_no1 demo vol1-ink-light.html).
// Pure: the UI feeds `c` = image centre as a fraction of the visible scroll height (0 top, 1 bottom).

export type TintKey = [string, number];
export interface LightKey {
  /** brightness */ b: number;
  /** saturation */ s: number;
  tint: TintKey;
  win: TintKey;
  shaft: TintKey;
  /** [colour, opacity, radius] */ glow: [string, number, number];
  vig: number;
  /** micro zoom */ z: number;
}
export type LightKeys = [LightKey, LightKey, LightKey];

export const PRESETS: Record<string, LightKeys> = {
  day_relight: [
    { b: 0.72, s: 0.8, tint: ["#24345e", 0.55], win: ["#8fa7d6", 0.18], shaft: ["#cfe0ff", 0], glow: ["#bcd0ff", 0.1, 0.3], vig: 0.45, z: 1.0 },
    { b: 1.05, s: 1.12, tint: ["#ffe9b8", 0.14], win: ["#fff2cc", 0.32], shaft: ["#fff0c2", 0.2], glow: ["#fff3cc", 0.3, 0.4], vig: 0.1, z: 1.035 },
    { b: 0.86, s: 1.15, tint: ["#ff6a2a", 0.5], win: ["#ff8a3d", 0.55], shaft: ["#ffab62", 0.3], glow: ["#ff9a4d", 0.5, 0.45], vig: 0.38, z: 1.0 },
  ],
  night_lamp: [
    { b: 0.62, s: 0.85, tint: ["#14224d", 0.6], win: ["#5f7fc0", 0.12], shaft: ["#000000", 0], glow: ["#ffb05a", 0.18, 0.22], vig: 0.55, z: 1.0 },
    { b: 0.98, s: 1.05, tint: ["#ffcf8c", 0.25], win: ["#7f9ad0", 0.22], shaft: ["#000000", 0], glow: ["#ffb866", 0.75, 0.5], vig: 0.25, z: 1.03 },
    { b: 0.66, s: 0.9, tint: ["#0f1c44", 0.65], win: ["#4b6cb0", 0.25], shaft: ["#000000", 0], glow: ["#ffa850", 0.22, 0.25], vig: 0.6, z: 1.0 },
  ],
  object_glow: [
    { b: 0.72, s: 0.85, tint: ["#2a2340", 0.4], win: ["#000000", 0], shaft: ["#000000", 0], glow: ["#ffb24d", 0.1, 0.18], vig: 0.35, z: 1.0 },
    { b: 1.0, s: 1.1, tint: ["#ffd9a0", 0.2], win: ["#000000", 0], shaft: ["#000000", 0], glow: ["#ffb24d", 0.7, 0.32], vig: 0.6, z: 1.05 },
    { b: 0.78, s: 0.95, tint: ["#5a2a1a", 0.35], win: ["#000000", 0], shaft: ["#000000", 0], glow: ["#ff9a40", 0.18, 0.2], vig: 0.45, z: 1.0 },
  ],
  city_dusk: [
    { b: 0.92, s: 1.1, tint: ["#ff8a4a", 0.4], win: ["#ff9a5a", 0.45], shaft: ["#000000", 0], glow: ["#ffd08a", 0.2, 0.35], vig: 0.25, z: 1.0 },
    { b: 1.02, s: 1.05, tint: ["#ffe2b0", 0.2], win: ["#c58ad6", 0.25], shaft: ["#000000", 0], glow: ["#ffd48c", 0.6, 0.55], vig: 0.15, z: 1.03 },
    { b: 0.7, s: 0.9, tint: ["#101d4a", 0.6], win: ["#3e66c9", 0.4], shaft: ["#000000", 0], glow: ["#ffcc80", 0.3, 0.45], vig: 0.5, z: 1.0 },
  ],
  spotlight: [
    { b: 0.6, s: 0.85, tint: ["#1a1d33", 0.45], win: ["#3c5aa8", 0.2], shaft: ["#000000", 0], glow: ["#fff1d0", 0.15, 0.2], vig: 0.65, z: 1.0 },
    { b: 0.98, s: 1.05, tint: ["#fff0d8", 0.15], win: ["#4a6cc0", 0.25], shaft: ["#000000", 0], glow: ["#fff3d6", 0.6, 0.3], vig: 0.55, z: 1.04 },
    { b: 0.66, s: 0.9, tint: ["#1a1d33", 0.5], win: ["#2c4790", 0.3], shaft: ["#000000", 0], glow: ["#ffe8c0", 0.18, 0.2], vig: 0.7, z: 1.0 },
  ],
};

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const hex = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mixC = (a: string, b: string, t: number): string => {
  const A = hex(a);
  const B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(mix(v, B[i], t))).join(",")})`;
};

export interface LightState {
  b: number;
  s: number;
  z: number;
  vig: number;
  tint: TintKey;
  win: TintKey;
  shaft: TintKey;
  glow: [string, number, number];
}

/** Interpolate the three keyframes at p ∈ [0,1] (0 first, .5 middle, 1 last) with smoothstep. */
export function at(keys: LightKeys, p: number): LightState {
  const [k0, k1, t] = p < 0.5 ? [keys[0], keys[1], p / 0.5] : [keys[1], keys[2], (p - 0.5) / 0.5];
  const e = t * t * (3 - 2 * t);
  const pair = (x: TintKey, y: TintKey): TintKey => [mixC(x[0], y[0], e), mix(x[1], y[1], e)];
  return {
    b: mix(k0.b, k1.b, e),
    s: mix(k0.s, k1.s, e),
    z: mix(k0.z, k1.z, e),
    vig: mix(k0.vig, k1.vig, e),
    tint: pair(k0.tint, k1.tint),
    win: pair(k0.win, k1.win),
    shaft: pair(k0.shaft, k1.shaft),
    glow: [mixC(k0.glow[0], k1.glow[0], e), mix(k0.glow[1], k1.glow[1], e), mix(k0.glow[2], k1.glow[2], e)],
  };
}

/** Keyframes by preset name; unknown name → spotlight. */
export const presetKeys = (name: string): LightKeys => PRESETS[name] ?? PRESETS.spotlight;

/** Ink starts washing in when the image centre rises past INK_S, is fully coloured at INK_E. */
export const INK_S = 0.95;
export const INK_E = 0.58;

/** Light-and-shade key positions along c. With ink they start after it finishes; without, they span the screen. */
export const ZONES_INK = { S: INK_E + 0.02, M: 0.35, E: -0.05 };
export const ZONES_PLAIN = { S: 1, M: 0.5, E: 0 };

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Ink progress s (0–1) from the image centre height c. */
export const inkProgress = (c: number): number => clamp01((INK_S - c) / (INK_S - INK_E));

/** Light keyframe position p (0–1) from c. `withInk` picks the zones (ink on → light begins after the ink). */
export function lightProgress(c: number, withInk: boolean): number {
  const Z = withInk ? ZONES_INK : ZONES_PLAIN;
  if (c >= Z.S) return 0;
  if (c <= Z.E) return 1;
  if (c >= Z.M) return (0.5 * (Z.S - c)) / Math.max(1e-6, Z.S - Z.M);
  return 0.5 + (0.5 * (Z.M - c)) / Math.max(1e-6, Z.M - Z.E);
}

/**
 * Light weight lw (0–1): how much of the light-and-shade shows. Without ink it is always 1; with ink it is 0 until
 * the ink has finished colouring (`inkDone`), then fades in. `inkFailed` (map missing) → 1.
 */
export function lightWeight(c: number, withInk: boolean, inkDone: boolean, inkFailed: boolean): number {
  if (!withInk || inkFailed) return 1;
  return inkDone ? smoothstep(INK_E + 0.02, INK_E - 0.1, c) : 0;
}
