import { describe, expect, it } from "vitest";
import { parseVtSets, vtCountsOf, vtCountsOfBook } from "../../src/core/shelf/vt";
import { VtSource, type VtFiles } from "../../src/services/vocab/VtSource";
import type { LevelWords } from "../../src/core/shelf/types";

const W = (o: Partial<LevelWords>): LevelWords => ({ B1: [], B2: [], C1: [], C2: [], ...o });
const ev = (id: string, result = "correct", track = "vocab", kind = "word") => ({ track, focus: { kind, id }, result });
const data = (entries: unknown[]) => JSON.stringify({ schemaVersion: 1, settings: {}, entries });
const learner = (events: unknown[] = [], notePassages: unknown[] = []) => JSON.stringify({ events, notePassages });

describe("parseVtSets", () => {
  it("liked = heart or ticked; trims and lower-cases; ignores the rest", () => {
    const d = data([
      { id: "1", word: " Apple ", liked: true },
      { id: "2", word: "Berry" },
      { id: "3", word: "Cherry" },
    ]);
    const s = parseVtSets(d, learner([], [{ path: "x", checked: ["3"] }]))!;
    expect([...s.liked].sort()).toEqual(["apple", "cherry"]);
    expect(s.strong.size).toBe(0);
  });

  it("deleted entries do not count", () => {
    const s = parseVtSets(data([{ id: "1", word: "gone", liked: true, deletedAt: "2026-01-01" }]), null)!;
    expect(s.liked.size).toBe(0);
  });

  it("strong = liked and ≥ 5 correct (events + flashcard reps − lapses)", () => {
    const d = data([
      { id: "a", word: "alpha", liked: true },
      { id: "b", word: "beta", liked: true, srs: { reps: 7, lapses: 2 } },
      { id: "c", word: "gamma", liked: true, srs: { reps: 2, lapses: 5 } },
      { id: "d", word: "delta", srs: { reps: 20, lapses: 0 } }, // lots of answers but not liked
      { id: "e", word: "eps", liked: true, srs: { reps: 3, lapses: 0 } },
    ]);
    const events = [
      ...Array(5).fill(ev("a")),
      ev("a", "wrong"),
      ev("c", "correct", "grammar"),
      ev("c", "correct", "vocab", "sense"),
      ev("e"), ev("e"), // 3 + 2 = 5
    ];
    const s = parseVtSets(d, learner(events))!;
    expect([...s.strong].sort()).toEqual(["alpha", "beta", "eps"]);
    expect(s.liked.has("delta")).toBe(false);
  });

  it("ticked words can be strong too", () => {
    const d = data([{ id: "t", word: "tick", srs: { reps: 5, lapses: 0 } }]);
    const s = parseVtSets(d, learner([], [{ checked: ["t"] }]))!;
    expect(s.strong.has("tick")).toBe(true);
  });

  it("bad input degrades instead of throwing", () => {
    expect(parseVtSets(null, null)).toBeNull();
    expect(parseVtSets("{nope", null)).toBeNull();
    expect(parseVtSets("[]", null)).toBeNull();
    expect(parseVtSets(JSON.stringify({ entries: "x" }), null)).toBeNull();
    // broken learner.json → hearts still work
    const s = parseVtSets(data([{ id: "1", word: "w", liked: true }, null, 5, { word: 3 }]), "{broken")!;
    expect([...s.liked]).toEqual(["w"]);
    const s2 = parseVtSets(data([{ id: "1", word: "w", liked: true, srs: "x" }]), JSON.stringify({ events: [null, 1, { focus: 2 }], notePassages: [null, { checked: 3 }] }))!;
    expect(s2.liked.size).toBe(1);
  });
});

describe("counts", () => {
  const sets = { liked: new Set(["a", "b", "c", "z"]), strong: new Set(["a", "c"]) };

  it("intersects per level and counts hearts", () => {
    const c = vtCountsOf(W({ B1: ["a", "x"], B2: ["b", "c"], C2: ["q"] }), sets);
    expect(c.liked).toEqual({ B1: 1, B2: 2, C1: 0, C2: 0 });
    expect(c.strong).toEqual({ B1: 1, B2: 1, C1: 0, C2: 0 });
    expect(c.hearts).toBe(3);
  });

  it("a book is the union of its chapters (no double counting)", () => {
    const c = vtCountsOfBook([W({ B1: ["a", "b"] }), W({ B1: ["a"], B2: ["c"] })], sets)!;
    expect(c.liked).toEqual({ B1: 2, B2: 1, C1: 0, C2: 0 });
    expect(c.strong.B1).toBe(1);
    expect(c.hearts).toBe(3);
    expect(vtCountsOfBook([W({}), null], sets)).toBeNull();
  });
});

describe("VtSource", () => {
  function mem(files: Record<string, { m: number; text: string }>) {
    const reads: string[] = [];
    const port: VtFiles = {
      stat: async (p) => files[p]?.m ?? null,
      read: async (p) => { reads.push(p); return files[p].text; },
    };
    return { port, reads, files };
  }
  const D = ".obsidian/plugins/vocab-tracker";

  it("no data.json → null; re-reads only when mtime changes", async () => {
    const m = mem({});
    const src = new VtSource(m.port, D);
    expect(await src.get()).toBeNull();
    m.files[`${D}/data.json`] = { m: 1, text: data([{ id: "1", word: "a", liked: true }]) };
    expect((await src.get())!.liked.has("a")).toBe(true);
    expect(m.reads).toEqual([`${D}/data.json`]);
    await src.get();
    expect(m.reads.length).toBe(1);
    m.files[`${D}/store/learner.json`] = { m: 2, text: learner([], [{ checked: [] }]) };
    await src.get();
    expect(m.reads.length).toBe(3);
  });

  it("two callers at once share one read and both get the sets", async () => {
    const m = mem({ [`${D}/data.json`]: { m: 1, text: data([{ id: "1", word: "a", liked: true }]) } });
    const src = new VtSource(m.port, D);
    const [x, y] = await Promise.all([src.get(), src.get()]);
    expect(x!.liked.has("a")).toBe(true);
    expect(y!.liked.has("a")).toBe(true);
    expect(m.reads).toEqual([`${D}/data.json`]);
  });

  it("a data.json that doesn't parse is read again next time", async () => {
    const m = mem({ [`${D}/data.json`]: { m: 1, text: "{half" } });
    const src = new VtSource(m.port, D);
    expect(await src.get()).toBeNull();
    m.files[`${D}/data.json`].text = data([{ id: "1", word: "a", liked: true }]);
    expect((await src.get())!.liked.has("a")).toBe(true);
  });

  it("a throwing port gives null", async () => {
    const src = new VtSource({ stat: async () => { throw new Error("x"); }, read: async () => "" }, D);
    expect(await src.get()).toBeNull();
  });
});
