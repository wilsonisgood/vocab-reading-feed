import { describe, expect, it } from "vitest";
import { WORDLIST_CREDIT, countsOf, lemmaLevel, noteLevelWords, unionCounts } from "../../src/core/vocab/levels";
import type { LevelWords } from "../../src/core/shelf/types";

const lw = (p: Partial<LevelWords>): LevelWords => ({ B1: [], B2: [], C1: [], C2: [], ...p });

describe("lemmaLevel", () => {
  it("maps inflections to the headword", () => {
    expect(lemmaLevel("runs")?.headword).toBe("run");
    expect(lemmaLevel("stopped")?.headword).toBe("stop");
    expect(lemmaLevel("studies")?.headword).toBe("study");
    expect(lemmaLevel("went")?.headword).toBe("go");
    expect(lemmaLevel("Sustain")).toEqual({ headword: "sustain", level: 3 });
  });
  it("returns the level index and null when off-list", () => {
    expect(lemmaLevel("run")?.level).toBe(0);
    expect(lemmaLevel("abandon")?.level).toBe(2);
    expect(lemmaLevel("ephemeral")?.level).toBe(5);
    expect(lemmaLevel("qwertyzx")).toBeNull();
  });
});

describe("noteLevelWords", () => {
  it("ignores A1/A2, dedupes, sorts, and handles don't", () => {
    const r = noteLevelWords("I don't run. Abandon, abandons and abandoning it; sustain it.");
    expect(r.B1).toEqual(["abandon"]);
    expect(r.B2).toEqual(["sustain"]);
    expect(r.C1).toEqual([]);
    expect(Object.values(r).flat()).not.toContain("run");
  });
  it("strips frontmatter, rf markers, links, footer and stage directions", () => {
    const text = [
      "---", "title: ephemeral", "---", "", "## 00:00 Hi", "",
      "Plain words here. %%rf:1.20 ephemeral%%", "(Applause ephemeral)", "[[ephemeral|nope]] [x](https://ephemeral.test)", "",
      "---", "Source: ephemeral · [[next]]",
    ].join("\n");
    const r = noteLevelWords(text);
    expect(r.C2).toEqual([]);
    expect(noteLevelWords(text + "\nephemeral").C2).toEqual([]); // after Source: footer
    expect(noteLevelWords("An ephemeral thing.").C2).toEqual(["ephemeral"]);
  });
  it("does not count words only seen capitalised and off-list", () => {
    const r = noteLevelWords("Brexit and Zorblax met. Abandon it.");
    expect(Object.values(r).flat()).toEqual(["abandon"]);
  });
});

describe("unionCounts / countsOf", () => {
  it("unions without double counting", () => {
    const a = lw({ B1: ["x", "y"], C1: ["p"] });
    const b = lw({ B1: ["y", "z"], C2: ["q"] });
    expect(unionCounts([a, b])).toEqual({ B1: 3, B2: 0, C1: 1, C2: 1 });
    expect(countsOf(a)).toEqual({ B1: 2, B2: 0, C1: 1, C2: 0 });
  });
  it("returns null if any note is unknown", () => {
    expect(unionCounts([lw({}), null])).toBeNull();
  });
  it("has the credit text", () => {
    expect(WORDLIST_CREDIT).toContain("CC BY-SA 4.0");
  });
});
