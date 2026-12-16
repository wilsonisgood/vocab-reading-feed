// Story illustrations (METHOD §1.3 `rf-images`, 2026-12-17). One `images.json` per book; frontmatter
// `rf-images` of every chapter points at it. Change only in the main session.

/** Light-and-shade keyframes (story_no1 demo `PRESETS`), picked by name. */
export interface MotionSpec {
  preset: string;
  /** Window rectangle [x0, y0, x1, y1] (0–1 of the image). */
  win?: number[];
  /** Light source centre [x, y] (0–1). */
  glow?: [number, number];
  /** Light-shaft angle in degrees; absent = no shaft. */
  shaft?: number;
  label?: string;
}

/** One element effect (story_no1 demo `FX`): `t` is the kind (rain, steam, drops, flicker, nudge, …). */
export interface FxSpec {
  t: string;
  [key: string]: unknown;
}

export interface AnimSpec {
  alabel?: string;
  fx: FxSpec[];
}

/** Ink-wash reveal parameters (story_no1 demo_coords `ink`). */
export interface InkSpec {
  focus?: [number, number];
  sigma?: number;
  thin?: number;
}

export interface StoryImage {
  /** Stable id, e.g. `vol1-01-cover`. */
  key: string;
  /** Insert after this paragraph ordinal (`data-rf-idx`); -1 = before the first paragraph (chapter top). */
  after: number;
  /** Image URL, relative to images.json (resolved by the loader). WebP, ~1600 px wide. */
  src: string;
  /** Ink-wash data map (`<key>.maps.webp`), relative to images.json; null = no ink, light only. */
  maps: string | null;
  alt: string;
  motion: MotionSpec;
  anim: AnimSpec | null;
  ink: InkSpec | null;
}

/** `images.json` (METHOD §1.3). `chapters` keys are the chapter number (`episode`) as a string. */
export interface StoryImagesFile {
  v: 1;
  chapters: Record<string, StoryImage[]>;
}
