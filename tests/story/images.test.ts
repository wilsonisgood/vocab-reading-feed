import { describe, expect, it } from "vitest";
import { imagesForChapter, parseImagesFile, resolveImageUrl } from "../../src/core/story/images";

const img = (key: string, after: number, extra: Record<string, unknown> = {}) => ({
  key, after, src: `${key}.webp`, maps: `${key}.maps.webp`, alt: "a", motion: { preset: "spotlight" }, anim: null, ink: null, ...extra,
});

describe("parseImagesFile", () => {
  it("accepts v1 and keeps good entries", () => {
    const f = parseImagesFile({ v: 1, chapters: { "1": [img("a", 2), img("b", -1, { maps: null })] } });
    expect(f?.chapters["1"].map((i) => i.key)).toEqual(["a", "b"]);
    expect(f?.chapters["1"][1].maps).toBeNull();
  });
  it("rejects other versions and non-objects", () => {
    expect(parseImagesFile({ v: 2, chapters: {} })).toBeNull();
    expect(parseImagesFile(null)).toBeNull();
    expect(parseImagesFile("x")).toBeNull();
    expect(parseImagesFile({ v: 1 })).toBeNull();
  });
  it("skips broken entries and duplicate keys", () => {
    const f = parseImagesFile({
      v: 1,
      chapters: { "1": [img("a", 0), { key: "x" }, img("b", -5), img("c", 1, { motion: {} }), img("a", 3), 7, img("d", 1.5)] },
    });
    expect(f?.chapters["1"].map((i) => i.key)).toEqual(["a"]);
  });
  it("keeps anim fx with a kind only", () => {
    const f = parseImagesFile({ v: 1, chapters: { "1": [img("a", 0, { anim: { fx: [{ t: "rain" }, { x: 1 }] } })] } });
    expect(f?.chapters["1"][0].anim?.fx).toEqual([{ t: "rain" }]);
  });
});

describe("resolveImageUrl", () => {
  const base = "https://h.example/books/b1/images.json?k=secret";
  it("resolves relative paths", () => {
    expect(resolveImageUrl(base, "a/x.webp")).toBe("https://h.example/books/b1/a/x.webp");
    expect(resolveImageUrl(base, "./x.webp")).toBe("https://h.example/books/b1/x.webp");
  });
  it("rejects .. and absolute / foreign targets", () => {
    expect(resolveImageUrl(base, "../x.webp")).toBeNull();
    expect(resolveImageUrl(base, "a/../../x.webp")).toBeNull();
    expect(resolveImageUrl(base, "%2e%2e/x.webp")).toBeNull();
    expect(resolveImageUrl(base, "/x.webp")).toBeNull();
    expect(resolveImageUrl(base, "//evil.test/x.webp")).toBeNull();
    expect(resolveImageUrl(base, "https://evil.test/x.webp")).toBeNull();
    expect(resolveImageUrl(base, "file:///etc/passwd")).toBeNull();
    expect(resolveImageUrl(base, "")).toBeNull();
  });
  it("rejects non-http base", () => {
    expect(resolveImageUrl("file:///a/images.json", "x.webp")).toBeNull();
    expect(resolveImageUrl("nope", "x.webp")).toBeNull();
  });
});

describe("imagesForChapter", () => {
  it("sorts by after, stable, per chapter", () => {
    const f = parseImagesFile({ v: 1, chapters: { "2": [img("c", 5), img("a", -1), img("b", 5)], "3": [img("z", 0)] } })!;
    expect(imagesForChapter(f, 2).map((i) => i.key)).toEqual(["a", "c", "b"]);
    expect(imagesForChapter(f, 9)).toEqual([]);
  });
});
