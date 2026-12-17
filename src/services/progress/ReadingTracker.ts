// Tracks reading progress (METHOD §1 `rf-read`): paragraph dwell, played paragraphs and reading seconds.
// No obsidian, no UI — timers and clock are injected.
import { READ_DWELL_MS, READ_IDLE_MS, type NoteProgress } from "../../core/types";
import { renamePath, removePath } from "../../core/history/logic";
import { addSeconds, emptyProgress, isFinished, markParagraph } from "../../core/progress/logic";

export interface TrackerDeps {
  progress: () => Record<string, NoteProgress>;
  /** Throttled to once per SAVE_EVERY_MS; finishing a note and flush() save at once. */
  save: () => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
  /** A note just became finished (isFinished false → true). */
  onFinished?: (path: string) => void;
  /** Progress of a note changed (new paragraph, more seconds). */
  onChange?: (path: string) => void;
}

const SAVE_EVERY_MS = 15_000;

interface Dwell {
  path: string;
  id: number;
}

export class ReadingTracker {
  private dwells = new Map<string, Dwell>();
  private lastSave = -Infinity;
  private lastActivity: number;
  private now: () => number;
  private setTimer: (fn: () => void, ms: number) => number;
  private clearTimer: (id: number) => void;

  constructor(private deps: TrackerDeps) {
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number);
    this.clearTimer = deps.clearTimer ?? ((id) => globalThis.clearTimeout(id as unknown as ReturnType<typeof setTimeout>));
    this.lastActivity = this.now();
  }

  mark(path: string, idx: number, total: number): void {
    const all = this.deps.progress();
    const p = all[path] ?? emptyProgress();
    const wasFinished = isFinished(p);
    const added = markParagraph(p, idx, total, this.now());
    if (!added) return;
    all[path] = p;
    this.deps.onChange?.(path);
    if (!wasFinished && isFinished(p)) {
      this.saveNow();
      this.deps.onFinished?.(path);
    } else {
      this.saveThrottled();
    }
  }

  visible(path: string, idx: number, total: number, isStillVisible: () => boolean): void {
    const key = `${path}\u0000${idx}`;
    if (this.dwells.has(key)) return;
    const id = this.setTimer(() => {
      this.dwells.delete(key);
      if (isStillVisible()) this.mark(path, idx, total);
    }, READ_DWELL_MS);
    this.dwells.set(key, { path, id });
  }

  hidden(path: string, idx: number): void {
    const key = `${path}\u0000${idx}`;
    const d = this.dwells.get(key);
    if (!d) return;
    this.clearTimer(d.id);
    this.dwells.delete(key);
  }

  cancelDwell(path?: string): void {
    for (const [key, d] of [...this.dwells]) {
      if (path !== undefined && d.path !== path) continue;
      this.clearTimer(d.id);
      this.dwells.delete(key);
    }
  }

  activity(): void {
    this.lastActivity = this.now();
  }

  tick(viewing: string | null, playing: string | null): void {
    const now = this.now();
    // Every call adds one second at most, so a long gap (sleep, paused timers) is never made up.
    const paths = new Set<string>();
    if (viewing !== null && now - this.lastActivity <= READ_IDLE_MS) paths.add(viewing);
    if (playing !== null) paths.add(playing);
    if (paths.size === 0) return;
    const all = this.deps.progress();
    for (const path of paths) {
      const p = (all[path] ??= emptyProgress());
      addSeconds(p, 1, now);
      this.deps.onChange?.(path);
    }
    this.saveThrottled();
  }

  rename(oldPath: string, newPath: string): void {
    if (renamePath(this.deps.progress(), oldPath, newPath)) this.saveNow();
  }

  remove(path: string): void {
    if (removePath(this.deps.progress(), path)) this.saveNow();
  }

  flush(): void {
    this.saveNow();
  }

  destroy(): void {
    this.cancelDwell();
  }

  private saveThrottled(): void {
    if (this.now() - this.lastSave >= SAVE_EVERY_MS) this.saveNow();
  }

  private saveNow(): void {
    this.lastSave = this.now();
    this.deps.save();
  }
}
