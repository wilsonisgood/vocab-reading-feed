import { describe, expect, it } from "vitest";
import { badgePercent, fullyInside, afterEndNote, bannerInfo, cardSide, clampDock, neighborNote, sortNotes, todayString } from "../../src/ui/reading/logic";

const n = (name: string, published: unknown) => ({ path: `d/${name}`, name, published });

describe("sortNotes / neighborNote", () => {
  const items = [n("b.md", "2024-01-02"), n("a.md", "2024-01-02"), n("c.md", "2025-05-05"), n("z.md", undefined)];
  it("newest first, same day by name, undated last", () => {
    expect(sortNotes(items).map((x) => x.name)).toEqual(["c.md", "a.md", "b.md", "z.md"]);
  });
  it("prev = newer, next = older, null at ends", () => {
    expect(neighborNote(items, "d/a.md", 1)?.name).toBe("b.md");
    expect(neighborNote(items, "d/a.md", -1)?.name).toBe("c.md");
    expect(neighborNote(items, "d/c.md", -1)).toBeNull();
    expect(neighborNote(items, "d/z.md", 1)).toBeNull();
    expect(neighborNote(items, "d/nope.md", 1)).toBeNull();
  });
  it("wrap goes round at the ends", () => {
    expect(neighborNote(items, "d/z.md", 1, true)?.name).toBe("c.md");
    expect(neighborNote(items, "d/c.md", -1, true)?.name).toBe("z.md");
    expect(neighborNote(items, "d/a.md", 1, true)?.name).toBe("b.md");
    expect(neighborNote([n("o.md", "2020-01-01")], "d/o.md", 1, true)?.name).toBe("o.md");
    expect(neighborNote(items, "d/nope.md", 1, true)).toBeNull();
  });
  it("accepts Date values", () => {
    const r = sortNotes([n("o.md", "2020-01-01"), n("d.md", new Date("2021-01-01T00:00:00Z"))]);
    expect(r[0].name).toBe("d.md");
  });
});

describe("afterEndNote", () => {
  const items = [n("b.md", "2024-01-02"), n("a.md", "2024-01-02"), n("c.md", "2025-05-05")];
  it("next plays the older note and stops at the end", () => {
    expect(afterEndNote(items, "d/c.md", "next")?.name).toBe("a.md");
    expect(afterEndNote(items, "d/b.md", "next")).toBeNull();
  });
  it("loopAll wraps from the last to the first", () => {
    expect(afterEndNote(items, "d/a.md", "loopAll")?.name).toBe("b.md");
    expect(afterEndNote(items, "d/b.md", "loopAll")?.name).toBe("c.md");
  });
  it("repeatOne replays, stop and unknown paths give null", () => {
    expect(afterEndNote(items, "d/a.md", "repeatOne")?.name).toBe("a.md");
    expect(afterEndNote(items, "d/a.md", "stop")).toBeNull();
    expect(afterEndNote(items, "d/nope.md", "loopAll")).toBeNull();
  });
});

describe("todayString", () => {
  it("pads local date", () => expect(todayString(new Date(2026, 0, 5))).toBe("2026-01-05"));
});

describe("dock position", () => {
  it("clamps the bubble fully inside", () => {
    expect(clampDock(-50, 9999, 420, 220, 20)).toEqual({ x: 0, y: 1 });
    expect(clampDock(210, 110, 420, 220, 20)).toEqual({ x: 0.5, y: 0.5 });
  });
  it("tiny view centres", () => {
    expect(clampDock(5, 5, 30, 30, 20)).toEqual({ x: 0.5, y: 0.5 });
  });
  it("card opens toward the roomier side", () => {
    expect(cardSide({ x: 0.9, y: 0.1 })).toEqual({ left: true, up: false });
    expect(cardSide({ x: 0.1, y: 0.9 })).toEqual({ left: false, up: true });
  });
});

describe("book chapters (no published)", () => {
  const items = [n("18 EIGHTEEN.md", undefined), n("100 END.md", undefined), n("17 SEVENTEEN.md", undefined), n("99 X.md", undefined)];
  it("next chapter = next file name, numeric", () => {
    expect(sortNotes(items).map((x) => x.name)).toEqual(["17 SEVENTEEN.md", "18 EIGHTEEN.md", "99 X.md", "100 END.md"]);
    expect(neighborNote(items, "d/17 SEVENTEEN.md", 1)?.name).toBe("18 EIGHTEEN.md");
    expect(afterEndNote(items, "d/18 EIGHTEEN.md", "next")?.name).toBe("99 X.md");
    expect(afterEndNote(items, "d/100 END.md", "loopAll")?.name).toBe("17 SEVENTEEN.md");
    // Lock screen ⏮ ⏭ wrap: last chapter → first, first → last.
    expect(neighborNote(items, "d/100 END.md", 1, true)?.name).toBe("17 SEVENTEEN.md");
    expect(neighborNote(items, "d/17 SEVENTEEN.md", -1, true)?.name).toBe("100 END.md");
  });
});

describe("bannerInfo", () => {
  const cover = "https://pi.tedcdn.com/r/talkstar-assets.s3.amazonaws.com/x/y-embed.jpg";
  it("TED cover goes through the 1200 px resizer; sub joins speaker, date, length", () => {
    const b = bannerInfo({ cover, title: "AI", speaker: "Paul Bloom", published: "2026-09-30", duration: 734 }, "file");
    expect(b).toEqual({ src: `${cover}?w=1200`, title: "AI", sub: "Paul Bloom · 2026-09-30 · 12:14" });
  });
  it("keeps an existing width / other hosts as is; falls back to file name and author", () => {
    expect(bannerInfo({ cover: `${cover}?w=320` }, "f")?.src).toBe(`${cover}?w=320`);
    const b = bannerInfo({ cover: "https://example.test/a.jpg?x=1", author: "PKD" }, "17 SEVENTEEN");
    expect(b).toEqual({ src: "https://example.test/a.jpg?x=1", title: "17 SEVENTEEN", sub: "PKD" });
  });
  it("null without a usable cover", () => {
    expect(bannerInfo({}, "f")).toBeNull();
    expect(bannerInfo({ cover: "" }, "f")).toBeNull();
    expect(bannerInfo({ cover: "javascript:alert(1)" }, "f")).toBeNull();
    expect(bannerInfo(null, "f")).toBeNull();
  });
});

describe("fullyInside", () => {
  const view = { left: 0, top: 100, right: 500, bottom: 600 };
  const win = { left: 0, top: 0, right: 500, bottom: 800 };
  it("whole paragraph inside both boxes", () => {
    expect(fullyInside({ left: 10, top: 120, right: 400, bottom: 200 }, [view, win])).toBe(true);
  });
  it("cut by the scroller", () => {
    expect(fullyInside({ left: 10, top: 90, right: 400, bottom: 200 }, [view, win])).toBe(false);
  });
  it("cut by the window", () => {
    expect(fullyInside({ left: 10, top: 700, right: 400, bottom: 900 }, [{ ...view, bottom: 1000 }, win])).toBe(false);
  });
  it("1px tolerance, empty box never", () => {
    expect(fullyInside({ left: 0, top: 99, right: 400, bottom: 200 }, [view])).toBe(true);
    expect(fullyInside({ left: 0, top: 0, right: 0, bottom: 0 }, [view])).toBe(false);
  });
});

describe("badgePercent", () => {
  it("uses the current paragraph count", () => {
    const p = { read: "0-1", total: 2, furthest: 1, seconds: 0, last: 0 };
    expect(badgePercent(p, 4)).toBe(50);
    expect(badgePercent(p, 2)).toBe(100);
  });
  it("0% without progress, null without paragraphs", () => {
    expect(badgePercent(undefined, 5)).toBe(0);
    expect(badgePercent(undefined, 0)).toBeNull();
  });
});
