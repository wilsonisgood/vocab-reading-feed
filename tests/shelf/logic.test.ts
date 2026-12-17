import { describe, expect, it } from "vitest";
import {
  buildShelf, dayLabel, durationLabel, lineLabel, percentLabel, relDayLabel, sortArticles, sortBooks, stampLabel, timeline,
} from "../../src/core/shelf/logic";
import type { ArticleInput } from "../../src/core/shelf/types";
import type { NoteProgress } from "../../src/core/types";

const t = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime();

function prog(read: string, p: Partial<NoteProgress> = {}): NoteProgress {
  return { read, total: 10, furthest: -1, seconds: 0, last: 0, ...p };
}

function art(o: Partial<ArticleInput> & { name: string }): ArticleInput {
  return {
    path: `x/${o.name}.md`, section: "Private Podcast", book: "Pod", kind: "book", chapter: null, paragraphs: 10,
    progress: undefined, unit: null, cover: null, words: null, ...o,
  };
}

describe("buildShelf structure", () => {
  it("returns the three sections in order, empty ones included", () => {
    const s = buildShelf([art({ name: "1 a" })], "alpha");
    expect(s.map((x) => x.name)).toEqual(["Stories", "Private Podcast", "TED"]);
    expect(s[0].books).toEqual([]);
    expect(s[1].books).toHaveLength(1);
    expect(s[2].books).toEqual([]);
  });

  it("ted: one book, chNo by alphabetical position", () => {
    const mk = (n: string) => art({ name: n, section: "TED", book: "TED", kind: "ted" });
    const [, , ted] = buildShelf([mk("b talk"), mk("a talk"), mk("c talk")], "alpha");
    expect(ted.books).toHaveLength(1);
    expect(ted.books[0].articles.map((a) => [a.name, a.chNo])).toEqual([["a talk", "1"], ["b talk", "2"], ["c talk", "3"]]);
  });

  it("book chNo: chapter, else filename number, else empty", () => {
    const [, pod] = buildShelf([art({ name: "x", chapter: 7 }), art({ name: "12 hello" }), art({ name: "zzz" })], "alpha");
    const m = Object.fromEntries(pod.books[0].articles.map((a) => [a.name, a.chNo]));
    expect(m).toEqual({ x: "7", "12 hello": "12", zzz: "" });
  });

  it("story units: grouping, pct mean (capped), range, colour", () => {
    const u1 = { index: 1, title: "U1", color: "#111", inUnit: 1 };
    const u2 = { index: 2, title: "U2", color: "#222", inUnit: 1 };
    const mk = (name: string, chapter: number, unit: typeof u1 | null, read: string) =>
      art({ name, section: "Stories", book: "S", kind: "story", chapter, unit, progress: prog(read) });
    const [st] = buildShelf(
      [mk("c1", 1, u1, "0-9"), mk("c2", 2, u1, "0-4"), mk("c3", 3, u2, ""), mk("c4", 4, null, "")],
      "alpha",
    );
    const b = st.books[0];
    expect(b.units.map((u) => [u.index, u.first, u.last, u.doneN])).toEqual([[1, 1, 2, 1], [2, 3, 3, 0]]);
    expect(b.units[0].pct).toBeCloseTo(0.75);
    const col = Object.fromEntries(b.articles.map((a) => [a.name, a.color]));
    expect(col.c1).toBe("#111");
    expect(col.c3).toBe("#222");
    expect(col.c4).toBe(b.color);
    expect(b.color).toMatch(/^#/);
  });

  it("book aggregates: pct, doneN, seconds, last, cover; article fields", () => {
    const [, pod] = buildShelf(
      [
        art({ name: "1 a", progress: prog("0-8", { seconds: 100, last: 500, furthest: 8 }), cover: "u" }),
        art({ name: "2 b", progress: prog("0-1", { seconds: 50, last: 900, furthest: 1 }) }),
        art({ name: "3 c" }),
      ],
      "alpha",
    );
    const b = pod.books[0];
    expect(b.id).toBe("Private Podcast/Pod");
    expect(b.pct).toBeCloseTo(11 / 30);
    expect(b.doneN).toBe(1);
    expect(b.seconds).toBe(150);
    expect(b.last).toBe(900);
    expect(b.cover).toBe("u");
    expect(b.vocab).toBeNull();
    const [a, , c] = b.articles;
    expect(a.read).toBe(9);
    expect(a.done).toBe(true);
    expect(a.started).toBe(true);
    expect(c).toMatchObject({ read: 0, pct: 0, started: false, seconds: 0, last: 0, furthest: -1, done: false });
    expect(a.book$).toBe(b);
  });

  it("denominator is input.paragraphs, not progress.total", () => {
    const [, pod] = buildShelf([art({ name: "a", paragraphs: 4, progress: prog("0-9", { total: 10 }) })], "alpha");
    expect(pod.books[0].articles[0].read).toBe(4);
    expect(pod.books[0].articles[0].pct).toBe(1);
  });

  it("lastPos: null when unread; latest started chapter; Line = furthest+1", () => {
    let [, pod] = buildShelf([art({ name: "1 a" })], "alpha");
    expect(pod.books[0].lastPos).toBeNull();
    [, pod] = buildShelf(
      [
        art({ name: "1 a", chapter: 1, progress: prog("0-2", { last: 100, furthest: 2 }) }),
        art({ name: "2 b", chapter: 13, progress: prog("0-12", { last: 200, furthest: 12 }) }),
        art({ name: "3 c", chapter: 3, progress: prog("", { last: 300 }) }),
      ],
      "alpha",
    );
    expect(pod.books[0].lastPos?.label).toBe("Ch.13-Line.13");
    expect(pod.books[0].lastPos?.article.name).toBe("2 b");
  });
});

describe("sorting", () => {
  const items = [
    art({ name: "10 j", progress: prog("0", { last: 100, seconds: 10, furthest: 0 }) }),
    art({ name: "2 b", progress: prog("0", { last: 300, seconds: 10, furthest: 0 }) }),
    art({ name: "1 a", progress: prog("0", { last: 100, seconds: 90, furthest: 0 }) }),
  ];
  const names = (s: "alpha" | "last" | "time") =>
    buildShelf(items, s)[1].books[0].articles.map((a) => a.name);
  it("alpha numeric", () => expect(names("alpha")).toEqual(["1 a", "2 b", "10 j"]));
  it("last desc, ties by name", () => expect(names("last")).toEqual(["2 b", "1 a", "10 j"]));
  it("time desc, ties by name", () => expect(names("time")).toEqual(["1 a", "2 b", "10 j"]));

  it("books sort and do not mutate input", () => {
    const mk = (b: string, last: number, secs: number) =>
      art({ name: "1", book: b, progress: prog("0", { last, seconds: secs, furthest: 0 }) });
    const sec = buildShelf([mk("B", 5, 1), mk("A", 5, 1), mk("C", 9, 0)], "alpha")[1];
    const orig = sec.books.map((b) => b.name);
    expect(orig).toEqual(["A", "B", "C"]);
    expect(sortBooks(sec.books, "last").map((b) => b.name)).toEqual(["C", "A", "B"]);
    expect(sortBooks(sec.books, "time").map((b) => b.name)).toEqual(["A", "B", "C"]);
    expect(sec.books.map((b) => b.name)).toEqual(orig);
    expect(sortArticles(sec.books[0].articles, "alpha")).toHaveLength(1);
  });
});

describe("timeline", () => {
  it("excludes unstarted, groups by local day, newest first", () => {
    const sections = buildShelf(
      [
        art({ name: "1 a", chapter: 1, progress: prog("0", { last: t(2026, 12, 15, 11, 22), furthest: 0 }) }),
        art({ name: "2 b", chapter: 2, progress: prog("0", { last: t(2026, 12, 15, 23, 59), furthest: 0 }) }),
        art({ name: "3 c", chapter: 3, progress: prog("0", { last: t(2026, 12, 14, 0, 1), furthest: 0 }) }),
        art({ name: "4 d", chapter: 4, progress: prog("", { last: t(2026, 12, 16, 9), seconds: 5 }) }),
        art({ name: "5 e", chapter: 5 }),
      ],
      "alpha",
    );
    const tl = timeline(sections);
    expect(tl.map((d) => d.day)).toEqual(["2026-12-15", "2026-12-14"]);
    expect(tl[0].articles.map((a) => a.name)).toEqual(["2 b", "1 a"]);
  });
  it("empty shelf", () => expect(timeline(buildShelf([], "alpha"))).toEqual([]));
});

describe("labels", () => {
  it("stampLabel pads", () => expect(stampLabel(t(2026, 1, 5, 3, 7))).toBe("2026/01/05 03:07"));
  it("durationLabel", () => {
    expect(durationLabel(0)).toBe("0 分");
    expect(durationLabel(8 * 60)).toBe("8 分");
    expect(durationLabel(59 * 60)).toBe("59 分");
    expect(durationLabel(60 * 60)).toBe("1 時 0 分");
    expect(durationLabel(141 * 60)).toBe("2 時 21 分");
  });
  it("percentLabel", () => {
    expect(percentLabel(0.456)).toBe("46%");
    expect(percentLabel(1)).toBe("100%");
  });
  it("dayLabel", () => expect(dayLabel("2026-12-05")).toBe("12/5"));
  it("relDayLabel", () => {
    const now = t(2026, 12, 17, 15);
    expect(relDayLabel("2026-12-17", now)).toBe("今天");
    expect(relDayLabel("2026-12-16", now)).toBe("昨天");
    expect(relDayLabel("2026-12-10", now)).toBe("7 天前");
  });
  it("lineLabel", () => {
    const [, pod] = buildShelf(
      [art({ name: "a", progress: prog("0-4", { furthest: 4 }) }), art({ name: "b" })],
      "alpha",
    );
    const [a, b] = pod.books[0].articles;
    expect(lineLabel(a)).toBe("Line.5");
    expect(lineLabel(b)).toBeNull();
  });
});
