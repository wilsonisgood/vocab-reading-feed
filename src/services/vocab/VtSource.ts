// Reads Vocab Tracker's two data files through a port (no obsidian import) and re-parses only when a file's mtime changed.
// The files live under `.obsidian`, which fires no vault events, so the shelf polls with `stat` on each refresh.
import { parseVtSets, type VtSets } from "../../core/shelf/vt";

export interface VtFiles {
  /** mtime of the file, null when it does not exist. */
  stat(path: string): Promise<number | null>;
  read(path: string): Promise<string>;
}

export class VtSource {
  private key = "";
  private sets: VtSets | null = null;
  // One read per file state: the shelf can be drawn twice at once (reading view and Live Preview of Bookshelf.md),
  // and a second caller must wait for the first read instead of taking the not-yet-filled result.
  private pending: { key: string; done: Promise<VtSets | null> } | null = null;

  constructor(
    private files: VtFiles,
    /** `<configDir>/plugins/vocab-tracker`. */
    private dir: string,
  ) {}

  async get(): Promise<VtSets | null> {
    const dataPath = `${this.dir}/data.json`;
    const learnerPath = `${this.dir}/store/learner.json`;
    let key: string;
    let dm: number | null;
    let lm: number | null;
    try {
      [dm, lm] = await Promise.all([this.files.stat(dataPath), this.files.stat(learnerPath)]);
      key = `${dm}|${lm}`;
    } catch {
      return null;
    }
    if (key === this.key) return this.sets;
    if (this.pending?.key === key) return this.pending.done;
    const done = (async (): Promise<VtSets | null> => {
      if (dm === null) return null;
      const data = await this.files.read(dataPath);
      const learner = lm === null ? null : await this.files.read(learnerPath).catch(() => null);
      return parseVtSets(data, learner);
    })().then(
      (sets) => {
        // A data.json that doesn't parse (e.g. read mid-write) isn't remembered: the next refresh reads again.
        if (sets !== null || dm === null) {
          this.key = key;
          this.sets = sets;
        }
        return sets;
      },
      () => null,
    ).finally(() => {
      if (this.pending?.key === key) this.pending = null;
    });
    this.pending = { key, done };
    return done;
  }
}
