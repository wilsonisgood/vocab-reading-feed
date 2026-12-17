// Pure helpers for the bookshelf screen (no DOM, no obsidian): where a note sits on the shelf, frontmatter
// parsing, vocab bar widths. TODO 進度; METHOD §1.
import { SHELF_LEVELS, SHELF_SECTIONS } from "../../core/shelf/types";
import type { LevelCounts, ShelfKind, ShelfLevel, UnitRef } from "../../core/shelf/types";

type Fm = Record<string, unknown> | undefined | null;

const KIND_OF: Record<string, ShelfKind> = { Stories: "story", "Private Podcast": "book", TED: "ted" };

const prefixOf = (folder: string): string => {
  const f = folder.replace(/^\/+|\/+$/g, "");
  return f ? `${f}/` : "";
};

/** Is the path inside the plugin folder (used to filter vault events)? */
export function underFolder(path: string, folder: string): boolean {
  return path.startsWith(prefixOf(folder));
}

export const SHELF_FILE_NAME = "Bookshelf.md";
export const SHELF_BLOCK_LANG = "reading-feed-shelf";

/** The note that hosts the shelf code block: `<folder>/Bookshelf.md`. */
export function shelfFilePath(folder: string): string {
  return `${prefixOf(folder)}${SHELF_FILE_NAME}`;
}

/** Is this the shelf note itself? It is not an article and must never be scanned as one. */
export function isShelfFile(path: string, folder: string): boolean {
  return path === shelfFilePath(folder);
}

/** Initial content of a new shelf note: just the code block, no frontmatter. */
export const SHELF_FILE_TEMPLATE = "```" + SHELF_BLOCK_LANG + "\n```\n";

/** `<folder>/<section>/<book>/…` → section, book, kind. TED: every note is in the one book "TED". null = not on the shelf. */
export function locate(path: string, folder: string): { section: string; book: string; kind: ShelfKind } | null {
  const prefix = prefixOf(folder);
  if (!path.startsWith(prefix)) return null;
  const parts = path.slice(prefix.length).split("/");
  const section = parts[0];
  if (!(SHELF_SECTIONS as readonly string[]).includes(section) || parts.length < 2) return null;
  const kind = KIND_OF[section];
  if (kind === "ted") return { section, book: "TED", kind };
  if (parts.length < 3) return null; // a note straight under the section has no book folder
  return { section, book: parts[1], kind };
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** `rf-unit`, `rf-unit-title`, `rf-unit-color`, `rf-chapter-in-unit` — all four or no unit (METHOD §1.3). */
export function unitFromFm(fm: Fm): UnitRef | null {
  if (!fm) return null;
  const index = num(fm["rf-unit"]);
  const title = str(fm["rf-unit-title"]);
  const color = str(fm["rf-unit-color"]);
  const inUnit = num(fm["rf-chapter-in-unit"]);
  if (index === null || title === null || color === null || inUnit === null) return null;
  return { index, title, color, inUnit };
}

/** `cover` only when it is an http(s) URL. */
export function coverFromFm(fm: Fm): string | null {
  const c = str(fm?.["cover"]);
  return c && /^https?:\/\//i.test(c) ? c : null;
}

export function episodeFromFm(fm: Fm): number | null {
  return num(fm?.["episode"]);
}

export interface VocabRow {
  level: ShelfLevel;
  n: number;
  /** Bar width 0–100, relative to the largest level. */
  pct: number;
}

export function vocabRows(counts: LevelCounts): VocabRow[] {
  const max = Math.max(1, ...SHELF_LEVELS.map((l) => counts[l]));
  return SHELF_LEVELS.map((level) => ({ level, n: counts[level], pct: (counts[level] / max) * 100 }));
}

/** Add `v` to the list if absent, remove it if present (new array). */
export function toggleIn(list: readonly string[], v: string): string[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}
