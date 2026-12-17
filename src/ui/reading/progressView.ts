// Reading-progress glue (METHOD §1): paragraph dwell observer and the title badge. DOM only; counting is ReadingTracker.
import type { MarkdownView } from "obsidian";
import type { ReadingTracker } from "../../services/progress/ReadingTracker";
import { fullyInside, type Box } from "./logic";

const BAD_HOST = ".hover-popover, .markdown-embed";

function box(r: DOMRect): Box {
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

/** Whole paragraph on screen in a real reading view (not an embed / hover preview), window visible. */
export function stillVisible(el: HTMLElement): boolean {
  if (!el.isConnected || document.visibilityState !== "visible") return false;
  if (!el.closest(".markdown-reading-view") || el.closest(BAD_HOST)) return false;
  const clips: Box[] = [{ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }];
  const scroller = el.closest<HTMLElement>(".markdown-preview-view");
  if (scroller) clips.push(box(scroller.getBoundingClientRect()));
  return fullyInside(box(el.getBoundingClientRect()), clips);
}

/** One global observer: a paragraph fully visible starts its dwell timer in the tracker, leaving cancels it. */
export function createDwellObserver(tracker: ReadingTracker, totalOf: (path: string) => number) {
  const meta = new WeakMap<Element, { path: string; idx: number }>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const m = meta.get(e.target);
        if (!m) continue;
        const el = e.target as HTMLElement;
        if (e.isIntersecting && e.intersectionRatio >= 0.99) {
          if (el.closest(BAD_HOST)) continue;
          const total = totalOf(m.path);
          if (total > 0) tracker.visible(m.path, m.idx, total, () => stillVisible(el));
        } else {
          tracker.hidden(m.path, m.idx);
        }
      }
    },
    { threshold: [1] },
  );
  return {
    observe(el: HTMLElement, path: string, idx: number): void {
      meta.set(el, { path, idx });
      io.observe(el);
    },
    disconnect(): void {
      io.disconnect();
    },
  };
}

/**
 * Put / update / remove the percent badge of a view. Next to the banner title when there is a banner,
 * else as the next sibling of `.inline-title` (never inside it: it is contentEditable and would rename the file).
 */
export function syncBadge(view: MarkdownView, percent: number | null): void {
  const root = view.previewMode.containerEl;
  const badges = Array.from(root.querySelectorAll<HTMLElement>(".rf-pbadge"));
  const drop = (list: HTMLElement[]) => list.forEach((b) => b.remove());
  if (percent === null) return drop(badges);
  const text = `${percent}%`;
  const bannerTitle = root.querySelector<HTMLElement>(".rf-banner-title");
  const inline = root.querySelector<HTMLElement>(".mod-header .inline-title");
  const okAt = (b: HTMLElement) => (bannerTitle ? b.parentElement === bannerTitle : !!inline && b.previousElementSibling === inline);
  const keep = badges.find(okAt);
  drop(badges.filter((b) => b !== keep));
  if (keep) {
    if (keep.textContent !== text) keep.textContent = text;
    return;
  }
  const el = createSpan({ cls: "rf-pbadge", text, attr: { title: "這篇讀過的段落比例（Reading Feed）" } });
  if (bannerTitle) bannerTitle.appendChild(el);
  else if (inline) inline.after(el);
}

export function removeAllBadges(): void {
  document.querySelectorAll(".rf-pbadge").forEach((b) => b.remove());
}
