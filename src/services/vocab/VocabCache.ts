// Per-note B1–C2 word sets, cached by (path, mtime). Persisted through an injected file port (no obsidian import).
import { SHELF_LEVELS } from "../../core/shelf/types";
import type { LevelWords } from "../../core/shelf/types";
import { WORDLIST_VERSION, noteLevelWords } from "../../core/vocab/levels";

export interface CacheFile {
  read(): Promise<string | null>;
  write(data: string): Promise<void>;
}

type Packed = Record<(typeof SHELF_LEVELS)[number], string>;
interface Entry { m: number; w: Packed }
interface Stored { v: 1; lists: string; notes: Record<string, Entry> }

const SAVE_DELAY_MS = 2000;

const pack = (w: LevelWords): Packed => {
  const o = {} as Packed;
  for (const lv of SHELF_LEVELS) o[lv] = w[lv].join(" ");
  return o;
};
const unpack = (p: Packed): LevelWords => {
  const o = {} as LevelWords;
  for (const lv of SHELF_LEVELS) o[lv] = p[lv] ? p[lv].split(" ") : [];
  return o;
};
const valid = (e: unknown): e is Entry => {
  if (!e || typeof e !== "object") return false;
  const x = e as Entry;
  return typeof x.m === "number" && !!x.w && SHELF_LEVELS.every((lv) => typeof x.w[lv] === "string");
};

export class VocabCache {
  private notes = new Map<string, Entry>();
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private file: CacheFile,
    private compute: (text: string) => LevelWords = noteLevelWords,
  ) {}

  async load(): Promise<void> {
    this.notes.clear();
    try {
      const s = await this.file.read();
      if (!s) return;
      const d = JSON.parse(s) as Partial<Stored>;
      if (d.v !== 1 || d.lists !== WORDLIST_VERSION || !d.notes || typeof d.notes !== "object") return;
      for (const [p, e] of Object.entries(d.notes)) if (valid(e)) this.notes.set(p, e);
    } catch {
      this.notes.clear(); // corrupt file → start empty
    }
  }

  get(path: string, mtime: number): LevelWords | null {
    const e = this.notes.get(path);
    return e && e.m === mtime ? unpack(e.w) : null;
  }

  async ensure(path: string, mtime: number, readText: () => Promise<string>): Promise<LevelWords> {
    const hit = this.get(path, mtime);
    if (hit) return hit;
    const w = this.compute(await readText());
    this.notes.set(path, { m: mtime, w: pack(w) });
    this.markDirty();
    return w;
  }

  rename(oldPath: string, newPath: string): void {
    const e = this.notes.get(oldPath);
    if (!e) return;
    this.notes.delete(oldPath);
    this.notes.set(newPath, e);
    this.markDirty();
  }

  remove(path: string): void {
    if (this.notes.delete(path)) this.markDirty();
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const out: Stored = { v: 1, lists: WORDLIST_VERSION, notes: Object.fromEntries(this.notes) };
    await this.file.write(JSON.stringify(out));
  }

  private markDirty(): void {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch(() => { this.dirty = true; });
    }, SAVE_DELAY_MS);
  }
}
