import { describe, expect, it } from "vitest";
import { coverFromFm, episodeFromFm, isShelfFile, locate, SHELF_FILE_TEMPLATE, shelfFilePath, toggleIn, underFolder, unitFromFm, vocabRows } from "../../src/ui/shelf/logic";

describe("locate", () => {
  it("puts notes in section/book", () => {
    expect(locate("Reading Feed/Stories/Story No1/01 A.md", "Reading Feed")).toEqual({ section: "Stories", book: "Story No1", kind: "story" });
    expect(locate("Reading Feed/Private Podcast/Show/1.md", "Reading Feed")?.kind).toBe("book");
  });
  it("TED is one book at any depth", () => {
    expect(locate("RF/TED/2024/talk.md", "RF/")).toEqual({ section: "TED", book: "TED", kind: "ted" });
    expect(locate("RF/TED/talk.md", "RF")?.book).toBe("TED");
  });
  it("ignores other sections, other folders and notes without a book folder", () => {
    expect(locate("RF/Other/B/x.md", "RF")).toBeNull();
    expect(locate("Else/Stories/B/x.md", "RF")).toBeNull();
    expect(locate("RF/Stories/x.md", "RF")).toBeNull();
    expect(locate("RF/Stories", "RF")).toBeNull();
  });
  it("underFolder", () => {
    expect(underFolder("RF/a.md", "RF")).toBe(true);
    expect(underFolder("RFX/a.md", "RF")).toBe(false);
  });
});

describe("frontmatter", () => {
  const full = { "rf-unit": 2, "rf-unit-title": " Travel ", "rf-unit-color": "#abc", "rf-chapter-in-unit": "3" };
  it("unit needs all four keys", () => {
    expect(unitFromFm(full)).toEqual({ index: 2, title: "Travel", color: "#abc", inUnit: 3 });
    for (const k of Object.keys(full)) expect(unitFromFm({ ...full, [k]: undefined })).toBeNull();
    expect(unitFromFm(undefined)).toBeNull();
  });
  it("cover only for http(s)", () => {
    expect(coverFromFm({ cover: "https://x/y.jpg" })).toBe("https://x/y.jpg");
    expect(coverFromFm({ cover: "images/a.jpg" })).toBeNull();
    expect(coverFromFm({})).toBeNull();
  });
  it("episode is a number", () => {
    expect(episodeFromFm({ episode: 13 })).toBe(13);
    expect(episodeFromFm({ episode: "7" })).toBe(7);
    expect(episodeFromFm({ episode: "x" })).toBeNull();
  });
});

describe("vocabRows / toggleIn", () => {
  it("bars are relative to the largest level", () => {
    const r = vocabRows({ B1: 100, B2: 50, C1: 0, C2: 25 });
    expect(r.map((x) => x.pct)).toEqual([100, 50, 0, 25]);
    expect(vocabRows({ B1: 0, B2: 0, C1: 0, C2: 0 }).every((x) => x.pct === 0)).toBe(true);
  });
  it("toggleIn adds then removes without mutating", () => {
    const a = ["x"];
    expect(toggleIn(a, "y")).toEqual(["x", "y"]);
    expect(toggleIn(a, "x")).toEqual([]);
    expect(a).toEqual(["x"]);
  });
});

describe("shelf note", () => {
  it("shelfFilePath sits directly under the folder", () => {
    expect(shelfFilePath("Reading Feed")).toBe("Reading Feed/Bookshelf.md");
    expect(shelfFilePath("/RF/")).toBe("RF/Bookshelf.md");
    expect(shelfFilePath("")).toBe("Bookshelf.md");
  });
  it("isShelfFile matches only that exact note", () => {
    expect(isShelfFile("Reading Feed/Bookshelf.md", "Reading Feed")).toBe(true);
    expect(isShelfFile("Reading Feed/Bookshelf.md", "Reading Feed/")).toBe(true);
    expect(isShelfFile("Reading Feed/Stories/Bookshelf.md", "Reading Feed")).toBe(false);
    expect(isShelfFile("Other/Bookshelf.md", "Reading Feed")).toBe(false);
    expect(isShelfFile("Reading Feed/Bookshelf2.md", "Reading Feed")).toBe(false);
  });
  it("the shelf note never lands on the shelf", () => {
    expect(locate("Reading Feed/Bookshelf.md", "Reading Feed")).toBeNull();
  });
  it("template is one code block, no frontmatter", () => {
    expect(SHELF_FILE_TEMPLATE).toBe("```reading-feed-shelf\n```\n");
  });
});
