// Story illustrations in reading mode (METHOD §1.3): notes with `rf-source: story` + `rf-images` get their pictures
// inserted after the paragraph named by `after`, with ink-wash, light-and-shade and element effects on scroll.
import { MarkdownRenderChild, TFile, type MarkdownPostProcessorContext, type Plugin } from "obsidian";
import type { HttpPort } from "../../core/ports";
import type { ParagraphTime } from "../../core/types";
import { parseTimestamps } from "../../core/note/parse";
import { imagesForChapter, resolveImageUrl } from "../../core/story/images";
import type { StoryImagesFile } from "../../core/story/types";
import { ImageStore, type BinaryFile } from "../../services/story/ImageStore";
import { Figure, addFigure, destroyAllFigures, requestRender } from "./figures";

function episodeOf(fm: Record<string, unknown>): number | null {
  const e = fm.episode;
  const n = typeof e === "number" ? e : typeof e === "string" ? Number(e) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function installStory(plugin: Plugin, http: HttpPort): void {
  const app = plugin.app;
  const adapter = app.vault.adapter;
  const cacheDir = `${plugin.manifest.dir ?? `${app.vault.configDir}/plugins/${plugin.manifest.id}`}/story-cache`;
  let dirReady: Promise<void> | null = null;
  const ensureDir = () =>
    (dirReady ??= (async () => {
      try {
        if (!(await adapter.exists(cacheDir))) await adapter.mkdir(cacheDir);
      } catch {
        /* cache is best effort */
      }
    })());
  const files: BinaryFile = {
    async read(path) {
      try {
        return (await adapter.exists(path)) ? await adapter.readBinary(path) : null;
      } catch {
        return null;
      }
    },
    async write(path, data) {
      await ensureDir();
      await adapter.writeBinary(path, data);
    },
  };
  const store = new ImageStore(http, files, cacheDir);
  const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");

  const manifests = new Map<string, Promise<StoryImagesFile | null>>();
  const getManifest = (url: string) => {
    let p = manifests.get(url);
    if (!p) {
      p = store.loadManifest(url);
      manifests.set(url, p);
      // Re-read on the next note open, not forever.
      window.setTimeout(() => manifests.delete(url), 60_000);
    }
    return p;
  };

  const timesCache = new Map<string, { mtime: number; times: ParagraphTime[] }>();
  async function timesOf(file: TFile): Promise<ParagraphTime[]> {
    const hit = timesCache.get(file.path);
    if (hit && hit.mtime === file.stat.mtime) return hit.times;
    const times = parseTimestamps(await app.vault.cachedRead(file));
    timesCache.set(file.path, { mtime: file.stat.mtime, times });
    return times;
  }

  async function buildFigure(base: string, image: StoryImagesFile["chapters"][string][number]): Promise<Figure | null> {
    const imgAbs = resolveImageUrl(base, image.src);
    if (!imgAbs) return null;
    const mapAbs = image.maps ? resolveImageUrl(base, image.maps) : null;
    const reduce = reduceMq.matches;
    const [imgBytes, mapBytes] = await Promise.all([
      store.getBytes(imgAbs),
      reduce || !mapAbs ? Promise.resolve(null) : store.getBytes(mapAbs),
    ]);
    if (!imgBytes) return null;
    const imgUrl = URL.createObjectURL(new Blob([imgBytes], { type: "image/webp" }));
    const mapUrl = mapBytes ? URL.createObjectURL(new Blob([mapBytes], { type: "image/webp" })) : null;
    return new Figure(
      {
        image,
        imgUrl,
        mapUrl,
        dispose: () => {
          URL.revokeObjectURL(imgUrl);
          if (mapUrl) URL.revokeObjectURL(mapUrl);
        },
      },
      reduce,
    );
  }

  plugin.registerMarkdownPostProcessor(async (el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
    const fm = ctx.frontmatter as Record<string, unknown> | null | undefined;
    if (!fm || fm["rf-source"] !== "story") return;
    const manifestUrl = fm["rf-images"];
    if (typeof manifestUrl !== "string" || manifestUrl === "") return;
    const episode = episodeOf(fm);
    if (episode === null) return;
    const file = app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!(file instanceof TFile)) return;
    const sec = ctx.getSectionInfo(el);
    if (!sec) return;

    // Figures live as long as this rendered section: Obsidian keeps the section element while it is scrolled out of
    // the DOM and re-attaches it without re-running post-processors, and unloads this child when it drops the section.
    const life = new MarkdownRenderChild(el);
    const owned: Figure[] = [];
    let gone = false;
    life.onunload = () => {
      gone = true;
      for (const f of owned) f.destroy();
      owned.length = 0;
    };
    ctx.addChild(life);

    const times = await timesOf(file);
    const hits: number[] = [];
    times.forEach((t, k) => {
      if (t.line >= sec.lineStart && t.line <= sec.lineEnd) hits.push(k);
    });
    if (hits.length === 0) return;

    const manifest = await getManifest(manifestUrl);
    if (!manifest) return;
    const mine = imagesForChapter(manifest, episode).filter(
      (im) => hits.includes(im.after) || (im.after === -1 && hits[0] === 0),
    );
    if (mine.length === 0) return;

    const items = Array.from(el.querySelectorAll<HTMLElement>(":scope > p, :scope li"));
    const perItem = hits.length > 1 && items.length === hits.length;
    for (const im of mine) {
      if (el.querySelector(`[data-rf-img="${CSS.escape(im.key)}"]`)) continue;
      const fig = await buildFigure(manifestUrl, im);
      if (!fig) continue;
      // The section was dropped, or another run of this processor inserted it, while we were loading.
      if (gone || el.querySelector(`[data-rf-img="${CSS.escape(im.key)}"]`)) {
        fig.destroy();
        continue;
      }
      // The figure lives inside the section element so it is virtualized and removed together with it.
      if (im.after === -1) {
        if (perItem) items[0].before(fig.el);
        else el.prepend(fig.el);
      } else if (perItem) {
        items[hits.indexOf(im.after)].after(fig.el);
      } else {
        el.append(fig.el);
      }
      owned.push(fig);
      addFigure(fig);
    }
  });

  plugin.register(() => {
    destroyAllFigures();
    void store.whenIdle();
  });
  plugin.registerEvent(app.workspace.on("layout-change", requestRender));
  // Switching tabs hides the old view without a scroll: re-measure so its effects pause.
  plugin.registerEvent(app.workspace.on("active-leaf-change", requestRender));
}
