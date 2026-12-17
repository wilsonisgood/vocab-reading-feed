import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VocabCache } from "../../src/services/vocab/VocabCache";
import type { CacheFile } from "../../src/services/vocab/VocabCache";
import { WORDLIST_VERSION } from "../../src/core/vocab/levels";
import type { LevelWords } from "../../src/core/shelf/types";

const W = (b1: string[]): LevelWords => ({ B1: b1, B2: [], C1: [], C2: [] });

function mem(initial: string | null = null) {
  const f = { data: initial, writes: 0 };
  const port: CacheFile = {
    read: async () => f.data,
    write: async (d) => { f.data = d; f.writes++; },
  };
  return { f, port };
}

describe("VocabCache", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("recomputes when mtime changes, hits otherwise", async () => {
    const { port } = mem();
    const compute = vi.fn((t: string) => W(t.split(" ")));
    const c = new VocabCache(port, compute);
    await c.load();
    expect(c.get("a.md", 1)).toBeNull();
    expect(await c.ensure("a.md", 1, async () => "x y")).toEqual(W(["x", "y"]));
    await c.ensure("a.md", 1, async () => "zzz");
    expect(compute).toHaveBeenCalledTimes(1);
    expect(c.get("a.md", 2)).toBeNull();
    expect(await c.ensure("a.md", 2, async () => "z")).toEqual(W(["z"]));
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("rename and remove", async () => {
    const c = new VocabCache(mem().port, (t) => W([t]));
    await c.ensure("a.md", 1, async () => "q");
    c.rename("a.md", "b.md");
    expect(c.get("a.md", 1)).toBeNull();
    expect(c.get("b.md", 1)).toEqual(W(["q"]));
    c.remove("b.md");
    expect(c.get("b.md", 1)).toBeNull();
  });

  it("throttles writes: many ensures → one write after 2s or on flush", async () => {
    const { f, port } = mem();
    const c = new VocabCache(port, (t) => W([t]));
    for (let i = 0; i < 5; i++) await c.ensure(`n${i}.md`, 1, async () => `w${i}`);
    expect(f.writes).toBe(0);
    await vi.advanceTimersByTimeAsync(2100);
    expect(f.writes).toBe(1);
    await c.ensure("m.md", 1, async () => "m");
    await c.flush();
    expect(f.writes).toBe(2);
    await c.flush();
    expect(f.writes).toBe(2); // nothing dirty
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.writes).toBe(2);
  });

  it("persists and reloads", async () => {
    const m = mem();
    const c = new VocabCache(m.port, (t) => W(t.split(" ")));
    await c.ensure("a.md", 7, async () => "x y");
    await c.flush();
    const c2 = new VocabCache(mem(m.f.data).port);
    await c2.load();
    expect(c2.get("a.md", 7)).toEqual(W(["x", "y"]));
  });

  it("treats a broken file as empty and drops a different wordlist version", async () => {
    const bad = new VocabCache(mem("{not json").port);
    await bad.load();
    expect(bad.get("a.md", 1)).toBeNull();
    const entry = { m: 1, w: { B1: "x", B2: "", C1: "", C2: "" } };
    const old = new VocabCache(mem(JSON.stringify({ v: 1, lists: "other", notes: { "a.md": entry } })).port);
    await old.load();
    expect(old.get("a.md", 1)).toBeNull();
    const same = new VocabCache(mem(JSON.stringify({ v: 1, lists: WORDLIST_VERSION, notes: { "a.md": entry } })).port);
    await same.load();
    expect(same.get("a.md", 1)).toEqual(W(["x"]));
  });
});
