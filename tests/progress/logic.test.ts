import { describe, expect, it } from "vitest";
import { addSeconds, emptyProgress, formatRanges, isFinished, markParagraph, parseRanges, readCount, readPercent } from "../../src/core/progress/logic";

describe("ranges", () => {
  it("round-trips and merges", () => {
    expect(formatRanges([5, 1, 2, 3, 3, 9, 10])).toBe("1-3,5,9-10");
    expect([...parseRanges("0-12,15,17-20")].length).toBe(13 + 1 + 4);
    expect(formatRanges(parseRanges("0-12,15,17-20"))).toBe("0-12,15,17-20");
    expect(formatRanges([])).toBe("");
    expect(parseRanges("").size).toBe(0);
  });
  it("skips malformed fragments", () => {
    expect([...parseRanges("1,x,5-3,-2,2-,,4")].sort()).toEqual([1, 4]);
  });
});

describe("markParagraph", () => {
  it("rejects out-of-range and records duplicates once", () => {
    const p = emptyProgress();
    expect(markParagraph(p, -1, 10, 1)).toBe(false);
    expect(markParagraph(p, 10, 10, 1)).toBe(false);
    expect(p).toEqual(emptyProgress());
    expect(markParagraph(p, 3, 10, 5)).toBe(true);
    expect(markParagraph(p, 3, 10, 6)).toBe(false);
    expect(p).toMatchObject({ read: "3", total: 10, furthest: 3, last: 6 });
  });
  it("furthest only moves forward", () => {
    const p = emptyProgress();
    markParagraph(p, 500, 600, 1);
    markParagraph(p, 0, 600, 2);
    expect(p.furthest).toBe(500);
    expect(p.read).toBe("0,500");
  });
});

describe("completion", () => {
  const mk = (n: number, total: number) => {
    const p = emptyProgress();
    for (let i = 0; i < n; i++) markParagraph(p, i, total, 1);
    return p;
  };
  it("90% boundary", () => {
    expect(isFinished(mk(9, 10))).toBe(true);
    expect(isFinished(mk(8, 10))).toBe(false);
    expect(isFinished(emptyProgress())).toBe(false);
  });
  it("readCount ignores ordinals beyond a shrunken total", () => {
    const p = mk(10, 10);
    p.total = 6;
    expect(readCount(p)).toBe(6);
    expect(readPercent(p)).toBe(100);
  });
  it("percent floors; total 0 is 0", () => {
    expect(readPercent(mk(1, 3))).toBe(33);
    expect(readPercent(emptyProgress())).toBe(0);
  });
  it("addSeconds", () => {
    const p = emptyProgress();
    addSeconds(p, 2, 99);
    expect(p).toMatchObject({ seconds: 2, last: 99 });
  });
});
