// Bookshelf + timeline shared types (TODO 進度; mockup docs/design/bookshelf-layouts.html, 2026-12-17).
// Change only in the main session; tasks import from here instead of declaring their own.
import type { NoteProgress } from "../types";

/** Vocabulary levels shown on the shelf (denominators: CEFR-J A1–B2 + Octanove C1/C2). */
export const SHELF_LEVELS = ["B1", "B2", "C1", "C2"] as const;
export type ShelfLevel = (typeof SHELF_LEVELS)[number];

/** Distinct headwords of one note per level (lower-case, sorted). Books count the union of their chapters. */
export type LevelWords = Record<ShelfLevel, string[]>;
export type LevelCounts = Record<ShelfLevel, number>;

/** story = Stories section; book = Private Podcast; ted = the whole TED folder is one book. */
export type ShelfKind = "story" | "book" | "ted";

/** Story unit from frontmatter (METHOD §1.3): `rf-unit`, `rf-unit-title`, `rf-unit-color`, `rf-chapter-in-unit`. */
export interface UnitRef {
  index: number;
  title: string;
  color: string;
  inUnit: number;
}

/** One rf note as collected from the vault (UI layer gathers these; core/shelf turns them into the shelf). */
export interface ArticleInput {
  path: string;
  /** File basename without `.md` — shown as the chapter name as-is (with its number prefix). */
  name: string;
  /** Top-level folder under the plugin folder: "Stories", "Private Podcast", "TED". */
  section: string;
  /** Book folder name; "TED" for every TED note. */
  book: string;
  kind: ShelfKind;
  /** `episode` from frontmatter (story/book); null for TED or when missing. */
  chapter: number | null;
  /** Number of `%%rf:…%%` paragraph markers (denominator). */
  paragraphs: number;
  progress: NoteProgress | undefined;
  unit: UnitRef | null;
  /** Cover image URL from frontmatter `cover`; null when none. */
  cover: string | null;
  /** null = not computed yet (cache miss still being filled). */
  words: LevelWords | null;
}

export interface ShelfArticle extends ArticleInput {
  book$: ShelfBook;
  /** Paragraphs read that still exist (readCount with the current denominator). */
  read: number;
  /** 0–1. */
  pct: number;
  /** pct ≥ READ_DONE_RATIO. */
  done: boolean;
  started: boolean;
  seconds: number;
  /** Epoch ms of last reading activity; 0 = never. */
  last: number;
  /** Highest paragraph ordinal read (only moves forward); -1 = none. Shown as `Line.<furthest+1>`. */
  furthest: number;
  /** Unit colour, else the book colour. */
  color: string;
  /** Number shown in the "Ch." badge: story/book chapter, TED position (1-based) in alphabetical order. */
  chNo: string;
}

export interface ShelfUnit {
  index: number;
  title: string;
  color: string;
  /** Lowest / highest chapter number in the unit. */
  first: number;
  last: number;
  articles: ShelfArticle[];
  doneN: number;
  /** Mean of the chapters' pct (each capped at 1). */
  pct: number;
}

export interface ShelfBook {
  /** `<section>/<book>`. */
  id: string;
  name: string;
  section: string;
  kind: ShelfKind;
  articles: ShelfArticle[];
  doneN: number;
  /** Paragraphs read / paragraphs, over all chapters. */
  pct: number;
  seconds: number;
  last: number;
  /** Fallback colour (palette by name hash) when there is no cover. */
  color: string;
  /** First chapter cover found, else null. */
  cover: string | null;
  /** Story books only, in unit order. */
  units: ShelfUnit[];
  /** Union of the chapters' words; null when any chapter is still uncomputed. */
  vocab: LevelCounts | null;
  /** Most recently read started chapter: `Ch.<chNo>-Line.<furthest+1>`; null = never read. */
  lastPos: { article: ShelfArticle; label: string } | null;
}

export interface ShelfSection {
  name: string;
  books: ShelfBook[];
}

export type ShelfSort = "alpha" | "last" | "time";

/** UI state remembered across sessions (settings `shelf`). */
export interface ShelfState {
  tab: "shelf" | "timeline";
  sort: ShelfSort;
  /** Collapsed section names. */
  closedSections: string[];
  /** Collapsed timeline days (YYYY-MM-DD, local). */
  closedDays: string[];
  /** Story books: show the travel map instead of the chapter list. */
  storyMap: boolean;
}

export const DEFAULT_SHELF_STATE: ShelfState = {
  tab: "shelf",
  sort: "alpha",
  closedSections: [],
  closedDays: [],
  storyMap: false,
};

/** Section folders, in display order (TODO 進度: Stories, Private Podcast, TED). */
export const SHELF_SECTIONS = ["Stories", "Private Podcast", "TED"] as const;
