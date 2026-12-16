// Bookshelf + timeline pure logic (TODO 進度; mockup docs/design/bookshelf-layouts.html): sections → books →
// chapters, aggregates, sorting, timeline grouping and display labels. No DOM, no obsidian.
import { READ_DONE_RATIO } from "../types";
import { readCount } from "../progress/logic";
import { SHELF_SECTIONS } from "./types";
import type { ArticleInput, ShelfArticle, ShelfBook, ShelfSection, ShelfSort, ShelfUnit } from "./types";

const PAL = ["#2f6f73", "#7a2638", "#5b5f8a", "#8a5a2f", "#4b6b3c", "#a0522d", "#3c6e9e"];

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, "en", { numeric: true });

function chapterNo(a: ArticleInput): string {
  if (a.chapter !== null && a.chapter !== undefined) return String(a.chapter);
  const m = /^\s*(\d+)/.exec(a.name);
  return m ? String(Number(m[1])) : "";
}

function buildBook(section: string, name: string, items: ArticleInput[]): ShelfBook {
  const kind = items[0].kind;
  const color = PAL[hash(name) % PAL.length];
  const base = items.slice().sort(byName);
  const book: ShelfBook = {
    id: `${section}/${name}`, name, section, kind, articles: [], doneN: 0, pct: 0, seconds: 0, last: 0,
    color, cover: null, units: [], vocab: null, lastPos: null,
  };
  const arts: ShelfArticle[] = base.map((inp, i) => {
    const p = inp.progress;
    const read = p ? readCount({ ...p, total: inp.paragraphs }) : 0;
    const pct = inp.paragraphs > 0 ? read / inp.paragraphs : 0;
    return {
      ...inp, book$: book, read, pct, done: inp.paragraphs > 0 && pct >= READ_DONE_RATIO, started: read > 0,
      seconds: p?.seconds ?? 0, last: p?.last ?? 0, furthest: p?.furthest ?? -1,
      color,
      chNo: kind === "ted" ? String(i + 1) : chapterNo(inp),
    };
  });

  // Units (story only): chapters grouped by unit index; chapters without a unit take the book colour.
  const unitMap = new Map<number, ShelfArticle[]>();
  for (const a of arts) {
    if (!a.unit) continue;
    a.color = a.unit.color;
    const list = unitMap.get(a.unit.index);
    if (list) list.push(a);
    else unitMap.set(a.unit.index, [a]);
  }
  book.units = [...unitMap.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([index, list]): ShelfUnit => {
      const u = list[0].unit!;
      const nums = list.map((a) => (a.chapter ?? Number(a.chNo))).filter((n) => Number.isFinite(n));
      return {
        index, title: u.title, color: u.color,
        first: nums.length ? Math.min(...nums) : 0, last: nums.length ? Math.max(...nums) : 0,
        articles: list, doneN: list.filter((a) => a.done).length,
        pct: list.reduce((n, a) => n + Math.min(1, a.pct), 0) / Math.max(1, list.length),
      };
    });

  const totalPara = arts.reduce((n, a) => n + a.paragraphs, 0);
  book.articles = arts;
  book.doneN = arts.filter((a) => a.done).length;
  book.pct = totalPara > 0 ? arts.reduce((n, a) => n + a.read, 0) / totalPara : 0;
  book.seconds = arts.reduce((n, a) => n + a.seconds, 0);
  book.last = arts.reduce((m, a) => Math.max(m, a.last), 0);
  book.cover = arts.find((a) => a.cover)?.cover ?? null;
  // Most recent started chapter; ties → the later one (idx = alphabetical position).
  let cur: ShelfArticle | null = null;
  arts.forEach((a) => {
    if (a.last > 0 && a.started && (!cur || a.last >= cur.last)) cur = a;
  });
  if (cur) {
    const c: ShelfArticle = cur;
    book.lastPos = { article: c, label: `Ch.${c.chNo}-Line.${c.furthest + 1}` };
  }
  return book;
}

export function buildShelf(inputs: ArticleInput[], sort: ShelfSort): ShelfSection[] {
  return SHELF_SECTIONS.map((name) => {
    const groups = new Map<string, ArticleInput[]>();
    for (const inp of inputs) {
      if (inp.section !== name) continue;
      const g = groups.get(inp.book);
      if (g) g.push(inp);
      else groups.set(inp.book, [inp]);
    }
    const books = [...groups.entries()].map(([b, items]) => buildBook(name, b, items));
    for (const b of books) {
      b.articles = sortArticles(b.articles, sort);
      for (const u of b.units) u.articles = sortArticles(u.articles, sort);
    }
    return { name, books: sortBooks(books, sort) };
  });
}

function sortBy<T extends { name: string; last: number; seconds: number }>(arr: T[], sort: ShelfSort): T[] {
  const a = arr.slice();
  if (sort === "alpha") a.sort(byName);
  else if (sort === "last") a.sort((x, y) => y.last - x.last || byName(x, y));
  else a.sort((x, y) => y.seconds - x.seconds || byName(x, y));
  return a;
}

export function sortBooks(books: ShelfBook[], sort: ShelfSort): ShelfBook[] {
  return sortBy(books, sort);
}

export function sortArticles(arts: ShelfArticle[], sort: ShelfSort): ShelfArticle[] {
  return sortBy(arts, sort);
}

export interface TimelineDay {
  /** YYYY-MM-DD, local time. */
  day: string;
  articles: ShelfArticle[];
}

const pad = (n: number): string => String(n).padStart(2, "0");

function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Started chapters only, newest first, grouped by local day; same-day ties → higher chapter, then name. */
export function timeline(sections: ShelfSection[]): TimelineDay[] {
  const arts = sections
    .flatMap((s) => s.books.flatMap((b) => b.articles))
    .filter((a) => a.started && a.last > 0)
    .sort((x, y) => y.last - x.last || (y.chapter ?? 0) - (x.chapter ?? 0) || byName(x, y));
  const days: TimelineDay[] = [];
  for (const a of arts) {
    const day = localDay(a.last);
    const tail = days[days.length - 1];
    if (tail && tail.day === day) tail.articles.push(a);
    else days.push({ day, articles: [a] });
  }
  return days;
}

/** "2026/12/15 11:22" (local, zero-padded). */
export function stampLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** < 60 min → "8 分"; else "2 時 21 分". */
export function durationLabel(seconds: number): string {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 時 ${m % 60} 分`;
}

export function percentLabel(pct: number): string {
  return `${Math.round(pct * 100)}%`;
}

/** "2026-12-15" → "12/15". */
export function dayLabel(day: string): string {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
}

/** 今天／昨天／N 天前 (calendar days, local). */
export function relDayLabel(day: string, now: number): string {
  const d = new Date(now);
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const that = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))).getTime();
  const n = Math.round((today - that) / 864e5);
  return n === 0 ? "今天" : n === 1 ? "昨天" : `${n} 天前`;
}

export function lineLabel(a: ShelfArticle): string | null {
  return a.started ? `Line.${a.furthest + 1}` : null;
}
