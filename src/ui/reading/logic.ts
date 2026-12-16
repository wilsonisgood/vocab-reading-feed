// Pure helpers for the floating bar (METHOD §3.1, §3.4): no DOM, no obsidian.
import type { AfterEnd, DockPos, NoteProgress } from "../../core/types";
import { formatDuration } from "../../core/browser/logic";
import { readPercent } from "../../core/progress/logic";

export interface NoteRef {
  path: string;
  name: string;
  /** Raw frontmatter `published` (YYYY-MM-DD string, or anything else when malformed). */
  published: unknown;
}

function pubKey(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  return typeof v === "string" ? v.slice(0, 10) : "";
}

/**
 * Newest first by `published`; same day by file name; missing dates last.
 * Book chapters have no `published`, so they come out in file-name order: `17 …` before `18 …` (METHOD §1.2).
 * Names compare numerically, so `100 …` follows `99 …`.
 */
export function sortNotes(items: readonly NoteRef[]): NoteRef[] {
  return [...items].sort((a, b) => {
    const pa = pubKey(a.published);
    const pb = pubKey(b.published);
    if (pa !== pb) return pa === "" ? 1 : pb === "" ? -1 : pa < pb ? 1 : -1;
    return a.name.localeCompare(b.name, "en", { numeric: true });
  });
}

/**
 * prev = newer (-1), next = older (+1) in the sorted list; null if `path` is absent, and at the ends
 * unless `wrap` (then it goes round: oldest ⏭ → newest, newest ⏮ → oldest).
 */
export function neighborNote(items: readonly NoteRef[], path: string, dir: -1 | 1, wrap = false): NoteRef | null {
  const sorted = sortNotes(items);
  const i = sorted.findIndex((n) => n.path === path);
  if (i < 0) return null;
  if (wrap) return sorted[(i + dir + sorted.length) % sorted.length];
  return sorted[i + dir] ?? null;
}

/**
 * Note to play after `path` finishes (METHOD §3.1): next = the following (older) note, loopAll wraps to
 * the first, repeatOne replays `path`; null = stop (also at the end of the list, or if `path` is absent).
 */
export function afterEndNote(items: readonly NoteRef[], path: string, mode: AfterEnd): NoteRef | null {
  const sorted = sortNotes(items);
  const i = sorted.findIndex((n) => n.path === path);
  if (i < 0 || mode === "stop") return null;
  if (mode === "repeatOne") return sorted[i];
  if (mode === "loopAll") return sorted[(i + 1) % sorted.length];
  return sorted[i + 1] ?? null;
}

/** Local-date YYYY-MM-DD for the `rf-read` mark (METHOD §1). */
export function todayString(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Bubble centre (px inside a w×h view) → stored fractions, keeping the whole bubble (radius r) inside. */
export function clampDock(px: number, py: number, w: number, h: number, r: number): DockPos {
  const fx = w > 2 * r ? (Math.min(w - r, Math.max(r, px)) - r) / (w - 2 * r) : 0.5;
  const fy = h > 2 * r ? (Math.min(h - r, Math.max(r, py)) - r) / (h - 2 * r) : 0.5;
  return { x: fx, y: fy };
}

/** Card opens toward the roomier side: leftward when the bubble is on the right half, upward on the lower half. */
export function cardSide(p: DockPos): { left: boolean; up: boolean } {
  return { left: p.x >= 0.5, up: p.y >= 0.5 };
}

export interface BannerInfo {
  /** Background image URL (TED's resizer at 1200 px when the cover is on it). */
  src: string;
  title: string;
  /** "speaker · YYYY-MM-DD · mm:ss", parts that are missing left out. */
  sub: string;
}

const RESIZER = "https://pi.tedcdn.com/r/";

/** Top banner of a note in reading mode (METHOD §3.6); null when the note has no `cover`. */
export function bannerInfo(fm: Record<string, unknown> | null | undefined, fallbackTitle: string): BannerInfo | null {
  const cover = fm?.["cover"];
  if (typeof cover !== "string" || !/^https?:\/\//.test(cover)) return null;
  const src = cover.startsWith(RESIZER) && !/[?&]w=/.test(cover) ? `${cover}${cover.includes("?") ? "&" : "?"}w=1200` : cover;
  const str = (k: string) => (typeof fm?.[k] === "string" ? (fm[k] as string).trim() : "");
  const title = str("title") || fallbackTitle;
  const who = str("speaker") || str("author");
  const day = pubKey(fm?.["published"]);
  const dur = fm?.["duration"];
  const parts = [who, day, typeof dur === "number" && dur > 0 ? formatDuration(dur) : ""].filter((x) => x !== "");
  return { src, title, sub: parts.join(" · ") };
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** True when `el` lies wholly inside every `clips` box (1px tolerance); what "paragraph fully on screen" means (METHOD §1). */
export function fullyInside(el: Box, clips: readonly Box[], tol = 1): boolean {
  if (el.right <= el.left || el.bottom <= el.top) return false;
  return clips.every((c) => el.left >= c.left - tol && el.top >= c.top - tol && el.right <= c.right + tol && el.bottom <= c.bottom + tol);
}

/** Title badge percent: read paragraphs over the note's current paragraph count (METHOD §1); null = no badge. */
export function badgePercent(p: NoteProgress | undefined, total: number): number | null {
  if (total <= 0) return null;
  return readPercent({ read: p?.read ?? "", furthest: p?.furthest ?? -1, seconds: p?.seconds ?? 0, last: p?.last ?? 0, total });
}
