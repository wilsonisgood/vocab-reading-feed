// Bookshelf + timeline drawing, independent of where it is mounted: the Bookshelf.md code block or the legacy tab
// (TODO 進度; mockup .tmp/shelf.tpl.html shelfView / timelineView).
import { debounce, MarkdownRenderChild, setIcon, TFile, type App, type MarkdownView } from "obsidian";
import { parseTimestamps } from "../../core/note/parse";
import { buildShelf, dayLabel, durationLabel, lineLabel, percentLabel, relDayLabel, stampLabel, timeline } from "../../core/shelf/logic";
import { DEFAULT_SHELF_STATE } from "../../core/shelf/types";
import type { LevelCounts, ShelfArticle, ShelfBook, ShelfSection, ShelfState, ShelfUnit } from "../../core/shelf/types";
import type { ReadingFeedSettings } from "../../core/types";
import { countsOf, unionCounts, WORDLIST_CREDIT } from "../../core/vocab/levels";
import { vtCountsOf, vtCountsOfBook, type VtCounts } from "../../core/shelf/vt";
import type { VocabCache } from "../../services/vocab/VocabCache";
import type { VtSource } from "../../services/vocab/VtSource";
import { collectInputs, type ParaCache } from "./collect";
import { isShelfFile, toggleIn, underFolder, vocabRows } from "./logic";

export interface ShelfDeps {
  getSettings: () => ReadingFeedSettings;
  saveSettings: () => Promise<void>;
  cache: VocabCache;
  /** Vocab Tracker's liked / strong sets (read from its data files); get() = null when VT is not installed. */
  vt: VtSource;
  /** Resolves once the vocab cache file has been loaded. */
  ready: Promise<void>;
}

const P = "rf-shelf-";
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class ShelfPanel extends MarkdownRenderChild {
  private sections: ShelfSection[] = [];
  private paras: ParaCache = new Map();
  private seq = 0;
  private scroller!: HTMLElement;
  private corner!: HTMLButtonElement;
  /** Book ids whose chapter list is open; map stops (`bookId|unitIndex`) that are open. Not remembered. */
  private openBooks = new Set<string>();
  private openStops = new Set<string>();
  /** Key of the open vocab popover: book id, or `c|<path>` for a chapter. */
  private pop: string | null = null;
  private loaded = false;
  /** VT numerators per book id / note path; empty when VT data is unavailable. */
  private bookVt = new Map<string, VtCounts>();
  private noteVt = new Map<string, VtCounts>();

  /** `embedded` = drawn inside a note (flows with the page) instead of filling a tab. */
  constructor(
    private readonly app: App,
    containerEl: HTMLElement,
    private readonly deps: ShelfDeps,
    private readonly embedded = false,
  ) {
    super(containerEl);
  }

  private get st(): ShelfState {
    const s = this.deps.getSettings();
    if (!s.shelf) s.shelf = { ...DEFAULT_SHELF_STATE };
    return s.shelf;
  }
  private save(): void {
    void this.deps.saveSettings();
  }

  onload(): void {
    const root = this.containerEl;
    root.empty();
    root.addClass(`${P}root`);
    if (this.embedded) root.addClass(`${P}embed`);
    this.scroller = root.createDiv(`${P}scroll`);
    this.corner = root.createEl("button", { cls: `${P}corner` });
    this.corner.addEventListener("click", () => {
      this.st.tab = this.st.tab === "shelf" ? "timeline" : "shelf";
      this.pop = null;
      this.save();
      this.render();
    });
    root.addEventListener("click", (e) => {
      if (this.pop && !(e.target as HTMLElement).closest(`.${P}pop, .${P}popbtn`)) {
        this.pop = null;
        this.render();
      }
    });

    const later = debounce(() => void this.refresh(), 500, true);
    // Editing Bookshelf.md itself must not trigger a re-scan (it is not an article).
    const relevant = (path: string): boolean => {
      const folder = this.deps.getSettings().folder;
      return underFolder(path, folder) && !isShelfFile(path, folder);
    };
    const { vault, metadataCache, workspace } = this.app;
    this.registerEvent(vault.on("modify", (f) => relevant(f.path) && later()));
    this.registerEvent(vault.on("create", (f) => relevant(f.path) && later()));
    this.registerEvent(vault.on("delete", (f) => {
      if (!relevant(f.path)) return;
      this.deps.cache.remove(f.path);
      later();
    }));
    this.registerEvent(vault.on("rename", (f, old) => {
      if (!relevant(f.path) && !relevant(old)) return;
      this.deps.cache.rename(old, f.path);
      later();
    }));
    this.registerEvent(metadataCache.on("changed", (f) => relevant(f.path) && later()));
    // Reading progress lives in settings and fires no event → recompute whenever the leaf holding this panel becomes active.
    this.registerEvent(workspace.on("active-leaf-change", (leaf) => {
      if (leaf?.view.containerEl.contains(this.containerEl)) void this.refresh();
    }));

    this.render();
    void this.refresh();
  }

  // ── data ────────────────────────────────────────────────────────────────────

  private async collectAndBuild(): Promise<import("obsidian").TFile[]> {
    const s = this.deps.getSettings();
    const { inputs, pending } = await collectInputs(this.app, s.folder, s.progress ?? {}, this.deps.cache, this.paras);
    this.sections = buildShelf(inputs, this.st.sort);
    for (const sec of this.sections) {
      for (const b of sec.books) b.vocab = unionCounts(b.articles.map((a) => a.words));
    }
    this.bookVt.clear();
    this.noteVt.clear();
    const sets = await this.deps.vt.get();
    if (sets) {
      for (const sec of this.sections) {
        for (const b of sec.books) {
          const bv = vtCountsOfBook(b.articles.map((a) => a.words), sets);
          if (bv) this.bookVt.set(b.id, bv);
          for (const a of b.articles) if (a.words) this.noteVt.set(a.path, vtCountsOf(a.words, sets));
        }
      }
    }
    return pending;
  }

  private async refresh(): Promise<void> {
    const seq = ++this.seq;
    await this.deps.ready;
    const pending = await this.collectAndBuild();
    if (seq !== this.seq) return;
    this.loaded = true;
    this.render();
    if (!pending.length) return;
    // Fill the missing word sets one note at a time in the background; redraw once at the end.
    for (const f of pending) {
      await this.deps.cache.ensure(f.path, f.stat.mtime, () => this.app.vault.cachedRead(f));
      if (seq !== this.seq) return;
      await tick();
    }
    await this.collectAndBuild();
    if (seq !== this.seq) return;
    this.render();
  }

  // ── render ──────────────────────────────────────────────────────────────────

  private render(): void {
    const st = this.st;
    const shelf = st.tab === "shelf";
    const top = this.scroller.scrollTop;
    this.scroller.empty();
    this.corner.empty();
    setIcon(this.corner, shelf ? "clock" : "library");
    const tip = shelf ? "切到時間軸" : "切到書架";
    this.corner.setAttr("aria-label", tip);
    this.corner.setAttr("title", tip);

    const pane = this.scroller.createDiv(`${P}pane`);
    pane.createDiv({ cls: `${P}title`, text: "Reading Feed" });
    pane.createDiv({ cls: `${P}sub`, text: shelf ? "書架" : "時間軸（依最後閱讀時間）" });
    if (!this.loaded) {
      pane.createDiv({ cls: `${P}note`, text: "讀取中…" });
    } else if (shelf) {
      this.renderSortBar(pane);
      this.renderShelf(pane);
    } else {
      this.renderTimeline(pane);
    }
    this.scroller.scrollTop = top;
  }

  private renderSortBar(parent: HTMLElement): void {
    const bar = parent.createDiv(`${P}sortbar`);
    bar.createSpan({ text: "排序：" });
    const items: [ShelfState["sort"], string][] = [["alpha", "照字母"], ["last", "最後閱讀時間"], ["time", "累計閱讀時間"]];
    for (const [k, label] of items) {
      const b = bar.createEl("button", { text: label });
      b.setAttr("aria-pressed", String(this.st.sort === k));
      b.addEventListener("click", () => {
        this.st.sort = k;
        this.save();
        void this.refresh();
      });
    }
  }

  private renderShelf(parent: HTMLElement): void {
    if (!this.sections.some((s) => s.books.length)) {
      parent.createDiv({ cls: `${P}note`, text: "還沒有可以顯示的書。到「我的書」或 TED 載入筆記後會出現在這裡。" });
      return;
    }
    for (const sec of this.sections) {
      const closed = this.st.closedSections.includes(sec.name);
      const box = parent.createEl("section", { cls: `${P}sec` });
      const h = box.createEl("h3", { cls: `${P}sec-h` });
      const btn = h.createEl("button", { cls: `${P}sec-btn` });
      btn.setAttr("aria-expanded", String(!closed));
      setIcon(btn.createSpan(`${P}caret`), closed ? "chevron-right" : "chevron-down");
      btn.createSpan({ text: sec.name });
      btn.createSpan({ cls: `${P}sec-n`, text: `${sec.books.length} 本` });
      btn.addEventListener("click", () => {
        this.st.closedSections = toggleIn(this.st.closedSections, sec.name);
        this.save();
        this.render();
      });
      if (closed) continue;
      const grid = box.createDiv(`${P}grid`);
      for (const b of sec.books) this.renderBook(grid, b);
    }
  }

  private renderBook(grid: HTMLElement, b: ShelfBook): void {
    const open = this.openBooks.has(b.id);
    const cell = grid.createDiv({ cls: `${P}cell${open ? " wide" : ""}` });
    const card = cell.createDiv({ cls: `${P}card${b.cover ? " has-img" : ""}` });
    card.style.setProperty("--c", b.color);
    if (b.cover) card.style.setProperty("--img", `url("${b.cover.replace(/"/g, "%22")}")`);

    const top = card.createDiv(`${P}s-top`);
    const head = top.createDiv();
    head.createDiv({ cls: `${P}s-title`, text: b.name });
    head.createDiv({ cls: `${P}s-sub`, text: this.stampText(b.last, b.seconds) });
    top.createSpan({ cls: `${P}badge`, text: percentLabel(b.pct), attr: { title: "這本讀過的段落比例" } });

    const icons = card.createDiv(`${P}s-icons`);
    const left = icons.createDiv(`${P}c-l`);
    const vb = left.createEl("button", { cls: `${P}ib ${P}popbtn`, attr: { "aria-label": "單字級別", title: "單字級別" } });
    vb.setAttr("aria-expanded", String(this.pop === b.id));
    setIcon(vb, "chart-column");
    vb.addEventListener("click", () => this.togglePop(b.id));

    const arrow = icons.createEl("button", {
      cls: `${P}ib ${P}arrow${open ? " on" : ""}`,
      attr: { "aria-label": "章節", "aria-expanded": String(open), title: `章節 ${b.doneN}/${b.articles.length}` },
    });
    setIcon(arrow, "chevron-down");
    arrow.addEventListener("click", () => {
      if (this.openBooks.has(b.id)) this.openBooks.delete(b.id);
      else this.openBooks.add(b.id);
      this.render();
    });

    const right = icons.createDiv(`${P}c-r`);
    if (b.lastPos) {
      const pos = b.lastPos.article;
      const l = right.createEl("button", { cls: `${P}lnk`, text: `${b.lastPos.label} >` });
      l.addEventListener("click", () => void this.openAt(pos, pos.furthest));
    } else {
      right.createSpan({ cls: `${P}lnk dis`, text: "尚未開始" });
    }

    if (this.pop === b.id) this.renderPop(card, "單字（B1–C2）", "這本", b.vocab, this.bookVt.get(b.id) ?? null, false);
    if (open) this.renderBookBody(cell, b);
  }

  private renderBookBody(cell: HTMLElement, b: ShelfBook): void {
    const body = cell.createDiv(`${P}open-chs`);
    const map = b.kind === "story" && b.units.length > 0 && this.st.storyMap;
    if (b.kind === "story" && b.units.length > 0) {
      const sw = body.createDiv(`${P}mapsw`);
      for (const [isMap, label] of [[false, "章節清單"], [true, "旅行地圖"]] as const) {
        const btn = sw.createEl("button", { text: label });
        btn.setAttr("aria-pressed", String(this.st.storyMap === isMap));
        btn.addEventListener("click", () => {
          this.st.storyMap = isMap;
          this.save();
          this.render();
        });
      }
    }
    if (map) this.renderMap(body, b);
    else this.renderChapters(body, b.articles, false);
  }

  private renderChapters(parent: HTMLElement, arts: ShelfArticle[], showBook: boolean): void {
    const list = parent.createDiv(`${P}chs`);
    for (const a of arts) this.renderChapter(list, a, showBook);
  }

  private renderMap(parent: HTMLElement, b: ShelfBook): void {
    const route = parent.createDiv(`${P}route`);
    const here = b.lastPos?.article.unit?.index ?? null;
    b.units.forEach((u: ShelfUnit, i) => {
      const fin = u.articles.length > 0 && u.doneN === u.articles.length;
      const todo = u.articles.every((a) => !a.started);
      const key = `${b.id}|${u.index}`;
      const open = this.openStops.has(key);
      const stop = route.createDiv({ cls: `${P}stop${fin ? " fin" : ""}${todo ? " todo" : ""}` });
      stop.style.setProperty("--c", u.color);
      const node = stop.createDiv(`${P}node`);
      node.style.setProperty("--p", String(u.pct * 100));
      node.createEl("b", { text: fin ? "✓" : String(i + 1) });
      const btn = stop.createEl("button", { cls: `${P}stop-btn` });
      btn.setAttr("aria-expanded", String(open));
      const name = btn.createDiv(`${P}stop-name`);
      name.createSpan({ text: u.title });
      if (here === u.index) name.createSpan({ cls: `${P}here`, text: "你在這裡" });
      const meta = btn.createDiv(`${P}meta`);
      meta.createSpan({ text: `${u.doneN}/${u.articles.length} 章` });
      meta.createSpan({ text: `第 ${u.first}${u.last > u.first ? `–${u.last}` : ""} 章` });
      meta.createSpan({ text: open ? "收起" : "看章節" });
      const bar = btn.createDiv(`${P}bar`);
      bar.createEl("i").style.width = `${u.pct * 100}%`;
      btn.addEventListener("click", () => {
        if (this.openStops.has(key)) this.openStops.delete(key);
        else this.openStops.add(key);
        this.render();
      });
      if (open) this.renderChapters(stop, u.articles, false);
    });
  }

  private renderChapter(parent: HTMLElement, a: ShelfArticle, showBook: boolean): void {
    const key = `c|${a.path}`;
    const read = a.started && a.last > 0;
    const cc = parent.createDiv({ cls: `${P}cc${read ? "" : " new"}` });
    cc.style.setProperty("--c", a.color);
    const badge = cc.createDiv(`${P}cc-badge`);
    badge.createEl("small", { text: "Ch." });
    badge.createEl("b", { text: a.chNo });

    const main = cc.createDiv(`${P}cc-main`);
    const r1 = main.createDiv(`${P}cc-r1`);
    const name = r1.createEl("button", { cls: `${P}cc-name`, text: a.name, attr: { title: "開啟這篇筆記" } });
    name.addEventListener("click", () => void this.openAt(a, null));
    const pct = r1.createSpan(`${P}cc-pct`);
    if (a.started) pct.setText(percentLabel(a.pct));
    if (a.done) pct.createSpan({ cls: `${P}cc-ok`, text: " ✓" });
    const r2 = main.createDiv({ cls: `${P}cc-r2`, text: this.stampText(a.last, a.seconds, read) });
    const hearts = this.noteVt.get(a.path)?.hearts;
    if (a.started && hearts !== undefined) {
      r2.createSpan({ cls: `${P}cc-h`, text: `♥${hearts}`, attr: { title: "這章出現的愛心或勾的字（B1–C2）" } });
    }
    if (showBook) main.createDiv({ cls: `${P}cc-r2`, text: `${a.section} › ${a.book}` });

    const r3 = cc.createDiv(`${P}cc-r3`);
    const vb = r3.createEl("button", { cls: `${P}ib sm ${P}popbtn`, attr: { "aria-label": "這章的單字級別" } });
    vb.setAttr("aria-expanded", String(this.pop === key));
    setIcon(vb, "chart-column");
    vb.addEventListener("click", () => this.togglePop(key));
    const line = lineLabel(a);
    if (line) {
      const l = r3.createEl("button", { cls: `${P}lnk`, text: `${line} >` });
      l.addEventListener("click", () => void this.openAt(a, a.furthest));
    } else {
      r3.createSpan();
    }
    if (this.pop === key) this.renderPop(cc, "這章單字（B1–C2）", "這章", a.words ? countsOf(a.words) : null, this.noteVt.get(a.path) ?? null, true);
  }

  private renderPop(parent: HTMLElement, title: string, who: string, counts: LevelCounts | null, vt: VtCounts | null, chapter: boolean): void {
    const pop = parent.createDiv({ cls: `${P}pop${chapter ? " cpop" : ""}`, attr: { role: "dialog" } });
    pop.createDiv({ cls: `${P}pop-h`, text: title });
    if (!counts) {
      pop.createDiv({ cls: `${P}pop-n`, text: "計算中…" });
    } else {
      const grid = pop.createDiv(`${P}vocab`);
      for (const r of vocabRows(counts)) {
        const liked = vt?.liked[r.level] ?? 0;
        const strong = vt?.strong[r.level] ?? 0;
        const title = vt ? `${r.level}：愛心或勾 ${liked}、答對 5 次以上 ${strong}、共 ${r.n} 字` : `${r.level}：共 ${r.n} 字`;
        const vc = grid.createDiv({ cls: `${P}vc`, attr: { title } });
        vc.createSpan({ cls: `${P}lv`, text: r.level });
        vc.createSpan({ cls: `${P}vn`, text: vt ? `${liked}/${r.n}` : String(r.n) });
        const bar = vc.createDiv(`${P}vbar`);
        if (vt) {
          const t = Math.max(1, r.n);
          bar.createEl("i", { cls: "l" }).style.width = `${(liked / t) * 100}%`;
          bar.createEl("i", { cls: "s" }).style.width = `${(strong / t) * 100}%`;
        } else {
          bar.createEl("i").style.width = `${r.pct}%`;
        }
      }
    }
    pop.createDiv({ cls: `${P}pop-n`, text: vt ? `愛心或勾 / ${who}不重複字數` : `${who}不重複字數（難度分布）` });
    pop.createDiv({ cls: `${P}pop-n ${P}credit`, text: WORDLIST_CREDIT });
  }

  private togglePop(key: string): void {
    this.pop = this.pop === key ? null : key;
    this.render();
  }

  private renderTimeline(parent: HTMLElement): void {
    const days = timeline(this.sections);
    const tl = parent.createDiv(`${P}tl`);
    const now = Date.now();
    for (const d of days) {
      const closed = this.st.closedDays.includes(d.day);
      const row = tl.createDiv(`${P}tl-day`);
      const btn = row.createEl("button", { cls: `${P}tl-btn` });
      btn.setAttr("aria-expanded", String(!closed));
      setIcon(btn.createSpan(`${P}caret`), closed ? "chevron-right" : "chevron-down");
      btn.createSpan({ text: dayLabel(d.day) });
      btn.createSpan({ cls: `${P}tl-rel`, text: `${relDayLabel(d.day, now)} · ${d.articles.length} 章` });
      btn.addEventListener("click", () => {
        this.st.closedDays = toggleIn(this.st.closedDays, d.day);
        this.save();
        this.render();
      });
      if (!closed) this.renderChapters(tl, d.articles, true);
    }
    parent.createDiv({ cls: `${P}note`, text: "尚未開始的章不在時間軸上。" });
  }

  private stampText(last: number, seconds: number, read = last > 0): string {
    return read ? `${stampLabel(last)} · 累計 ${durationLabel(seconds)}` : "尚未開始";
  }

  // ── open a note ─────────────────────────────────────────────────────────────

  /** New tab; `idx` = paragraph ordinal to scroll to in reading mode, null = from the top. */
  private async openAt(a: ShelfArticle, idx: number | null): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(a.path);
    if (!(file instanceof TFile)) return;
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
    if (idx === null || idx < 0) return;
    const st = leaf.getViewState();
    await leaf.setViewState({ ...st, state: { ...st.state, mode: "preview" } });
    await sleep(300);
    const view = leaf.view as MarkdownView;
    const el = view.containerEl.querySelector<HTMLElement>(`[data-rf-idx="${idx}"]`);
    if (el) {
      el.scrollIntoView({ block: "center" });
      return;
    }
    // Long notes are virtualised: the paragraph may not be rendered yet → scroll by source line.
    const line = parseTimestamps(await this.app.vault.cachedRead(file))[idx]?.line;
    const pm = view.previewMode as unknown as { applyScroll?: (line: number) => void } | undefined;
    if (line !== undefined) pm?.applyScroll?.(line);
  }
}
