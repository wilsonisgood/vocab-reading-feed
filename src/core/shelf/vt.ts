// Vocab Tracker numerators for the shelf, computed from VT's own files (read-only; no obsidian import).
// liked  = live entry with `liked === true` or ticked in a note passage; strong = liked and ≥ 5 correct answers.
// Correct answers = learner events (track "vocab", word focus) + flashcard reviews (srs.reps − srs.lapses).
import { SHELF_LEVELS } from "./types";
import type { LevelCounts, LevelWords } from "./types";

/** Answers needed for the dark ("strong") part of the bar. */
export const STRONG_CORRECT = 5;

export interface VtSets {
  /** Lower-cased words with a heart or a tick. */
  liked: Set<string>;
  /** liked words with ≥ STRONG_CORRECT correct answers (subset of liked). */
  strong: Set<string>;
}

/** Numerators for one note or one book. `hearts` = liked words of the note across B1–C2. */
export interface VtCounts {
  liked: LevelCounts;
  strong: LevelCounts;
  hearts: number;
}

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function parse(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  try {
    return obj(JSON.parse(text));
  } catch {
    return null;
  }
}

/**
 * `data.json` and `store/learner.json` texts → the liked / strong sets.
 * null = no usable Vocab Tracker data (data.json missing or malformed) → the shelf shows denominators only.
 * A missing or broken learner.json just means no ticks and no event answers.
 */
export function parseVtSets(dataText: string | null, learnerText: string | null): VtSets | null {
  const data = parse(dataText);
  if (!data || !Array.isArray(data.entries)) return null;
  const learner = parse(learnerText);

  const ticked = new Set<string>();
  const notePassages = learner?.notePassages;
  if (Array.isArray(notePassages)) {
    for (const p of notePassages) {
      const checked = obj(p)?.checked;
      if (Array.isArray(checked)) for (const id of checked) if (typeof id === "string") ticked.add(id);
    }
  }
  const correct = new Map<string, number>();
  const events = learner?.events;
  if (Array.isArray(events)) {
    for (const e of events) {
      const o = obj(e);
      const focus = obj(o?.focus);
      if (!o || !focus || o.track !== "vocab" || o.result !== "correct" || focus.kind !== "word") continue;
      if (typeof focus.id === "string") correct.set(focus.id, (correct.get(focus.id) ?? 0) + 1);
    }
  }

  const liked = new Set<string>();
  const strong = new Set<string>();
  for (const raw of data.entries) {
    const e = obj(raw);
    if (!e || typeof e.word !== "string" || typeof e.id !== "string" || e.deletedAt) continue;
    if (e.liked !== true && !ticked.has(e.id)) continue;
    const word = e.word.trim().toLowerCase();
    if (!word) continue;
    liked.add(word);
    const srs = obj(e.srs);
    const n = (correct.get(e.id) ?? 0) + (srs ? Math.max(0, num(srs.reps) - num(srs.lapses)) : 0);
    if (n >= STRONG_CORRECT) strong.add(word);
  }
  return { liked, strong };
}

/** Numerators for one note's words. The note's heart count only covers B1–C2 (the cached levels). */
export function vtCountsOf(words: LevelWords, sets: VtSets): VtCounts {
  const liked = {} as LevelCounts;
  const strong = {} as LevelCounts;
  const seen = new Set<string>();
  for (const lv of SHELF_LEVELS) {
    liked[lv] = 0;
    strong[lv] = 0;
    for (const w of words[lv]) {
      if (!sets.liked.has(w)) continue;
      liked[lv]++;
      seen.add(w);
      if (sets.strong.has(w)) strong[lv]++;
    }
  }
  return { liked, strong, hearts: seen.size };
}

/** A book = union of its chapters' words, then the same intersection. null when any chapter is not computed yet. */
export function vtCountsOfBook(list: (LevelWords | null)[], sets: VtSets): VtCounts | null {
  const merged = {} as Record<(typeof SHELF_LEVELS)[number], Set<string>>;
  for (const lv of SHELF_LEVELS) merged[lv] = new Set();
  for (const w of list) {
    if (!w) return null;
    for (const lv of SHELF_LEVELS) for (const x of w[lv]) merged[lv].add(x);
  }
  const words = {} as LevelWords;
  for (const lv of SHELF_LEVELS) words[lv] = [...merged[lv]];
  return vtCountsOf(words, sets);
}
