// Gathers the rf notes under the plugin folder into the shelf's input rows (TODO 進度).
import type { App, TFile } from "obsidian";
import { parseTimestamps, readRfKey } from "../../core/note/parse";
import type { NoteProgress } from "../../core/types";
import type { ArticleInput } from "../../core/shelf/types";
import type { VocabCache } from "../../services/vocab/VocabCache";
import { coverFromFm, episodeFromFm, isShelfFile, locate, unitFromFm } from "./logic";

/** Paragraph counts cached by mtime so re-collecting does not re-read every note. */
export type ParaCache = Map<string, { m: number; n: number }>;

export interface Collected {
  inputs: ArticleInput[];
  /** Notes whose B1–C2 words are not cached yet. */
  pending: TFile[];
}

export async function collectInputs(
  app: App,
  folder: string,
  progress: Record<string, NoteProgress>,
  cache: VocabCache,
  paras: ParaCache,
): Promise<Collected> {
  const inputs: ArticleInput[] = [];
  const pending: TFile[] = [];
  const seen = new Set<string>();
  for (const f of app.vault.getMarkdownFiles()) {
    if (isShelfFile(f.path, folder)) continue;
    const loc = locate(f.path, folder);
    if (!loc) continue;
    const fm = app.metadataCache.getFileCache(f)?.frontmatter;
    if (!readRfKey(fm)) continue;
    seen.add(f.path);
    const mtime = f.stat.mtime;
    let p = paras.get(f.path);
    if (!p || p.m !== mtime) {
      p = { m: mtime, n: parseTimestamps(await app.vault.cachedRead(f)).length };
      paras.set(f.path, p);
    }
    const words = cache.get(f.path, mtime);
    if (!words) pending.push(f);
    inputs.push({
      path: f.path,
      name: f.basename,
      section: loc.section,
      book: loc.book,
      kind: loc.kind,
      chapter: loc.kind === "ted" ? null : episodeFromFm(fm),
      paragraphs: p.n,
      progress: progress[f.path],
      unit: unitFromFm(fm),
      cover: coverFromFm(fm),
      words,
    });
  }
  for (const k of [...paras.keys()]) if (!seen.has(k)) paras.delete(k);
  return { inputs, pending };
}
