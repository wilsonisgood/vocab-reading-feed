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

  constructor(
    private files: VtFiles,
    /** `<configDir>/plugins/vocab-tracker`. */
    private dir: string,
  ) {}

  async get(): Promise<VtSets | null> {
    try {
      const dataPath = `${this.dir}/data.json`;
      const learnerPath = `${this.dir}/store/learner.json`;
      const [dm, lm] = await Promise.all([this.files.stat(dataPath), this.files.stat(learnerPath)]);
      const key = `${dm}|${lm}`;
      if (key === this.key) return this.sets;
      this.key = key;
      if (dm === null) {
        this.sets = null;
        return null;
      }
      const data = await this.files.read(dataPath);
      const learner = lm === null ? null : await this.files.read(learnerPath).catch(() => null);
      this.sets = parseVtSets(data, learner);
    } catch {
      this.key = "";
      this.sets = null;
    }
    return this.sets;
  }
}
