// Shared types for every v1 task (AGENT.md §3). Change only in the main
// session; parallel tasks import from here instead of declaring their own.
import type { LibrarySync } from "./library/logic";
import { DEFAULT_SHELF_STATE, type ShelfState } from "./shelf/types";

/** Where a note came from: TED (loaded by the plugin, METHOD §2) or a book chapter (written by the user's own tools, METHOD §1.2). */
export type RfSource = "ted" | "book";

/** One row of the browser list, from the TED GraphQL `videos` query (METHOD §2.1). */
export interface TalkSummary {
  /** URL slug, also the note's `rf-id`. */
  slug: string;
  title: string;
  speaker: string;
  /** YYYY-MM-DD. */
  published: string;
  /** Seconds. */
  duration: number;
  topics: string[];
  /** 16x9 cover image, full size; null when TED has none (METHOD §2.1). */
  cover: string | null;
  /** Same image resized to 320 px wide for list rows (METHOD §2.1). */
  thumbnail: string | null;
}

/** Everything the note's frontmatter needs (METHOD §1). */
export interface TalkMeta extends TalkSummary {
  source: RfSource;
  /** Canonical talk page, e.g. https://www.ted.com/talks/<slug>. */
  url: string;
  license: string;
}

/** One subtitle line of a TED paragraph: text plus start time in seconds (METHOD §2.2). */
export interface Cue {
  text: string;
  start: number;
}

/** One paragraph as loaded from the source: text plus start time in seconds (METHOD §2.2, §2.4). */
export interface Paragraph {
  text: string;
  start: number;
  /** Subtitle lines with their own times; lets sentences get their own timestamps (METHOD §1.1). */
  cues?: Cue[];
}

/** A fully fetched talk, ready to become a note (METHOD §1). */
export interface Talk {
  meta: TalkMeta;
  paragraphs: Paragraph[];
  /** Absolute URL of the audio-only media playlist, no intro (METHOD §2.3). */
  audioUrl: string;
}

/** A timestamp read back from a note: 0-based source line + start seconds (METHOD §1). */
export interface ParagraphTime {
  line: number;
  /** Start seconds; null for `%%rf:-%%` (story not narrated yet, METHOD §1.3): counts as a paragraph ordinal, cannot be played. */
  start: number | null;
  /** Paragraph is only stage cues like "(Applause)"; prev / next paragraph skip it (METHOD §3.1). Set only when true. */
  cue?: boolean;
}

/** Bumped when the md contract in METHOD §1 changes incompatibly. */
export const RF_SCHEMA = 2;

export const TED_LICENSE = "CC BY-NC-ND 4.0 — TED Conferences, LLC";

export type PlayMode = "toEnd" | "paragraph";

/** What happens when a note's audio reaches its end (METHOD §3.1). */
export type AfterEnd = "stop" | "next" | "loopAll" | "repeatOne";

export interface ReadingFeedSettings {
  /** Vault folder for loaded notes; TED notes go to `<folder>/TED/` (METHOD §1). */
  folder: string;
  /** 0.75 | 1 | 1.25 | 1.5 (METHOD §3.1). */
  defaultSpeed: number;
  /** What ▶ does by default (METHOD §3.2). */
  playMode: PlayMode;
  /** When a note finishes: stop, play the next note, same but wrap around, or repeat this note (METHOD §3.1). */
  afterEnd: AfterEnd;
  /** Follow-scroll on by default (METHOD §3.3). */
  followScroll: boolean;
  /** Switch rf notes to reading mode when opened (METHOD §3.1). */
  autoReadingMode: boolean;
  /** Bookmarked talks, as loadedKey `<rf-source>:<rf-id>` (METHOD §3.4). */
  favorites: string[];
  /** Slugs found to have no English transcript at load time; not listed, like the bundled list (METHOD §2.5). */
  noTranscript: string[];
  /** Where the floating player bubble was dragged to, per device class; null = default corner (METHOD §3.1). */
  dockPos: { desktop: DockPos | null; mobile: DockPos | null };
  /** The user's own book library, normalised to end in `/`; "" = not set. No default, ever (METHOD §5). */
  libraryUrl: string;
  /** What "My books" last downloaded, to tell remote updates from the user's own edits (METHOD §5.3). */
  librarySync: LibrarySync;
  /** Last plays per note path, newest first, at most `HISTORY_PER_NOTE` each (METHOD §3.5). */
  history: Record<string, PlayRecord[]>;
  /** Reading progress per note path (METHOD §1 `rf-read`; TODO 進度). */
  progress: Record<string, NoteProgress>;
  /** Bookshelf / timeline UI state (sort, collapsed sections and days, tab). */
  shelf: ShelfState;
}

/**
 * Reading progress of one note (METHOD §1 `rf-read`; TODO 進度, 2026-12-17). Paragraphs are ordinals of the
 * `%%rf:…%%` markers, like `data-rf-idx` (METHOD §3.2). Accumulates across days; never resets.
 */
export interface NoteProgress {
  /** Ordinals read, as sorted ranges "0-12,15,17-20" ("" = none); see core/progress/logic. */
  read: string;
  /** Marked paragraphs in the note when last seen (the denominator). */
  total: number;
  /** Highest ordinal read; only moves forward (going back to the top does not move it). -1 = none. */
  furthest: number;
  /** Accumulated reading seconds (whole seconds). */
  seconds: number;
  /** Epoch ms of the last reading activity on this note; 0 = never. */
  last: number;
}

/** A paragraph counts as read after being fully on screen this long (METHOD §1). */
export const READ_DWELL_MS = 3000;
/** Read paragraphs / total at or above this = finished → `rf-read` (METHOD §1). */
export const READ_DONE_RATIO = 0.9;
/** Reading seconds stop accumulating after this long without scroll / pointer / key input (audio playing always counts). */
export const READ_IDLE_MS = 2 * 60 * 1000;

/** One listening session of a note (METHOD §3.5). Paragraphs are timestamp ordinals, like `data-rf-idx`. */
export interface PlayRecord {
  /** Epoch ms when the session started. */
  start: number;
  /** Epoch ms of the last moment it was playing. */
  end: number;
  /** Lowest / highest paragraph reached. */
  lo: number;
  hi: number;
  /** Paragraph playing when it stopped: picking the record resumes here. */
  last: number;
  /** Opening words of `last`. */
  snippet: string;
}

export const HISTORY_PER_NOTE = 3;

/** Bubble centre as fractions (0–1) of the reading view's width / height. */
export interface DockPos {
  x: number;
  y: number;
}

export const DEFAULT_SETTINGS: ReadingFeedSettings = {
  folder: "Reading Feed",
  defaultSpeed: 1,
  playMode: "toEnd",
  afterEnd: "next",
  followScroll: true,
  autoReadingMode: true,
  favorites: [],
  noTranscript: [],
  dockPos: { desktop: null, mobile: null },
  libraryUrl: "",
  librarySync: { chapters: {}, books: {} },
  history: {},
  progress: {},
  shelf: DEFAULT_SHELF_STATE,
};

/** Frontmatter key set (YYYY-MM-DD) the day the note is finished: ≥ READ_DONE_RATIO of paragraphs read (METHOD §1, §3.4). */
export const RF_READ_KEY = "rf-read";

/** Browser status filter (METHOD §3.4). */
export type StatusFilter = "all" | "unloaded" | "unread" | "read" | "favorite";
