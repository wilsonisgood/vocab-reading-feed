// Reading progress (METHOD §1 `rf-read`): pure helpers — no DOM, no obsidian. Records are mutated in
// place, like the rest of the settings object.
import { READ_DONE_RATIO, type NoteProgress } from "../types";

/** "0-12,15,17-20" → ordinals. Malformed fragments are skipped. */
export function parseRanges(s: string): Set<number> {
  const out = new Set<number>();
  for (const part of s.split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || b < a) continue;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return out;
}

/** Ordinals → sorted, de-duplicated ranges; runs of consecutive numbers become "a-b". */
export function formatRanges(ords: Iterable<number>): string {
  const sorted = [...new Set(ords)].filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i]}-${sorted[j]}` : `${sorted[i]}`);
    i = j + 1;
  }
  return parts.join(",");
}

export function emptyProgress(): NoteProgress {
  return { read: "", total: 0, furthest: -1, seconds: 0, last: 0 };
}

/** Record paragraph `idx` as read. Returns true when it was new; out-of-range `idx` is ignored. */
export function markParagraph(p: NoteProgress, idx: number, total: number, now: number): boolean {
  if (!Number.isInteger(idx) || idx < 0 || idx >= total) return false;
  const set = parseRanges(p.read);
  const added = !set.has(idx);
  if (added) {
    set.add(idx);
    p.read = formatRanges(set);
  }
  p.total = total;
  p.furthest = Math.max(p.furthest, idx);
  p.last = now;
  return added;
}

/** Read paragraphs that still exist (a note that lost paragraphs has a smaller denominator). */
export function readCount(p: NoteProgress): number {
  let n = 0;
  for (const i of parseRanges(p.read)) if (i < p.total) n++;
  return n;
}

export function readPercent(p: NoteProgress): number {
  return p.total > 0 ? Math.floor((readCount(p) / p.total) * 100) : 0;
}

export function isFinished(p: NoteProgress): boolean {
  return p.total > 0 && readCount(p) / p.total >= READ_DONE_RATIO;
}

export function addSeconds(p: NoteProgress, sec: number, now: number): void {
  p.seconds += sec;
  p.last = now;
}
