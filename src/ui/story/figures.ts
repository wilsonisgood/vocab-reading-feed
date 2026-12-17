// One story illustration: DOM, ink-wash, light-and-shade and element effects; plus the scroll runtime that drives
// every live figure (ported from story_no1 demo `render` / `animManage`).
import { at, inkProgress, lightProgress, lightWeight, mix, presetKeys } from "../../core/story/light";
import type { StoryImage } from "../../core/story/types";
import { pickAnims } from "../../core/story/schedule";
import { createAnim, type Anim } from "./fx";
import { InkLayer, inkGl } from "./ink";

const SCROLLER = ".markdown-preview-view";
/** At most this many Pixi apps at once; the nearest ones win. */
const MAX_ANIMS = 3;

export interface FigureSource {
  image: StoryImage;
  /** Blob URL of the picture. */
  imgUrl: string;
  /** Blob URL of the ink data map, or null for light only. */
  mapUrl: string | null;
  /** Called on destroy (revoke blob URLs). */
  dispose: () => void;
}

function div(cls: string): HTMLDivElement {
  const d = document.createElement("div");
  d.className = cls;
  return d;
}

export class Figure {
  readonly el: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly img: HTMLImageElement;
  private readonly tint = div("rf-story-fx rf-story-tint");
  private readonly win = div("rf-story-fx rf-story-win");
  private readonly shaft = div("rf-story-fx rf-story-shaft");
  private readonly glow = div("rf-story-fx rf-story-glow");
  private readonly vig = div("rf-story-fx rf-story-vig");
  private ink: InkLayer | null = null;
  private anim: Anim | null = null;
  private animLoading = false;
  private inkCv: HTMLCanvasElement | null = null;
  private readonly keys;
  private withInk = false;
  private imgLoaded = false;
  dead = false;
  /** Seen in the document at least once. */
  seen = false;
  readonly born = Date.now();
  scroller: HTMLElement | null = null;
  /** Distance of the figure centre from the scroller centre, in scroller heights (set by render). */
  dist = Infinity;

  constructor(private readonly src: FigureSource, private readonly reduce: boolean) {
    const im = src.image;
    this.keys = presetKeys(im.motion.preset);
    this.el = document.createElement("figure");
    this.el.className = "rf-story-fig";
    this.el.dataset.rfImg = im.key;
    this.frame = div("rf-story-frame");
    this.img = document.createElement("img");
    this.img.alt = im.alt;
    this.img.decoding = "async";
    this.img.src = src.imgUrl;
    this.frame.append(this.img);
    this.el.append(this.frame);
    // Hidden (space kept, so the text doesn't jump) until the picture is decoded and the ink layer is ready:
    // otherwise the frame's paper background flashes as a blank block first.
    this.el.classList.add("rf-story-loading");
    this.img.decode().then(
      () => {
        this.imgReady = true;
        this.tryReveal();
      },
      () => {
        this.el.style.display = "none"; // broken picture: no empty box
      },
    );
    if (reduce) return; // reduced motion: the final coloured picture only

    const G = inkGl();
    this.withInk = !!G && !!src.mapUrl;
    if (this.withInk && src.mapUrl) {
      this.inkCv = document.createElement("canvas");
      this.inkCv.className = "rf-story-inkcv";
      this.frame.append(this.inkCv);
      this.ink = new InkLayer(this.inkCv);
      this.el.classList.add("rf-story-wait");
      this.prepareInk(src.mapUrl);
    }
    const m = im.motion;
    if (m.win) {
      const [x0, y0, x1, y1] = m.win;
      this.win.style.clipPath = `inset(${y0 * 100}% ${(1 - x1) * 100}% ${(1 - y1) * 100}% ${x0 * 100}%)`;
    } else {
      this.win.style.display = "none";
    }
    this.frame.append(this.tint, this.win, this.shaft, this.glow, this.vig);
    this.img.addEventListener("load", () => {
      this.imgLoaded = true;
      requestRender();
    });
  }

  private imgReady = false;

  /** Fade in once the picture is decoded and (with ink) the ink layer is ready or has failed. */
  private tryReveal(): void {
    if (this.dead || !this.imgReady || !this.el.classList.contains("rf-story-loading")) return;
    if (this.ink && !this.ink.ready && !this.ink.failed) return;
    if (!this.reduce) this.render(); // paint the first frame (ink / light) before it becomes visible
    this.el.classList.remove("rf-story-loading");
    requestRender();
  }

  private get hasInk(): boolean {
    return this.ink !== null && !this.ink.failed;
  }

  private prepareInk(mapUrl: string): void {
    const ink = this.ink;
    if (!ink) return;
    const map = new Image();
    const done = () => {
      if (this.dead || ink.ready || ink.failed) return;
      if (!(this.img.complete && this.img.naturalWidth && map.complete && map.naturalWidth)) return;
      ink.upload(this.img, map);
      this.el.classList.remove("rf-story-wait");
      this.tryReveal();
      requestRender();
    };
    const fail = () => {
      ink.fail();
      this.el.classList.remove("rf-story-wait");
      this.tryReveal();
      requestRender();
    };
    this.img.addEventListener("load", done);
    this.img.addEventListener("error", fail);
    map.onload = done;
    map.onerror = fail;
    map.src = mapUrl;
    done();
  }

  /** Position of this figure in `scroller` → c (0 top … 1 bottom of the visible area), or null when unusable. */
  private measure(): { c: number; top: number; bottom: number; sh: number } | null {
    const r = this.frame.getBoundingClientRect();
    const sr = this.scroller ? this.scroller.getBoundingClientRect() : { top: 0, height: window.innerHeight };
    if (!sr.height) return null;
    const top = r.top - sr.top;
    const bottom = r.bottom - sr.top;
    return { c: (top + r.height / 2) / sr.height, top, bottom, sh: sr.height };
  }

  /** Paint for the current scroll position. False when it cannot be measured (hidden tab): effects pause. */
  render(): boolean {
    if (this.dead) return false;
    const m = this.measure();
    if (!m || this.frame.getBoundingClientRect().height === 0) {
      this.pause();
      return false;
    }
    if (this.reduce) return true;
    const { c, top, bottom, sh } = m;
    this.dist = Math.abs(c - 0.5);
    const onScreen = bottom > -50 && top < sh + 50;
    if (onScreen) this.paint(c);
    if (this.anim) {
      const vis = bottom > 0 && top < sh;
      this.anim.sync(vis, this.img.style.filter, this.img.style.transform);
    }
    return true;
  }

  /** Not on screen any more (section virtualized away, tab hidden): stop the ticker; the runtime drops Pixi. */
  pause(): void {
    this.dist = Infinity;
    this.anim?.sync(false, this.img.style.filter, this.img.style.transform);
  }

  private paint(c: number): void {
    const withInk = this.withInk;
    let inkDone = true;
    let failed = false;
    if (this.ink && !this.ink.failed) {
      inkDone = this.ink.draw(inkProgress(c));
    } else if (this.ink?.failed) {
      failed = true;
    }
    this.el.classList.toggle("rf-story-inking", !!this.ink && !this.ink.failed && !this.ink.done);
    const lw = lightWeight(c, withInk, inkDone, failed);
    const p = lightProgress(c, withInk);
    const v = at(this.keys, p);
    const gl = this.src.image.motion.glow ?? [0.5, 0.5];
    const [gx, gy] = gl;
    const L = (a: number, b: number) => mix(a, b, lw);
    this.img.style.filter = `brightness(${L(1, v.b).toFixed(3)}) saturate(${L(1, v.s).toFixed(3)})`;
    this.img.style.transform = `scale(${L(1, v.z).toFixed(4)})`;
    this.tint.style.background = v.tint[0];
    this.tint.style.opacity = String(v.tint[1] * lw);
    this.win.style.background = `linear-gradient(180deg,${v.win[0]},transparent 140%)`;
    this.win.style.opacity = String(v.win[1] * lw);
    const sa = this.src.image.motion.shaft;
    if (sa !== undefined) {
      this.shaft.style.background = `linear-gradient(${90 + sa}deg,${v.shaft[0]} 0%,transparent 55%)`;
      this.shaft.style.opacity = String(v.shaft[1] * lw);
    } else {
      this.shaft.style.opacity = "0";
    }
    this.glow.style.background = `radial-gradient(circle at ${gx * 100}% ${gy * 100}%,${v.glow[0]} 0%,transparent ${(v.glow[2] * 100).toFixed(1)}%)`;
    this.glow.style.opacity = String(v.glow[1] * lw);
    this.vig.style.background = `radial-gradient(ellipse at ${gx * 100}% ${Math.max(gy, 0.35) * 100}%,transparent 35%,rgba(20,12,8,${(v.vig * lw).toFixed(3)}) 100%)`;
  }

  /** Create or drop the Pixi app depending on distance (called by the runtime, which enforces MAX_ANIMS). */
  manageAnim(want: boolean): void {
    if (this.reduce || this.dead) return;
    const specs = this.src.image.anim?.fx;
    if (!specs || specs.length === 0) return;
    if (want && !this.anim && !this.animLoading && this.imgLoaded) {
      this.animLoading = true;
      void createAnim({
        frame: this.frame,
        before: this.tint,
        img: this.img,
        specs,
        getColor: () => (this.hasInk ? (this.ink?.uColor ?? 0) : 1),
      }).then((a) => {
        this.animLoading = false;
        if (!a) return;
        if (this.dead || !this.wantAnim) {
          a.destroy();
          return;
        }
        this.anim = a;
        requestRender();
      });
    } else if (!want && this.anim) {
      this.anim.destroy();
      this.anim = null;
    }
    this.wantAnim = want;
  }
  private wantAnim = false;

  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    this.anim?.destroy();
    this.anim = null;
    this.ink?.release();
    this.el.remove();
    this.src.dispose();
  }
}

// ---- runtime -------------------------------------------------------------------------------------------------

const figs = new Set<Figure>();
const scrollers = new Set<HTMLElement>();
let queued = false;
let resizeBound = false;

export function requestRender(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    renderAll();
  });
}

function bindScroller(s: HTMLElement): void {
  if (scrollers.has(s)) return;
  scrollers.add(s);
  s.addEventListener("scroll", requestRender, { passive: true });
}

function unbindUnused(): void {
  const used = new Set<HTMLElement>();
  for (const f of figs) if (f.scroller) used.add(f.scroller);
  for (const s of [...scrollers]) {
    if (used.has(s)) continue;
    s.removeEventListener("scroll", requestRender);
    scrollers.delete(s);
  }
  if (figs.size === 0 && resizeBound) {
    window.removeEventListener("resize", requestRender);
    resizeBound = false;
  }
}

function renderAll(): void {
  let pending = false;
  const live = new Map<Figure, boolean>();
  for (const f of [...figs]) {
    if (f.dead) {
      figs.delete(f);
      continue;
    }
    if (!f.el.isConnected) {
      // Out of the DOM: either not attached yet (sections are built off-screen first) or its section was virtualized
      // away. Obsidian re-attaches the same element without re-running post-processors, so the figure is kept
      // (paused, Pixi released) and destroyed only when its section unloads (installStory's MarkdownRenderChild).
      f.pause();
      live.set(f, false);
      if (!f.seen && Date.now() - f.born < 15000) pending = true;
      continue;
    }
    f.seen = true;
    const s = f.el.closest<HTMLElement>(SCROLLER);
    if (s !== f.scroller) {
      f.scroller = s;
      if (s) bindScroller(s);
    }
    live.set(f, f.render());
  }
  // Element effects: only the nearest MAX_ANIMS live figures within ~1.3 screens.
  const list = [...live.keys()];
  const want = pickAnims(
    list.map((f) => ({ live: live.get(f) === true, dist: f.dist })),
    MAX_ANIMS,
    1.3,
  );
  list.forEach((f, i) => f.manageAnim(want[i]));
  unbindUnused();
  if (pending) setTimeout(requestRender, 100);
}

export function addFigure(f: Figure): void {
  figs.add(f);
  if (!resizeBound) {
    window.addEventListener("resize", requestRender);
    resizeBound = true;
  }
  requestRender();
}

export function destroyAllFigures(): void {
  for (const f of figs) f.destroy();
  figs.clear();
  unbindUnused();
}
