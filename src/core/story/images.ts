// Story illustration manifest helpers (METHOD §1.3 `rf-images`). Pure: no DOM, no network.
import type { AnimSpec, FxSpec, InkSpec, MotionSpec, StoryImage, StoryImagesFile } from "./types";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numArr = (v: unknown, n: number): number[] | null =>
  Array.isArray(v) && v.length === n && v.every(isNum) ? (v as number[]) : null;

function parseMotion(v: unknown): MotionSpec | null {
  if (!isObj(v) || typeof v.preset !== "string" || v.preset === "") return null;
  const m: MotionSpec = { preset: v.preset };
  const win = numArr(v.win, 4);
  if (win) m.win = win;
  const glow = numArr(v.glow, 2);
  if (glow) m.glow = [glow[0], glow[1]];
  if (isNum(v.shaft)) m.shaft = v.shaft;
  if (typeof v.label === "string") m.label = v.label;
  return m;
}

function parseAnim(v: unknown): AnimSpec | null {
  if (!isObj(v) || !Array.isArray(v.fx)) return null;
  const fx = v.fx.filter((f): f is FxSpec => isObj(f) && typeof f.t === "string");
  if (fx.length === 0) return null;
  return { alabel: typeof v.alabel === "string" ? v.alabel : undefined, fx };
}

function parseInk(v: unknown): InkSpec | null {
  if (!isObj(v)) return null;
  const o: InkSpec = {};
  const focus = numArr(v.focus, 2);
  if (focus) o.focus = [focus[0], focus[1]];
  if (isNum(v.sigma)) o.sigma = v.sigma;
  if (isNum(v.thin)) o.thin = v.thin;
  return o;
}

function parseImage(v: unknown): StoryImage | null {
  if (!isObj(v)) return null;
  if (typeof v.key !== "string" || v.key === "" || typeof v.src !== "string" || v.src === "") return null;
  if (!isNum(v.after) || !Number.isInteger(v.after) || v.after < -1) return null;
  const motion = parseMotion(v.motion);
  if (!motion) return null;
  return {
    key: v.key,
    after: v.after,
    src: v.src,
    maps: typeof v.maps === "string" && v.maps !== "" ? v.maps : null,
    alt: typeof v.alt === "string" ? v.alt : "",
    motion,
    anim: parseAnim(v.anim),
    ink: parseInk(v.ink),
  };
}

/** Validate an images.json body; broken entries are dropped, `v` other than 1 → null. */
export function parseImagesFile(json: unknown): StoryImagesFile | null {
  if (!isObj(json) || json.v !== 1 || !isObj(json.chapters)) return null;
  const chapters: Record<string, StoryImage[]> = {};
  for (const [k, list] of Object.entries(json.chapters)) {
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const ok: StoryImage[] = [];
    for (const raw of list) {
      const img = parseImage(raw);
      if (!img || seen.has(img.key)) continue;
      seen.add(img.key);
      ok.push(img);
    }
    chapters[k] = ok;
  }
  return { v: 1, chapters };
}

/**
 * Resolve `rel` against the images.json URL `base`. http(s) only; the result must stay inside base's folder
 * (no `..` escaping, no absolute path or other host). Null when rejected.
 */
export function resolveImageUrl(base: string, rel: string): string | null {
  let b: URL;
  try {
    b = new URL(base);
  } catch {
    return null;
  }
  if (b.protocol !== "http:" && b.protocol !== "https:") return null;
  if (rel === "" || /^[a-z][a-z0-9+.-]*:/i.test(rel) || rel.startsWith("/") || rel.startsWith("\\") || rel.startsWith("//")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    return null;
  }
  if (decoded.split(/[\\/]/).some((s) => s === "..")) return null;
  let u: URL;
  try {
    u = new URL(rel, b);
  } catch {
    return null;
  }
  if (u.protocol !== b.protocol || u.host !== b.host) return null;
  const dir = b.pathname.slice(0, b.pathname.lastIndexOf("/") + 1);
  if (!u.pathname.startsWith(dir)) return null;
  return u.href;
}

/** Images of chapter `episode`, in document order (`after` ascending; stable). */
export function imagesForChapter(file: StoryImagesFile, episode: number): StoryImage[] {
  const list = file.chapters[String(episode)] ?? [];
  return list
    .map((img, i) => ({ img, i }))
    .sort((a, b) => a.img.after - b.img.after || a.i - b.i)
    .map((x) => x.img);
}
